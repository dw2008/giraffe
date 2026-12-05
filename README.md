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
