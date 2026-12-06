# giraffe

Live EEG focus tracking for a Muse headset.

## Run on Windows

From PowerShell in this folder, set up the project once.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Turn on Bluetooth and the Muse. If the Muse is connected to its phone app, disconnect it there. In the first PowerShell window, start the EEG stream.

```powershell
.\.venv\Scripts\muselsl.exe stream --backend bleak --lsltime
```

Once MuseLSL reports that it is streaming EEG, leave that window running and open a second PowerShell window in this folder.

```powershell
.\.venv\Scripts\python.exe live_focus.py
```

The first point appears after two seconds of usable EEG. The graph shows the most recent 60 seconds and adds a focus index every second using the preceding two seconds of AF7 and AF8. The index is the same EEG proxy used by the CSV analysis, beta power divided by alpha plus theta power. Blinks, movement, and electrode contact can affect the values.

The raw line shows each focus score. The smoothed line averages the latest five scores, using the scores available at startup and restarting after a signal gap.

If more than one headset is nearby, run `.\.venv\Scripts\muselsl.exe list --backend bleak` and add `--name Muse-XXXX` to the stream command to pick yours.

## Record and stop a session

With MuseLSL running in the first window, start the plot with recording enabled in the second window.

```powershell
.\.venv\Scripts\python.exe live_focus.py --record
```

Close the plot or press Ctrl+C in the second window. Wait for the **Saved recording to** message, then press Ctrl+C in the first window to stop Bluetooth streaming.

Each session gets its own timestamped folder under `recordings`. The app writes both files as data arrives and closes them when you stop.

- `eeg.csv` contains every received EEG sample with its LSL timestamp and channel values.
- `focus.csv` contains each completed focus window with its end timestamp, elapsed seconds, and score.

## Analyze the recording

```powershell
.\.venv\Scripts\python.exe test.py
```

The CSV analysis reads the bundled `muse.csv` and prints the first five window scores and the mean.

## Dashboard (frontend)

The projector dashboard lives in `frontend/` (React + Vite). It needs Node.js and npm. Install once from the `frontend` folder:

```powershell
# Windows (PowerShell)
cd frontend
npm install
```

```bash
# macOS (Terminal)
cd frontend
npm install
```

### Mock mode (no headset, no Python)

```
npm run dev:mock
```

Open the URL Vite prints (usually http://localhost:5173). You can also add `?mock` to the URL of a normal `npm run dev` session. A yellow **MOCK** badge is always shown, so mock data can't be mistaken for a live demo.

Mock data uses the same message format as the bridge and moves between focused, unfocused and drifting stretches every 20 to 30 seconds. Keyboard controls:

| Key | Effect |
| --- | --- |
| `F` | Force focused-level scores |
| `U` | Force unfocused-level scores |
| `D` | Drifting: scores swing between high and low every few seconds |
| `L` | Signal lost |
| `Space` | Back to automatic |
| `T` | Open or close the tuning panel (also works in live mode) |

### Live mode

```
npm run dev
```

This connects to the bridge at `ws://localhost:8765` and reconnects on its own if the bridge restarts. Until scores arrive, the dashboard shows **Waiting for headset**. It shows **Signal lost** when the bridge reports a gap or sends nothing for 3 seconds.

### Brainwave graph

Below the focus graph, a second graph shows the last 60 seconds of **alpha (red)**, **beta (green)** and **theta (blue)**. Each line is that band's share of alpha + beta + theta power, in percent, so the three always add up to 100%. The bridge computes the shares for each 2-second window with `focus.band_shares()`: the FFT of the averaged AF7/AF8 signal, power as the squared magnitude of each frequency bin, summed over each band (theta 4–8 Hz, alpha 8–13 Hz, beta 13–30 Hz), then divided by the total. This is separate from the focus score, which still uses Welch's method in `focus_coefficient()`.

In `muse.csv`, beta is about 80% and alpha and theta about 10% each. Beta covers a much wider frequency range (17 Hz against 4–5 Hz), and muscle activity adds to it, so a large beta share is expected. The legend shows each band's latest share.

### Focus states and tuning

The orb shows one of three states, decided from the smoothed score:

- **Drifting:** the smoothed score swings a lot. Its standard deviation over the last 5 seconds is at or above the drifting threshold.
- **Focused:** not drifting, and the smoothed score is at or above the focus threshold.
- **Unfocused:** not drifting, and the smoothed score is below the focus threshold.

A new state has to hold for 3 seconds before the orb switches, so it doesn't flicker.

Neither threshold is calibrated yet. The defaults in `frontend/src/config.js` (focus 5.8, drifting 1.0) are placeholders based on `muse.csv`. To change them while the dashboard runs, press **T** to open the tuning panel. It has a slider for each threshold, shows the live score and 5-second swing (a white tick on each slider marks where the live value sits), and shows which state the orb is in. Changes take effect immediately and are saved in that browser until you press **Reset to defaults**. Once the team settles on values, put them in `config.js` so every laptop uses them.

## Bridge to the dashboard

`bridge.py` serves the live focus scores to the dashboard over a WebSocket at `ws://localhost:8765`, one message per second. It uses the same signal processing as `live_focus.py`.

With MuseLSL streaming in the first window, start the bridge in a second window.

```powershell
# Windows (PowerShell)
.\.venv\Scripts\python.exe bridge.py
```

```bash
# macOS (Terminal)
.venv/bin/python bridge.py
```

Add `--record` to save the session to `recordings/` the same way `live_focus.py` does. Press Ctrl+C to stop. The dashboard reconnects on its own when you restart the bridge.

To test the dashboard connection without a headset, send fake scores instead:

```powershell
# Windows (PowerShell)
.\.venv\Scripts\python.exe bridge.py --mock
```

```bash
# macOS (Terminal)
.venv/bin/python bridge.py --mock
```

Each message looks like `{"t": 12.0, "raw": 2.41, "smoothed": 2.18, "signal": "ok", "bands": {"alpha": 0.10, "beta": 0.82, "theta": 0.08}}`, where `t` is seconds since the session started. `bands` is each band's share of alpha + beta + theta power for the same 2-second window: the FFT power (squared magnitude) summed over each band, divided by the total of the three. When the EEG has a gap or stalls, `raw`, `smoothed` and `bands` are `null` and `signal` is `"lost"`. In mock mode the signal drops out for 4 seconds every 90 seconds, so the dashboard's signal-lost look gets tested too.

If you updated from an older checkout, reinstall the requirements first, because the bridge needs the `websockets` package.

### Testing with the headset

The bridge can only be fully tested with a real Muse. Follow the step-by-step plan in [TESTING.md](TESTING.md), which also lists what was already verified without a headset.
