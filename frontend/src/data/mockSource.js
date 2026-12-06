// Fake focus stream for working without a headset. Emits messages in exactly the
// bridge's shape: {t, raw, smoothed, signal, bands}.
import {
  MOCK_ALPHA_OF_REST,
  MOCK_BETA_SHARE_RANGE,
  MOCK_DRIFT_NOISE,
  MOCK_DRIFT_FLIP_SECONDS,
  MOCK_DRIFT_RANGE,
  MOCK_FOCUSED_LEVEL,
  MOCK_INTERVAL_MS,
  MOCK_PHASE_MAX_SECONDS,
  MOCK_PHASE_MIN_SECONDS,
  MOCK_RAW_MAX,
  MOCK_RAW_MIN,
  MOCK_RAW_NOISE,
  MOCK_SMOOTHING_POINTS,
  MOCK_UNFOCUSED_LEVEL,
} from '../config.js'

export const MOCK_MODES = ['auto', 'focused', 'unfocused', 'drifting', 'lost']

function gaussian() {
  // Box–Muller transform.
  const u = 1 - Math.random()
  const v = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

function randomBetween(low, high) {
  return low + Math.random() * (high - low)
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value))
}

// Fake band shares that follow the fake raw score, like muse.csv does
// (beta ≈ raw / (1 + raw); alpha and theta split the rest). Same as bridge.py --mock.
function mockBands(raw) {
  const beta = clamp(raw / (1 + raw) + gaussian() * 0.03, ...MOCK_BETA_SHARE_RANGE)
  const alphaOfRest = clamp(MOCK_ALPHA_OF_REST + gaussian() * 0.12, 0.2, 0.8)
  const round = (x) => Number(x.toFixed(3))
  return {
    alpha: round((1 - beta) * alphaOfRest),
    beta: round(beta),
    theta: round((1 - beta) * (1 - alphaOfRest)),
  }
}

export function createMockSource({ onMessage }) {
  let mode = 'auto'
  let t = 0
  let level = (MOCK_FOCUSED_LEVEL + MOCK_UNFOCUSED_LEVEL) / 2
  const AUTO_PHASES = ['focused', 'unfocused', 'drifting']
  let autoPhase = AUTO_PHASES[Math.floor(Math.random() * 2)]
  let phaseEndsAt = randomBetween(MOCK_PHASE_MIN_SECONDS, MOCK_PHASE_MAX_SECONDS)
  let driftTarget = level
  let driftHigh = false
  let nextDriftFlip = 0
  let recentRaw = []

  // What the score should currently behave like: the forced mode, or in auto
  // mode the current phase (moves to a different phase every 20-30 s).
  function behavior() {
    if (mode !== 'auto') return mode
    if (t >= phaseEndsAt) {
      const others = AUTO_PHASES.filter((phase) => phase !== autoPhase)
      autoPhase = others[Math.floor(Math.random() * others.length)]
      phaseEndsAt = t + randomBetween(MOCK_PHASE_MIN_SECONDS, MOCK_PHASE_MAX_SECONDS)
    }
    return autoPhase
  }

  function targetLevel(current) {
    if (current === 'focused') return MOCK_FOCUSED_LEVEL
    if (current === 'unfocused') return MOCK_UNFOCUSED_LEVEL
    // Drifting: swing between a high and a low level every few seconds.
    if (t >= nextDriftFlip) {
      driftHigh = !driftHigh
      const [low, high] = MOCK_DRIFT_RANGE
      const mid = (low + high) / 2
      driftTarget = driftHigh ? randomBetween(mid + 1.5, high) : randomBetween(low, mid - 1.5)
      nextDriftFlip = t + randomBetween(...MOCK_DRIFT_FLIP_SECONDS)
    }
    return driftTarget
  }

  function tick() {
    t += MOCK_INTERVAL_MS / 1000

    if (mode === 'lost') {
      recentRaw = [] // smoothing restarts after a gap, like live_focus.py
      onMessage({ t, raw: null, smoothed: null, signal: 'lost', bands: null })
      return
    }

    const current = behavior()
    // Auto wanders slowly; forced modes (keyboard) respond within a few seconds.
    // Drifting always moves fast: that's what makes it drifting.
    const follow = current === 'drifting' ? 0.45 : mode === 'auto' ? 0.15 : 0.4
    level += (targetLevel(current) - level) * follow + gaussian() * 0.3
    const noise = current === 'drifting' ? MOCK_DRIFT_NOISE : MOCK_RAW_NOISE
    const raw = clamp(level + gaussian() * noise, MOCK_RAW_MIN, MOCK_RAW_MAX)

    recentRaw = [...recentRaw, raw].slice(-MOCK_SMOOTHING_POINTS)
    const smoothed = recentRaw.reduce((sum, x) => sum + x, 0) / recentRaw.length

    onMessage({
      t,
      raw: Number(raw.toFixed(3)),
      smoothed: Number(smoothed.toFixed(3)),
      signal: 'ok',
      bands: mockBands(raw),
    })
  }

  const timer = setInterval(tick, MOCK_INTERVAL_MS)

  return {
    setMode(next) {
      if (MOCK_MODES.includes(next)) mode = next
    },
    stop() {
      clearInterval(timer)
    },
  }
}
