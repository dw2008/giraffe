# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

Giraffe is a hackathon prototype: live EEG focus tracking with a Muse headset. It's pitched as an early stage of a future AI tutor that can follow a student's attention, and eventually their thought process, through neurotech.

A 4-person team works in this repo at the same time, mostly with AI coding tools, each on their own branch. Keep changes small, focused and inside the files the task is about.

### The demo

A person sits at a desk wearing the Muse and does a few minutes of Monkeytype. One laptop drives a projector:

- **Left half:** the real Monkeytype website in its own browser window. We don't build or embed it.
- **Right half:** our dashboard, the "AI focus detector." A pulsing orb changes color with the focus state, above a live graph of the focus score.

If the live demo fails, the team falls back to slides with previously recorded data.

## Environment

- The team develops on **both Windows and macOS**. Ask which one the user is on if it isn't clear, and give commands for that platform:
  - **Windows (PowerShell):** venv executables live in `.\.venv\Scripts\` (e.g. `.\.venv\Scripts\python.exe`).
  - **macOS (zsh/Terminal):** venv executables live in `.venv/bin/` (e.g. `.venv/bin/python`).
  - Never use a bare `python`; always use the venv's executable.
- All code must run on both platforms. Use `pathlib` for paths, never hardcoded `\` or `/` separators, and no Windows- or Mac-only commands inside scripts. When you add a run command, document it for both platforms.
- Python 3.10 or newer (`recording.py` uses parenthesized `with` statements). On macOS the built-in `python3` is often 3.9, so check the version when setup fails.
- **macOS gotchas:** the terminal app needs Bluetooth permission (System Settings → Privacy & Security → Bluetooth). If pylsl can't find the LSL library, install it with `brew install labstreaminglayer/tap/lsl` and add `$(brew --prefix)/lib` to `DYLD_LIBRARY_PATH`. The README has the full steps.
- Python dependencies are in `requirements.txt`. Keep `bitstring<5`: MuseLSL breaks on bitstring 5. Add new packages to `requirements.txt` when you use them.
- The frontend uses Node and npm (React + Vite).

## Commands

Windows (PowerShell):

```powershell
# One-time setup
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Window 1: stream EEG from the headset (needs Bluetooth and a real Muse)
.\.venv\Scripts\muselsl.exe stream --backend bleak --lsltime

# Window 2: live focus plot (add --record to save a session)
.\.venv\Scripts\python.exe live_focus.py

# Offline analysis of the bundled sample recording (no headset needed)
.\.venv\Scripts\python.exe test.py
```

macOS (Terminal):

```bash
# One-time setup (needs Python 3.10+)
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt

# Window 1: stream EEG from the headset
.venv/bin/muselsl stream --backend bleak --lsltime

# Window 2: live focus plot (add --record to save a session)
.venv/bin/python live_focus.py

# Offline analysis (no headset needed)
.venv/bin/python test.py
```

You can't run the live pipeline without a headset. To check signal-processing changes, run `test.py` against `muse.csv`, or a recording under `recordings/`. When a task needs the headset to test, say so and tell the user what to run instead of claiming it works.

## Existing code

- `focus.py`: the single source of truth for the signal processing, shared by the live and offline paths. Constants: `FRONTAL_CHANNELS = ("AF7", "AF8")`, `WINDOW_SECONDS = 2.0`, `STEP_SECONDS = 1.0`. `focus_coefficient()` averages the two channels, runs Welch's PSD, and returns `beta / (alpha + theta)` (theta 4–8 Hz, alpha 8–13 Hz, beta 13–30 Hz). `band_shares()` returns each band's normalized share of FFT power for the brainwave graph (`BANDS` holds the band edges).
- `live_focus.py`: finds the MuseLSL stream with pylsl (`main()`), checks the channels (`eeg_channels()`), filters chunk by chunk with persistent filter state (`FocusWindows`, 1–50 Hz Butterworth; its optional `measure` argument lets the bridge compute more than the focus coefficient per window), produces one score per second, and plots raw and smoothed (5-point moving average) scores with matplotlib (`show_focus()`).
  - **Gaps:** a sample gap over 0.25 s or invalid samples resets the filter and yields `NaN`, which marks a gap. No data for 3 s shows "Waiting for EEG samples." Every consumer of the scores must treat `NaN` as "signal lost," never as a low score.
- `recording.py`: `record_session()` writes `eeg.csv` and `focus.csv` (columns `Timestamp, Elapsed_Seconds, Focus_Coefficient`) to `recordings/<UTC timestamp>/`.
- `test.py`: offline version of the same pipeline over a CSV.

## Planned architecture

```
Muse ──Bluetooth──> muselsl stream ──LSL──> bridge.py ──WebSocket──> frontend/ (React + Vite)
                                                └──> ElevenLabs (voice nudges, later)
```

### `bridge.py` (new, separate file)

- A **separate file**. Don't modify `live_focus.py` or `focus.py` to build it; those belong to teammates and still need to work on their own.
- Reuse the existing pipeline by importing it (`FocusWindows`, `eeg_channels` from `live_focus.py` and the constants from `focus.py`) instead of copying the signal processing. If something needed isn't importable cleanly, ask before refactoring the original files.
- Connects to the MuseLSL stream the same way `live_focus.py` does, computes scores, and serves them over a local WebSocket (keep the host and port as constants, e.g. `ws://localhost:8765`).
- Sends one JSON message per score, about once a second. Suggested shape:

  ```json
  {"t": 12.0, "raw": 2.41, "smoothed": 2.18, "signal": "ok",
   "bands": {"alpha": 0.10, "beta": 0.82, "theta": 0.08}}
  ```

  `t` is seconds since the session started. When the score is `NaN` or the stream stalls, send `raw` and `smoothed` as `null` with `"signal": "lost"`. JSON can't carry `NaN`, so never send it. If you change this format, update this section and the frontend together.

  `bands` holds each band's share (0–1, adding up to 1) of alpha + beta + theta power for the same window, from `focus.band_shares()`: the FFT of the averaged frontal channels, squared magnitude per bin, summed per band, then normalized. It feeds the brainwave graph and is separate from the Welch-based focus score. It is `null` whenever the signal is lost.
- Should optionally support `--record` the same way `live_focus.py` does, reusing `recording.py`.

### `frontend/` (React + Vite)

- Lives in its own `frontend/` folder with its own `package.json`. Commit `package-lock.json`, and don't upgrade dependencies without asking.
- Suggested structure: a hook for the WebSocket connection (e.g. `useFocusStream`), an `Orb` component, a `FocusGraph` component, and one module of named constants for thresholds, colors and timings.
- **Look:** modern and smooth, made for a projector (large, high contrast, readable from the back of a room, dark background). The orb pulses continuously; its color and pulse speed follow the focus state, with smooth transitions rather than jumps. The graph shows the last 60 seconds with a smooth line.
- **Performance:** keep only the last 60 seconds of points in state so the graph stays fast over long sessions.
- **Connection:** reconnect automatically if the bridge restarts, and show a clear "waiting for headset" or "signal lost" look instead of a frozen or empty screen.

### Mock mode (build this first)

Most frontend work happens without a headset, so the frontend needs a **mock data source** that runs with nothing but Node: no Python, no Muse, no bridge.

- Turn it on with `npm run dev:mock`, or a `?mock` URL parameter, or both. Normal `npm run dev` connects to the real bridge.
- The mock produces messages in **exactly the same shape** as the bridge (`{t, raw, smoothed, signal}`), once a second, and feeds them through the same code path as real data. Components must not know or care whether data is mock or real; only the data-source hook switches.
- Default behavior: a believable score that wanders slowly, with noise, and moves between focused and unfocused stretches every 20–30 seconds.
- **Keyboard controls** for testing the orb on demand: `F` forces focused-level scores, `U` unfocused, `D` noisy/high-variance (drifting), `L` signal lost, `Space` back to automatic. Show a small "MOCK" badge on screen so it's never mistaken for live data in a demo.
- Later, `bridge.py --mock` can send the same fake data over the real WebSocket, to test the connection end to end without a headset. That's optional.

### Focus states

- The **frontend** decides the state from the smoothed score. The bridge only sends scores.
- Start with two states: **focused** and **unfocused**, plus a **signal lost** look. A **drifting** state (when the score varies a lot) may come later.
- Threshold values are **not decided yet**. Keep them as named constants in one place so they're easy to tune. Don't invent final values; use clearly marked placeholders.
- Don't let the orb flicker: a new state must hold for a few seconds before the orb switches.

### Later, lower priority

- **ElevenLabs voice nudges** when focus drops. Call ElevenLabs only from Python (`bridge.py` or a module it uses), with the key read from `.env`. Never put the key in frontend code. Keep nudges rare (a cooldown) so they don't annoy the person being demoed.
- **Replay mode** (low priority, don't build unless asked): have the bridge play back a recorded `focus.csv` at one score per second, in the same message format, as a fallback if the headset fails during the demo.

## Rules

- **Don't change the focus math** (`focus.py`: bands, window, filter, formula) unless the task explicitly asks for it. The team's results depend on it, and both the live and offline paths use it.
- **Secrets:** API keys go in a `.env` file that is never committed. Add new variables to `.env.example` with placeholder values. Never hardcode keys.
- **Git ignore:** `.venv/`, `__pycache__/`, `recordings/`, `.env` and `frontend/node_modules/` must never be committed. Add them to `.gitignore` if they're missing.
- Don't reformat or rewrite unrelated code, since teammates are editing other parts of the repo at the same time.
- When you add or change how to run something (the bridge, the frontend), update `README.md` to match.
- Keep the existing Python style: small functions, constants at the top of the module, clear error messages through `parser.exit(...)` in scripts.
