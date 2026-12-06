"""Signal processing shared by the CSV analysis and the live Muse plot."""

import numpy as np
from scipy.integrate import trapezoid
from scipy.signal import butter, welch


FRONTAL_CHANNELS = ("AF7", "AF8")
WINDOW_SECONDS = 2.0
STEP_SECONDS = 1.0
# Band edges in Hz for band_shares(); the same bands focus_coefficient() uses.
BANDS = {"theta": (4, 8), "alpha": (8, 13), "beta": (13, 30)}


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


def band_shares(filtered_frontal, fs):
    """Each band's share of theta + alpha + beta power, for the brainwave graph.

    Takes the FFT of the averaged frontal channels, uses the squared magnitude
    of each bin as its power, sums the bins in [low, high) Hz for each band,
    and divides by the total of the three bands so the shares add up to 1.
    This is separate from focus_coefficient(), which uses Welch's PSD.
    """
    frontal_mean = filtered_frontal.mean(axis=1)
    power = np.abs(np.fft.rfft(frontal_mean)) ** 2
    freqs = np.fft.rfftfreq(len(frontal_mean), d=1.0 / fs)
    sums = {
        name: power[(freqs >= low) & (freqs < high)].sum()
        for name, (low, high) in BANDS.items()
    }
    total = sum(sums.values())
    if total <= 0:
        return {name: np.nan for name in BANDS}
    return {name: value / total for name, value in sums.items()}
