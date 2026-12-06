"""Display the focus index from a running MuseLSL EEG stream."""

import argparse
import signal
from collections import deque
from contextlib import nullcontext
from time import monotonic

import matplotlib.pyplot as plt
import numpy as np
from scipy.signal import lfilter

from focus import (
    FRONTAL_CHANNELS,
    STEP_SECONDS,
    WINDOW_SECONDS,
    butter_bandpass,
    focus_coefficient,
)
from recording import record_session


HISTORY_SECONDS = 60
SMOOTHING_POINTS = 5
MIN_FOCUS_AXIS_UPPER_LIMIT = 10
SIGNAL_GAP_SECONDS = 0.25
STALL_SECONDS = 3


class FocusWindows:
    def __init__(self, fs, measure=focus_coefficient):
        """measure(window, fs) runs on each filtered window (default: the focus coefficient)."""
        self.fs = fs
        self.measure = measure
        self.window_samples = round(WINDOW_SECONDS * fs)
        self.step_samples = round(STEP_SECONDS * fs)
        self.b, self.a = butter_bandpass(1.0, 50.0, fs)
        self.reset()

    def reset(self):
        self.filter_state = np.zeros((max(len(self.a), len(self.b)) - 1, 2))
        self.samples = np.empty((0, 2))
        self.timestamps = np.empty(0)
        self.last_timestamp = None

    def push(self, samples, timestamps):
        """Yield window-end times and measure() results, with NaN marking a gap."""
        valid = np.isfinite(samples).all(axis=1)
        times = np.asarray(timestamps)
        previous = self.last_timestamp if self.last_timestamp is not None else times[0]
        gaps = np.diff(times, prepend=previous) > SIGNAL_GAP_SECONDS
        boundaries = np.flatnonzero(gaps[1:] | (valid[1:] != valid[:-1])) + 1

        starts = np.r_[0, boundaries]
        ends = np.r_[boundaries, len(times)]
        for start, end in zip(starts, ends):
            if gaps[start] or not valid[start]:
                if self.last_timestamp is not None:
                    yield times[start], np.nan
                self.reset()
            if not valid[start]:
                continue

            filtered, self.filter_state = lfilter(
                self.b, self.a, samples[start:end], axis=0, zi=self.filter_state
            )
            buffered = np.concatenate((self.samples, filtered))
            buffered_times = np.concatenate((self.timestamps, times[start:end]))
            self.last_timestamp = times[end - 1]

            offset = 0
            while offset + self.window_samples <= len(buffered):
                stop = offset + self.window_samples
                yield buffered_times[stop - 1], self.measure(
                    buffered[offset:stop], self.fs
                )
                offset += self.step_samples

            self.samples = buffered[offset:]
            self.timestamps = buffered_times[offset:]


def eeg_channels(info):
    channel = info.desc().child("channels").child("channel")
    labels = []
    for index in range(info.channel_count()):
        labels.append(channel.child_value("label").strip() or f"Channel_{index + 1}")
        channel = channel.next_sibling("channel")
    upper_labels = [label.upper() for label in labels]
    if not all(label in upper_labels for label in FRONTAL_CHANNELS):
        raise ValueError("The EEG stream must label its AF7 and AF8 channels.")
    return labels, [upper_labels.index(label) for label in FRONTAL_CHANNELS]


def show_focus(inlet, columns, fs, lost_error, write_recording=None):
    windows = FocusWindows(fs)
    history = deque()
    recent_scores = deque(maxlen=SMOOTHING_POINTS)
    origin = None
    last_chunk = monotonic()
    stop_requested = False
    stream_disconnected = False
    recording_error = None

    fig, ax = plt.subplots(num="Muse Focus", layout="constrained")
    raw_line, = ax.plot(
        [], [], label="Raw focus", color="#456689", alpha=0.65, linewidth=1.2, marker="."
    )
    smooth_line, = ax.plot(
        [], [], label=f"Smoothed ({SMOOTHING_POINTS}-score average)",
        color="#b44e22", linewidth=2.2,
    )
    ax.set(
        xlabel="Elapsed time (s)",
        ylabel="Focus index (β / (α + θ))",
        xlim=(0, HISTORY_SECONDS),
        ylim=(0, MIN_FOCUS_AXIS_UPPER_LIMIT),
    )
    ax.grid(alpha=0.25)
    ax.legend(loc="upper right")
    ax.set_title("Waiting for EEG samples", loc="left")

    def add_focus_point(timestamp, index):
        if np.isfinite(index):
            recent_scores.append(index)
            average = sum(recent_scores) / len(recent_scores)
        else:
            recent_scores.clear()
            average = np.nan
        history.append((timestamp - origin, index, average))

    def request_stop(_signum, _frame):
        nonlocal stop_requested
        stop_requested = True

    def update():
        nonlocal origin, last_chunk, stream_disconnected, recording_error
        if stop_requested:
            plt.close(fig)
            return
        if stream_disconnected:
            return
        try:
            samples, timestamps = inlet.pull_chunk(timeout=0, max_samples=1024)
        except lost_error:
            stream_disconnected = True
            ax.set_title("EEG stream disconnected. Restart the stream and plot.", loc="left")
            fig.canvas.draw_idle()
            return

        if not timestamps:
            if last_chunk is not None and monotonic() - last_chunk >= STALL_SECONDS:
                if windows.last_timestamp is not None:
                    add_focus_point(windows.last_timestamp, np.nan)
                windows.reset()
                last_chunk = None
                ax.set_title("Waiting for EEG samples", loc="left")
                fig.canvas.draw_idle()
            return

        last_chunk = monotonic()
        if origin is None:
            origin = timestamps[0]
        scores = list(windows.push(np.asarray(samples)[:, columns], timestamps))
        if write_recording is not None:
            completed_windows = (
                (timestamp, timestamp - origin, index)
                for timestamp, index in scores
                if np.isfinite(index)
            )
            try:
                write_recording(samples, timestamps, completed_windows)
            except OSError as error:
                recording_error = error
                plt.close(fig)
                return
        for timestamp, index in scores:
            add_focus_point(timestamp, index)

        right = max(HISTORY_SECONDS, timestamps[-1] - origin)
        left = right - HISTORY_SECONDS
        while history and history[0][0] < left:
            history.popleft()
        if history:
            times, raw_scores, smoothed_scores = zip(*history)
        else:
            times, raw_scores, smoothed_scores = (), (), ()
        raw_line.set_data(times, raw_scores)
        smooth_line.set_data(times, smoothed_scores)
        ax.set_xlim(left, right)
        ax.relim()
        padded_peak = ax.dataLim.ymax * 1.05
        upper_limit = MIN_FOCUS_AXIS_UPPER_LIMIT
        if np.isfinite(padded_peak):
            upper_limit = max(upper_limit, padded_peak)
        ax.set_ylim(0, upper_limit)
        status = f"Collecting a {WINDOW_SECONDS:g}-second EEG window"
        if raw_scores and np.isfinite(raw_scores[-1]):
            status = f"Raw {raw_scores[-1]:.3f}   Smoothed {smoothed_scores[-1]:.3f}"
        ax.set_title(status, loc="left")
        fig.canvas.draw_idle()

    timer = fig.canvas.new_timer(interval=100)
    timer.add_callback(update)
    previous_handler = signal.signal(signal.SIGINT, request_stop)
    try:
        timer.start()
        plt.show()
    finally:
        timer.stop()
        signal.signal(signal.SIGINT, previous_handler)
    if recording_error is not None:
        raise recording_error


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-id", help="LSL source ID when multiple Muses are streaming")
    parser.add_argument("--record", action="store_true", help="Save EEG and focus scores to CSV")
    args = parser.parse_args()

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
    if args.source_id:
        streams = [stream for stream in streams if stream.source_id() == args.source_id]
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
        print(
            f"Connected to Muse EEG at {fs:g} Hz. Close the plot or press Ctrl+C to stop.",
            flush=True,
        )
        recording = record_session(labels) if args.record else nullcontext()
        with recording as write_recording:
            show_focus(inlet, columns, fs, LostError, write_recording)
    except OSError as error:
        parser.exit(1, f"Could not save the recording: {error}\n")
    except (LostError, LSLTimeoutError, ValueError) as error:
        parser.exit(1, f"Could not read the Muse EEG stream: {error}\n")
    finally:
        inlet.close_stream()


if __name__ == "__main__":
    main()
