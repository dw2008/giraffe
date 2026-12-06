# Headset test plan

Step-by-step tests for everything that can only be checked with a real Muse. Run them in order the first time you have the headset. Each test lists what to do, what you should see, and what to check if it fails.

**Keep this file current.** When a feature is added, add its headset tests here, and record each run in the [results log](#results-log) at the bottom.

## What's already verified without a headset

These passed on macOS (Python 3.11, Node 25), so there's no need to repeat them:

| Feature | How it was tested | Result |
| --- | --- | --- |
| Dashboard mock mode | Node simulation of the mock stream and the focus-state logic | Scores in the `muse.csv` range; switches between focused and unfocused every 20–30 s; 3 s hold prevents flicker |
| `bridge.py --mock` | Python WebSocket client | Correct `{t, raw, smoothed, signal}` shape once a second; port-in-use message; clean Ctrl+C |
| `bridge.py` live path | Fake LSL stream replaying `muse.csv` | Scores match `FocusWindows` exactly; smoothing restarts after gaps; `t` never decreases; stall sends `"lost"` once a second after 3 s; disconnect exits clearly; `--record` writes every row |
| Dashboard ↔ bridge | Dashboard's WebSocket code run in Node against `bridge.py --mock` | Retries while the bridge is down, connects on start, reconnects within about 1 s after a restart |
| Drifting state | 30-minute Node simulations of each mock mode through the real state logic | Steady focused/unfocused data reads as drifting about 1% of the time. Swinging data (`D`) reads as drifting about 70% of the time, and the orb still switches about 3 times a minute (see Test G) |
| Tuning panel | Lint and production build only | Not yet tried in a browser |
| Brainwave bands | `test.py` before and after the `focus.py`/`live_focus.py` change; live-path replay of `muse.csv`; mock bridge and dashboard mock statistics | `test.py` output identical. Bands match `band_shares()` exactly, add up to 100%, and are `null` on lost messages. Mock shares match `muse.csv` (beta ~84%, alpha and theta ~8%). The graph itself has only been linted and built |

Not verified anywhere yet: real EEG, Windows, the dashboard's look in a real browser on the projector, the tuning panel and brainwave graph in a browser, and both thresholds.

---

## 0. Before you start

1. **Get the code.** These tests need both the `frontend` and `bridge` branches. Merge both into `main` (or into a test branch) and check that out. `frontend/` and `bridge.py` should both be present.
2. **Python setup** (once, or again after pulling, since the bridge added `websockets`):

   ```powershell
   # Windows (PowerShell)
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

   ```bash
   # macOS (Terminal), needs Python 3.10+
   python3 -m venv .venv
   .venv/bin/python -m pip install -r requirements.txt
   ```

3. **Frontend setup** (once):

   ```bash
   cd frontend
   npm install
   ```

4. **Headset:** charged, powered on, and **disconnected from the Muse phone app**. On macOS, give your terminal app Bluetooth permission in System Settings → Privacy & Security → Bluetooth.
5. **Smoke test without the headset:** run `bridge.py --mock` and `npm run dev`, and check that the dashboard shows moving scores with no MOCK badge. The badge only appears in the frontend's own mock mode. If this fails, fix it before touching the headset.

## 1. Start everything

Use three terminal windows, all in the repo folder.

| Window | Windows (PowerShell) | macOS (Terminal) |
| --- | --- | --- |
| 1: EEG stream | `.\.venv\Scripts\muselsl.exe stream --backend bleak --lsltime` | `.venv/bin/muselsl stream --backend bleak --lsltime` |
| 2: bridge | `.\.venv\Scripts\python.exe bridge.py` | `.venv/bin/python bridge.py` |
| 3: dashboard | `cd frontend` then `npm run dev` | `cd frontend` then `npm run dev` |

Wait for window 1 to report it is streaming before starting window 2. Open the URL from window 3 (usually http://localhost:5173), **without** `?mock`.

Always use `--lsltime`. Without it, timestamps can jump and break the graph's timeline.

---

## Test A: Bridge connects and scores

| Step | Do | Expect | If it fails |
| --- | --- | --- | --- |
| A1 | Start the bridge (window 2) | `Connected to Muse EEG at 256 Hz`, then `Serving focus scores on ws://localhost:8765`, then `Receiving EEG` | "No matching Muse EEG stream": is window 1 streaming? On macOS, check Bluetooth permission and the LSL library steps in the README |
| A2 | Open the dashboard | Window 2 prints `Dashboard connected (1 open)` | Check the dashboard is on the same machine and not using `?mock` |
| A3 | Wait about 3 s | Dashboard switches from "Waiting for headset" to Focused or Unfocused, and the graph starts drawing | If it stays on "Waiting", note what window 2 prints |
| A4 | Also run `live_focus.py` in a 4th window | Its raw and smoothed values match the dashboard's score. A one-second offset in which window is shown is fine | If they differ consistently, report it: both should use the same processing |

## Test B: Dashboard with live data

Set the browser window to the right half of the projector (or screen), as in the demo.

| Step | Do | Expect |
| --- | --- | --- |
| B1 | Sit still, eyes open, for 1 minute | The orb pulses continuously and the graph scrolls smoothly (no stepping or freezing) |
| B2 | Watch the graph for 2+ minutes | It shows the last 60 s, never clears itself, and the newest point stays at the right edge |
| B3 | Watch state changes | The orb's color and pulse speed blend smoothly, and it never flips back and forth within 3 s |
| B4 | Stand at the back of the room | State label, score and graph line are readable on the projector |
| B5 | Check the corner | There is **no** yellow MOCK badge |
| B6 | Check the whole screen | Orb, focus graph and brainwave graph are all visible without scrolling |

## Test C: Signal loss and recovery

| Step | Do | Expect | If it fails |
| --- | --- | --- | --- |
| C1 | Lift the headset off your forehead (or cover AF7/AF8) for 10 s | Within about 3 s: gray orb and "Signal lost". The graph line **breaks** instead of dropping to a low score | A low score instead of "lost" is a bug: note the time and what the bridge printed |
| C2 | Put it back on | Scores resume within a few seconds. The graph starts a new line segment after the gap | |
| C3 | Stop window 1 (Ctrl+C) or turn the Muse off | Within about 3 s "Signal lost". The bridge then exits with `EEG stream disconnected`, and the dashboard shows "Waiting for bridge…" | |
| C4 | Restart window 1, then the bridge | The dashboard reconnects on its own (no page reload) and scores resume. The graph starts fresh | If you have to reload the page, that's a bug |
| C5 | Stop only the bridge (Ctrl+C) and start it again | The dashboard shows "Waiting for bridge…", then reconnects within about 5 s | |

## Test D: Recording

| Step | Do | Expect |
| --- | --- | --- |
| D1 | Stop the bridge. Start it with `--record` | `Recording to …/recordings/<timestamp>` is printed |
| D2 | Run for about 2 minutes, then press Ctrl+C in window 2 | `Saved recording to …` is printed **before** the bridge exits |
| D3 | Open the new folder | `eeg.csv` (many rows) and `focus.csv` (about one row per second, columns `Timestamp, Elapsed_Seconds, Focus_Coefficient`) |

## Test E: Windows

Steps A1–A3, C3–C5 and D1–D3 were only ever run on macOS. Repeat them on a Windows laptop, and also:

| Step | Do | Expect |
| --- | --- | --- |
| E1 | Start a second bridge while one is running | `Port 8765 is in use. Is another bridge already running?` |
| E2 | Press Ctrl+C in the bridge window | It prints `Stopping the bridge.` and exits within about 1 s |

## Test F: Threshold tuning

Both thresholds are placeholders: focus 5.8 and drifting 1.0 (`FOCUS_THRESHOLD` and `DRIFT_THRESHOLD` in `frontend/src/config.js`). Tune them live with the tuning panel, and record a session to back up the numbers.

| Step | Do | Expect | If it fails |
| --- | --- | --- | --- |
| F1 | On the dashboard, press **T** | The tuning panel opens bottom right, with sliders for the focus and drifting thresholds, the live score and 5 s swing, and the orb state | Nothing happens: click the page first so it has keyboard focus |
| F2 | Drag the focus threshold slider | The dashed line on the graph moves with it, and the graph line's green/orange split follows | |
| F3 | Reload the page and press T again | Your slider values are still there | |
| F4 | Press **Reset to defaults** | Values go back to 5.8 and 1.00, and the button greys out | |

Then collect real data:

1. Restart the bridge with `--record`, and keep the tuning panel open.
2. Note the clock time, then do **1 minute of rest**: eyes open, looking at a blank wall, not typing. Watch the live score and swing in the panel, and write down their typical range.
3. Note the time, then do **2 minutes of Monkeytype**, trying hard. Write down the typical range again.
4. Note the time, then do **1 minute of deliberately scattered attention**: type a few words, look away, chat, check your phone, go back to typing. Write down the swing values.
5. Note the time, then do **1 minute of rest** again.
6. Stop with Ctrl+C. In the recording's `focus.csv`, use `Elapsed_Seconds` and your notes to find each stretch, and check what you wrote down.
7. **Focus threshold:** set it between the typing and resting scores. **Drifting threshold:** set it between the swing values while steadily typing or resting and those during the scattered minute. Use the sliders and watch whether the orb follows. Put the numbers in the results log.
8. Repeat with a second person if possible: scores vary between people.
9. Once the team agrees on values, put them in `FOCUS_THRESHOLD` and `DRIFT_THRESHOLD` in `config.js`, and press **Reset to defaults** on every demo laptop so the new defaults apply.

If typing and resting scores overlap a lot, or the swing during steady typing is as high as during scattered attention, report that to the team before tuning further. The orb can only be as good as the score.

## Test G: Drifting state

Run this after Test F, with tuned thresholds.

| Step | Do | Expect | If it fails |
| --- | --- | --- | --- |
| G1 | Type steadily in Monkeytype for 1 minute | The orb stays Focused (green). Drifting (yellow) appears rarely, or not at all | Drifting often: raise the drifting threshold in the panel |
| G2 | Rest steadily for 1 minute | The orb stays Unfocused (orange), and rarely drifts | |
| G3 | Alternate every few seconds for 1 minute: type a few words, look away, type again | The orb shows Drifting (yellow, medium pulse) most of the time | Never drifting: lower the drifting threshold, and check that the swing in the panel actually rises |
| G4 | Watch the switches during G3 | The orb doesn't switch more often than every few seconds. With the 5 s window, some switching between drifting and focused/unfocused is expected; in simulation it was about 3 switches a minute | If it's distracting in the demo, report it: options are a longer window or making drifting hold longer before it ends |
| G5 | Lift the headset off during drifting | "Signal lost" within about 3 s, same as Test C | |

## Test H: Brainwave graph

| Step | Do | Expect | If it fails |
| --- | --- | --- | --- |
| H1 | Look at the brainwave graph | Three lines: red alpha, green beta, blue theta. The legend shows a percentage for each, and the three add up to about 100% | No lines while the focus graph is drawing: check that the bridge is the new version (its messages need a `bands` field) |
| H2 | Compare with `muse.csv` | Roughly beta 60–90%, alpha and theta 5–20% each. Very different numbers are worth noting in the results log, not necessarily a bug | |
| H3 | **Eyes-closed check:** sit still with eyes open for 20 s, then close your eyes for 20 s, then open them | The red alpha share should rise with eyes closed. Alpha rising when the eyes close is the classic EEG sanity check. It is strongest at the back of the head, so on the forehead sensors (AF7/AF8) the rise may be modest | No change at all: note it, check headset fit, and repeat once. A small rise is fine |
| H4 | Clench your jaw or frown for 5 s | Beta (green) jumps: muscle activity shows up as high-frequency power. Good to know before the demo, since frowning at Monkeytype will raise beta | |
| H5 | Lift the headset off for 10 s | All three lines break (gap) at the same time as the focus graph, and the legend shows "—" | Lines dropping to 0% instead of breaking is a bug |
| H6 | Watch for a minute | All three lines scroll in step with the focus graph | |

## Test I: Full demo rehearsal

Run the demo exactly as planned: projector, Monkeytype in the left half, dashboard in the right half, someone wearing the Muse. Close the tuning panel first (T).

| Step | Do | Expect |
| --- | --- | --- |
| I1 | 3–5 minutes of Monkeytype, with a deliberate break in the middle (look away, chat) | The orb goes Focused while typing and Unfocused (or Drifting) during the break, within a few seconds |
| I2 | Watch the bridge window the whole time | No errors, and the bridge stays up |
| I3 | Afterwards | The laptop didn't sleep and the dashboard didn't freeze. Note anything the audience would notice |
| I4 | Record the run with `--record` | Keep it as backup data for the fallback slides |
| I5 | Check the screen | No tuning panel and no MOCK badge are visible |

---

## Results log

Add one row per test run.

| Date | Platform | Tester | Tests | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| | | | | | |
