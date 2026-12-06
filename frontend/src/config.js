// All tunable numbers for the dashboard live here.
//
// Score ranges come from running the real pipeline over the bundled muse.csv:
//   raw:      min 0.39, median 5.78, max 16.25 (5th–95th pct 1.06–11.82, very noisy)
//   smoothed: min 1.94, median 6.01, max 8.99 (5th–95th pct 2.89–8.07)
// That is one short sample from one person. Retune once the team has real sessions.

// ---- Bridge connection -------------------------------------------------------
export const BRIDGE_URL = 'ws://localhost:8765'
export const RECONNECT_MIN_MS = 1000
export const RECONNECT_MAX_MS = 5000
// No message for this long counts as "signal lost" even if the socket is open.
export const STALE_AFTER_MS = 3000

// ---- Focus states ------------------------------------------------------------
// The two thresholds below are only DEFAULTS. While the dashboard runs, press T
// to open the tuning panel and change them live; the panel's values are saved in
// that browser and override these until "Reset to defaults".
//
// PLACEHOLDER: not decided by the team yet. Set near the median smoothed score of
// muse.csv so the mock spends time on both sides. Tune with real recordings.
export const FOCUS_THRESHOLD = 5.8
// PLACEHOLDER: drifting = the smoothed score's standard deviation over the last
// DRIFT_WINDOW_SECONDS is at least this. In muse.csv that spread has median 0.66
// and 90th percentile 1.2, so 1.0 marks roughly the most variable fifth.
export const DRIFT_THRESHOLD = 1.0
export const DRIFT_WINDOW_SECONDS = 5 // from the newest score back into the past
export const DRIFT_MIN_POINTS = 3 // fewer valid scores than this (e.g. after a gap): can't call drifting
// A new state must hold this long before the orb switches (prevents flicker).
export const STATE_HOLD_SECONDS = 3

// Slider ranges for the tuning panel (press T).
export const TUNING_RANGES = {
  focusThreshold: { min: 0, max: 12, step: 0.1 },
  driftThreshold: { min: 0, max: 4, step: 0.05 },
}
export const TUNING_STORAGE_KEY = 'giraffe.tuning.v1'

export const STATES = {
  focused: { label: 'Focused', color: '#2ee6a6', pulseSeconds: 3.6 },
  drifting: { label: 'Drifting', color: '#f2d544', pulseSeconds: 2.4 },
  unfocused: { label: 'Unfocused', color: '#ff8a3d', pulseSeconds: 1.6 },
  lost: { label: 'Signal lost', color: '#6b7280', pulseSeconds: 5.0 },
  waiting: { label: 'Waiting for headset', color: '#64748b', pulseSeconds: 5.0 },
}
// Seconds for the orb to blend its color and pulse speed to a new state.
export const ORB_TRANSITION_SECONDS = 1.5

// ---- Graph -------------------------------------------------------------------
export const GRAPH_WINDOW_SECONDS = 60
export const GRAPH_UPDATE_SECONDS = 1 // bridge and mock both send one score per second
export const GRAPH_Y_MAX = 12 // scores above this are clipped at the top

// ---- Brainwave graph -----------------------------------------------------------
// Each band's share of alpha + beta + theta power (FFT power summed per band,
// computed by focus.band_shares() in the bridge), shown in percent.
// In muse.csv beta is ~80% and alpha and theta ~10% each.
export const BANDS = [
  { key: 'alpha', symbol: 'α', label: 'Alpha', hz: '8–13 Hz', color: '#ff4d5e' }, // red
  { key: 'beta', symbol: 'β', label: 'Beta', hz: '13–30 Hz', color: '#3ee07a' }, // green
  { key: 'theta', symbol: 'θ', label: 'Theta', hz: '4–8 Hz', color: '#4d9dff' }, // blue
]
export const BAND_GRAPH_Y_MAX = 100 // percent

// ---- Mock data ---------------------------------------------------------------
export const MOCK_INTERVAL_MS = 1000
export const MOCK_SMOOTHING_POINTS = 5 // same 5-point moving average as live_focus.py
export const MOCK_FOCUSED_LEVEL = 7.5
export const MOCK_UNFOCUSED_LEVEL = 3.5
export const MOCK_PHASE_MIN_SECONDS = 20
export const MOCK_PHASE_MAX_SECONDS = 30
export const MOCK_RAW_NOISE = 2.2 // std dev of per-second noise around the level
export const MOCK_DRIFT_NOISE = 4.5 // noisier raw scores in drifting mode
export const MOCK_DRIFT_RANGE = [1.5, 10] // drifting mode swings between the low and high end of this
export const MOCK_DRIFT_FLIP_SECONDS = [5, 7] // how often drifting mode switches between high and low
// Mock band shares follow the fake raw score, like muse.csv: beta ≈ raw / (1 + raw).
export const MOCK_BETA_SHARE_RANGE = [0.3, 0.92]
export const MOCK_ALPHA_OF_REST = 0.53 // alpha / (alpha + theta), median in muse.csv
export const MOCK_RAW_MIN = 0.3
export const MOCK_RAW_MAX = 16
