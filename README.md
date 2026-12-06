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

Each message looks like `{"t": 12.0, "raw": 2.41, "smoothed": 2.18, "signal": "ok"}`, where `t` is seconds since the session started. When the EEG has a gap or stalls, `raw` and `smoothed` are `null` and `signal` is `"lost"`. In mock mode the signal drops out for 4 seconds every 90 seconds, so the dashboard's signal-lost look gets tested too.

If you updated from an older checkout, reinstall the requirements first, because the bridge needs the `websockets` package.

### Bridge test checklist

**Already tested without a headset** (on macOS, Python 3.11):

- `--mock` sends correctly shaped messages once a second. A second bridge on the same port exits with a clear message, and Ctrl+C stops cleanly.
- The live path was tested with a fake stream that replays `muse.csv`:
  - Scores match `FocusWindows` exactly.
  - Smoothing is a 5-point average that restarts after gaps.
  - `t` never decreases.
  - A 4-second stall sends `"lost"` once a second after 3 seconds.
  - A disconnect exits with a clear message.
  - `--record` writes every row.
- The dashboard's connection code was run against `bridge.py --mock`. It keeps retrying while the bridge is down and reconnects within about a second after a restart.

**Still needs a real Muse.** Run MuseLSL with `--lsltime`, then the bridge, then the dashboard (`npm run dev` on the frontend branch):

1. **Connect:** the bridge prints `Connected to Muse EEG at 256 Hz` and `Receiving EEG`. Within about 3 seconds, the dashboard switches from "Waiting for headset" to Focused or Unfocused.
2. **Same scores as the plot:** run `live_focus.py` in a third window at the same time. LSL allows several readers. The bridge's scores should match the plot's raw and smoothed values. A small offset in which window ends each second is fine.
3. **Smooth timeline:** over several minutes, the graph should scroll steadily and never clear itself. If it clears, `t` jumped or went backwards. Check that MuseLSL was started with `--lsltime`.
4. **Signal loss:** lift the headset off your forehead, or cover AF7/AF8, for about 10 seconds. The dashboard should show "Signal lost" within about 3 seconds, never a low score. Put it back on, and scores should resume within a few seconds.
5. **Headset off or MuseLSL stopped:** the bridge should exit with `EEG stream disconnected`, and the dashboard should show "Waiting for bridge…". Restart MuseLSL and the bridge, and the dashboard should reconnect on its own.
6. **Recording:** run with `--record`, stop with Ctrl+C, and check that `Saved recording to` is printed. `eeg.csv` and `focus.csv` should be in the new `recordings/` folder, with about one focus row per second.
7. **Windows:** repeat steps 1, 5 and 6 on Windows. Ctrl+C handling and the "port in use" message (run two bridges) were only tested on macOS.
8. **Demo run:** wear the headset for a full 3 to 5 minute Monkeytype session. Check that the bridge stays up and the dashboard stays responsive.
9. **Threshold tuning:** note the smoothed scores while typing in Monkeytype and while resting or looking away. Use them to replace the placeholder `FOCUS_THRESHOLD` (5.8) in `frontend/src/config.js` on the frontend branch.
