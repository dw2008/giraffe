"""Serve live focus scores from a MuseLSL stream over a local WebSocket."""

import argparse
import asyncio
import errno
import json
import math
import random
from contextlib import nullcontext
from time import monotonic

import numpy as np

from focus import BANDS, STEP_SECONDS, band_shares, focus_coefficient
from live_focus import SMOOTHING_POINTS, STALL_SECONDS, FocusWindows, eeg_channels
from recording import record_session


HOST = "localhost"
PORT = 8765
POLL_SECONDS = 0.1
PORT_IN_USE_ERRNOS = {errno.EADDRINUSE, 10048}  # 10048 is WSAEADDRINUSE on Windows

# --mock: fake scores in the same range as muse.csv (see frontend/src/config.js).
# Either side of the dashboard's default focus threshold (4.0), like its own mock.
MOCK_FOCUSED_LEVEL = 6.5
MOCK_UNFOCUSED_LEVEL = 2.0
MOCK_PHASE_SECONDS = (20, 30)
MOCK_RAW_NOISE = 2.2
MOCK_RAW_RANGE = (0.3, 16)
MOCK_DROPOUT_EVERY_SECONDS = 90  # brief signal loss so the "lost" path gets exercised
MOCK_DROPOUT_SECONDS = 4
# Band shares in muse.csv: beta ~80%, alpha and theta ~10% each, and the beta
# share rises with the focus score. The mock ties beta to its fake raw score.
MOCK_BETA_SHARE_RANGE = (0.3, 0.92)
MOCK_ALPHA_OF_REST = 0.53  # alpha / (alpha + theta), median in muse.csv


class StreamLost(Exception):
    pass


class ScoreMessages:
    """Turn focus scores into bridge messages: {t, raw, smoothed, signal, bands}."""

    def __init__(self):
        self.recent = []
        self.last_t = None
        self.last_sent = None

    def score(self, t, index, bands=None):
        if not math.isfinite(index):
            return self.lost(t)
        self.recent = (self.recent + [float(index)])[-SMOOTHING_POINTS:]
        smoothed = sum(self.recent) / len(self.recent)
        return self._message(t, round(float(index), 3), round(smoothed, 3), "ok", bands)

    def lost(self, t=None):
        """A gap message. Without t, continue the clock from the last message."""
        if t is None:
            t = self.last_t + (monotonic() - self.last_sent) if self.last_t is not None else 0.0
        self.recent = []  # smoothing restarts after a gap, like live_focus.py
        return self._message(t, None, None, "lost")

    def seconds_since_last(self):
        return math.inf if self.last_sent is None else monotonic() - self.last_sent

    def _message(self, t, raw, smoothed, signal, bands=None):
        # The dashboard treats a smaller t as a bridge restart, so never send one,
        # even if the EEG timestamps jitter backwards.
        self.last_t = float(t) if self.last_t is None else max(float(t), self.last_t)
        self.last_sent = monotonic()
        message = {
            "t": round(self.last_t, 3),
            "raw": raw,
            "smoothed": smoothed,
            "signal": signal,
            "bands": band_message(bands),
        }
        return json.dumps(message, allow_nan=False)  # JSON can't carry NaN; fail loudly if one slips in


def band_message(bands):
    """Band shares (0-1) rounded for JSON, or None unless all of them are usable."""
    if bands is None or not all(math.isfinite(bands.get(name, math.nan)) for name in BANDS):
        return None
    return {name: round(float(bands[name]), 3) for name in BANDS}


def measure_window(window, fs):
    """Focus coefficient plus band shares for one filtered window."""
    return focus_coefficient(window, fs), band_shares(window, fs)


def split_result(result):
    """FocusWindows yields a bare NaN for gaps, otherwise measure_window()'s pair."""
    return result if isinstance(result, tuple) else (result, None)


async def run_live(stream, publish, write_recording):
    inlet, columns, fs, lost_error = stream
    windows = FocusWindows(fs, measure=measure_window)
    messages = ScoreMessages()
    origin = None
    last_chunk = monotonic()

    while True:
        try:
            samples, timestamps = inlet.pull_chunk(timeout=0, max_samples=1024)
        except lost_error as error:
            raise StreamLost(error) from error

        if timestamps:
            last_chunk = monotonic()
            if origin is None:
                origin = timestamps[0]
                print("Receiving EEG. First score in about two seconds.", flush=True)
            results = [
                (timestamp, *split_result(result))
                for timestamp, result in windows.push(np.asarray(samples)[:, columns], timestamps)
            ]
            if write_recording is not None:
                write_recording(
                    samples,
                    timestamps,
                    (
                        (timestamp, timestamp - origin, index)
                        for timestamp, index, _ in results
                        if np.isfinite(index)
                    ),
                )
            for timestamp, index, bands in results:
                publish(messages.score(timestamp - origin, index, bands))
        elif origin is not None and monotonic() - last_chunk >= STALL_SECONDS:
            windows.reset()
            if messages.seconds_since_last() >= STEP_SECONDS:
                publish(messages.lost())

        await asyncio.sleep(POLL_SECONDS)


async def run_mock(publish):
    messages = ScoreMessages()
    level = (MOCK_FOCUSED_LEVEL + MOCK_UNFOCUSED_LEVEL) / 2
    focused = random.random() < 0.5
    phase_ends = random.uniform(*MOCK_PHASE_SECONDS)
    t = 0.0

    while True:
        await asyncio.sleep(STEP_SECONDS)
        t += STEP_SECONDS
        if t % MOCK_DROPOUT_EVERY_SECONDS >= MOCK_DROPOUT_EVERY_SECONDS - MOCK_DROPOUT_SECONDS:
            publish(messages.lost(t))
            continue
        if t >= phase_ends:
            focused = not focused
            phase_ends = t + random.uniform(*MOCK_PHASE_SECONDS)
        target = MOCK_FOCUSED_LEVEL if focused else MOCK_UNFOCUSED_LEVEL
        level += (target - level) * 0.15 + random.gauss(0, 0.3)
        raw = min(max(level + random.gauss(0, MOCK_RAW_NOISE), MOCK_RAW_RANGE[0]), MOCK_RAW_RANGE[1])
        publish(messages.score(t, raw, mock_bands(raw)))


def mock_bands(raw):
    """Fake band shares that follow the fake score, like the real data does."""
    beta = raw / (1 + raw) + random.gauss(0, 0.03)
    beta = min(max(beta, MOCK_BETA_SHARE_RANGE[0]), MOCK_BETA_SHARE_RANGE[1])
    alpha_of_rest = min(max(random.gauss(MOCK_ALPHA_OF_REST, 0.12), 0.2), 0.8)
    return {"alpha": (1 - beta) * alpha_of_rest, "beta": beta, "theta": (1 - beta) * (1 - alpha_of_rest)}


async def serve(producer):
    from websockets.asyncio.server import broadcast
    from websockets.asyncio.server import serve as websocket_serve

    clients = set()

    async def handler(websocket):
        clients.add(websocket)
        print(f"Dashboard connected ({len(clients)} open).", flush=True)
        try:
            await websocket.wait_closed()
        finally:
            clients.discard(websocket)
            print(f"Dashboard disconnected ({len(clients)} open).", flush=True)

    def publish(message):
        broadcast(clients, message)

    async with websocket_serve(handler, HOST, PORT):
        print(f"Serving focus scores on ws://{HOST}:{PORT}. Press Ctrl+C to stop.", flush=True)
        await producer(publish)


def open_muse_stream(parser, source_id):
    """Find and open the MuseLSL stream, the same way live_focus.py does."""
    try:
        from pylsl import StreamInlet, resolve_streams
        from pylsl.util import LostError, TimeoutError as LSLTimeoutError
    except (ImportError, RuntimeError) as error:
        parser.exit(1, f"Could not load pylsl: {error}\nInstall the packages in requirements.txt.\n")

    print("Looking for a MuseLSL EEG stream...", flush=True)
    streams = [
        stream for stream in resolve_streams(wait_time=4.0)
        if stream.type() == "EEG" and stream.name() == "Muse"
    ]
    if source_id:
        streams = [stream for stream in streams if stream.source_id() == source_id]
    if not streams:
        parser.exit(
            1, "No matching Muse EEG stream. Start 'muselsl stream --backend bleak --lsltime' first.\n"
        )
    if len(streams) > 1:
        sources = ", ".join(stream.source_id() for stream in streams)
        parser.exit(1, f"Multiple Muse streams found. Pass --source-id with one of: {sources}\n")

    inlet = StreamInlet(streams[0], max_buflen=5, recover=False)
    try:
        info = inlet.info(timeout=5)
        labels, columns = eeg_channels(info)
        fs = info.nominal_srate()
        if not np.isfinite(fs) or fs <= 100:
            raise ValueError("The EEG sample rate must exceed 100 Hz for the 1–50 Hz filter.")
        inlet.open_stream(timeout=5)
    except (LostError, LSLTimeoutError, ValueError) as error:
        inlet.close_stream()
        parser.exit(1, f"Could not read the Muse EEG stream: {error}\n")
    print(f"Connected to Muse EEG at {fs:g} Hz.", flush=True)
    return inlet, labels, columns, fs, LostError


def run(producer):
    try:
        asyncio.run(serve(producer))
    except KeyboardInterrupt:
        print("Stopping the bridge.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-id", help="LSL source ID when multiple Muses are streaming")
    parser.add_argument("--record", action="store_true", help="Save EEG and focus scores to CSV")
    parser.add_argument("--mock", action="store_true", help="Send fake scores; no headset needed")
    args = parser.parse_args()
    if args.mock and args.record:
        parser.exit(2, "--mock sends fake scores, so there is nothing to --record.\n")

    try:
        if args.mock:
            print("MOCK MODE: sending fake focus scores, not EEG.", flush=True)
            run(run_mock)
            return

        inlet, labels, columns, fs, lost_error = open_muse_stream(parser, args.source_id)
        try:
            recording = record_session(labels) if args.record else nullcontext()
            with recording as write_recording:
                run(lambda publish: run_live((inlet, columns, fs, lost_error), publish, write_recording))
        finally:
            inlet.close_stream()
    except StreamLost as error:
        parser.exit(1, f"EEG stream disconnected: {error}\nRestart the stream and the bridge.\n")
    except OSError as error:
        if error.errno in PORT_IN_USE_ERRNOS:
            parser.exit(1, f"Port {PORT} is in use. Is another bridge already running?\n")
        parser.exit(1, f"Bridge error: {error}\n")


if __name__ == "__main__":
    main()
