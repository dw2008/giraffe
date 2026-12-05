import numpy as np
import pandas as pd
from scipy.signal import lfilter

from focus import (
    FRONTAL_CHANNELS,
    STEP_SECONDS,
    WINDOW_SECONDS,
    butter_bandpass,
    focus_coefficient,
)


def main():
    df = pd.read_csv("muse.csv")
    frontal = df[list(FRONTAL_CHANNELS)].interpolate().bfill().ffill().to_numpy()
    timestamps = df["Timestamp"].to_numpy()
    dt = np.diff(timestamps)
    fs = 1.0 / np.mean(dt[dt > 0])
    print(f"Estimated Sampling Rate: {fs:.2f} Hz")

    b, a = butter_bandpass(1.0, 50.0, fs)
    filtered = lfilter(b, a, frontal, axis=0)
    window_samples = int(WINDOW_SECONDS * fs)
    step_samples = int(STEP_SECONDS * fs)

    results = []
    for start in range(0, len(df) - window_samples, step_samples):
        end = start + window_samples
        index = focus_coefficient(filtered[start:end], fs)
        results.append((timestamps[end], index))

    results_df = pd.DataFrame(results, columns=["Timestamp", "Focus_Coefficient"])
    print(results_df.head())
    print(f"Average Focus Coefficient: {results_df['Focus_Coefficient'].mean():.4f}")


if __name__ == "__main__":
    main()
