"""Signal processing shared by the CSV analysis and the live Muse plot."""

from scipy.integrate import trapezoid
from scipy.signal import butter, welch


FRONTAL_CHANNELS = ("AF7", "AF8")
WINDOW_SECONDS = 2.0
STEP_SECONDS = 1.0


def butter_bandpass(lowcut, highcut, fs, order=4):
    nyquist = 0.5 * fs
    return butter(order, [lowcut / nyquist, highcut / nyquist], btype="band")


def focus_coefficient(filtered_frontal, fs):
    frontal_mean = filtered_frontal.mean(axis=1)
    freqs, psd = welch(frontal_mean, fs=fs, nperseg=len(frontal_mean))

    def band_power(low, high):
        band = (freqs >= low) & (freqs <= high)
        return trapezoid(psd[band], freqs[band])

    theta = band_power(4, 8)
    alpha = band_power(8, 13)
    beta = band_power(13, 30)
    denominator = alpha + theta
    return beta / denominator if denominator > 0 else 0.0
