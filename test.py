import numpy as np
import pandas as pd
from scipy.signal import butter, lfilter, welch

# 1. Load the dataset
df = pd.read_csv('muse.csv')

# Handle missing values by interpolation
sensor_cols = ['TP9', 'AF7', 'AF8', 'TP10']
df[sensor_cols] = df[sensor_cols].interpolate(method='linear').bfill().ffill()

# Estimate sampling rate (fs) from timestamps
timestamps = df['Timestamp'].values
dt = np.diff(timestamps)
fs = 1.0 / np.mean(dt[dt > 0])
print(f"Estimated Sampling Rate: {fs:.2f} Hz")


# 2. Define Bandpass Filter
def butter_bandpass(lowcut, highcut, fs, order=4):
  nyq = 0.5 * fs
  low = lowcut / nyq
  high = highcut / nyq
  b, a = butter(order, [low, high], btype='band')
  return b, a


def bandpass_filter(data, lowcut, highcut, fs, order=4):
  b, a = butter_bandpass(lowcut, highcut, fs, order=order)
  y = lfilter(b, a, data)
  return y


# Filter frontal channels (AF7, AF8)
filtered_af7 = bandpass_filter(df['AF7'].values, 1.0, 50.0, fs)
filtered_af8 = bandpass_filter(df['AF8'].values, 1.0, 50.0, fs)


# 3. Compute Sliding Window Focus Coefficient
window_sec = 2.0
step_sec = 1.0
window_samples = int(window_sec * fs)
step_samples = int(step_sec * fs)

focus_coefficients = []
time_points = []

for start in range(
    0, len(df) - window_samples, step_samples
):
  end = start + window_samples
  t_mid = df['Timestamp'].values[end]

  # Extract window for frontal channels
  sig_af7 = filtered_af7[start:end]
  sig_af8 = filtered_af8[start:end]
  sig_frontal = (sig_af7 + sig_af8) / 2.0  # Average frontal channels

  # Compute PSD using Welch's method
  freqs, psd = welch(sig_frontal, fs=fs, nperseg=len(sig_frontal))

  # Band power integration
  theta_band = np.trapz(
      psd[(freqs >= 4) & (freqs <= 8)], freqs[(freqs >= 4) & (freqs <= 8)]
  )
  alpha_band = np.trapz(
      psd[(freqs >= 8) & (freqs <= 13)], freqs[(freqs >= 8) & (freqs <= 13)]
  )
  beta_band = np.trapz(
      psd[(freqs >= 13) & (freqs <= 30)], freqs[(freqs >= 13) & (freqs <= 30)]
  )

  # Engagement / Focus Index calculation
  # Prevent division by zero
  denominator = alpha_band + theta_band
  focus_index = beta_band / denominator if denominator > 0 else 0

  focus_coefficients.append(focus_index)
  time_points.append(t_mid)

# Output results summary
results_df = pd.DataFrame(
    {'Timestamp': time_points, 'Focus_Coefficient': focus_coefficients}
)
print(results_df.head())
print(
    f"Average Focus Coefficient: {results_df['Focus_Coefficient'].mean():.4f}"
)