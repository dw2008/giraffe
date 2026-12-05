"""Save incoming EEG samples and focus windows for a live session."""

import csv
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path


@contextmanager
def record_session(labels):
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
    directory = (Path("recordings") / stamp).resolve()
    directory.mkdir(parents=True)

    with (
        (directory / "eeg.csv").open("x", newline="", encoding="utf-8") as eeg_file,
        (directory / "focus.csv").open("x", newline="", encoding="utf-8") as focus_file,
    ):
        eeg = csv.writer(eeg_file)
        focus = csv.writer(focus_file)
        eeg.writerow(("Timestamp", *labels))
        focus.writerow(("Timestamp", "Elapsed_Seconds", "Focus_Coefficient"))
        print(f"Recording to {directory}", flush=True)

        def write(samples, timestamps, focus_rows):
            eeg.writerows((timestamp, *sample) for timestamp, sample in zip(timestamps, samples))
            focus.writerows(focus_rows)
            eeg_file.flush()
            focus_file.flush()

        yield write

    print(f"Saved recording to {directory}", flush=True)
