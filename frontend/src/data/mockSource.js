// Fake focus stream for working without a headset. Emits messages in exactly the
// bridge's shape: {t, raw, smoothed, signal}.
import {
  MOCK_DRIFT_NOISE,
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

export function createMockSource({ onMessage }) {
  let mode = 'auto'
  let t = 0
  let level = (MOCK_FOCUSED_LEVEL + MOCK_UNFOCUSED_LEVEL) / 2
  let autoPhase = Math.random() < 0.5 ? 'focused' : 'unfocused'
  let phaseEndsAt = randomBetween(MOCK_PHASE_MIN_SECONDS, MOCK_PHASE_MAX_SECONDS)
  let driftTarget = level
  let recentRaw = []

  function targetLevel() {
    if (mode === 'focused') return MOCK_FOCUSED_LEVEL
    if (mode === 'unfocused') return MOCK_UNFOCUSED_LEVEL
    if (mode === 'drifting') {
      if (Math.random() < 0.35) driftTarget = randomBetween(...MOCK_DRIFT_RANGE)
      return driftTarget
    }
    if (t >= phaseEndsAt) {
      autoPhase = autoPhase === 'focused' ? 'unfocused' : 'focused'
      phaseEndsAt = t + randomBetween(MOCK_PHASE_MIN_SECONDS, MOCK_PHASE_MAX_SECONDS)
    }
    return autoPhase === 'focused' ? MOCK_FOCUSED_LEVEL : MOCK_UNFOCUSED_LEVEL
  }

  function tick() {
    t += MOCK_INTERVAL_MS / 1000

    if (mode === 'lost') {
      recentRaw = [] // smoothing restarts after a gap, like live_focus.py
      onMessage({ t, raw: null, smoothed: null, signal: 'lost' })
      return
    }

    // Auto wanders slowly; forced modes (keyboard) respond within a few seconds.
    const follow = { auto: 0.15, focused: 0.4, unfocused: 0.4, drifting: 0.45 }[mode]
    level += (targetLevel() - level) * follow + gaussian() * 0.3
    const noise = mode === 'drifting' ? MOCK_DRIFT_NOISE : MOCK_RAW_NOISE
    const raw = clamp(level + gaussian() * noise, MOCK_RAW_MIN, MOCK_RAW_MAX)

    recentRaw = [...recentRaw, raw].slice(-MOCK_SMOOTHING_POINTS)
    const smoothed = recentRaw.reduce((sum, x) => sum + x, 0) / recentRaw.length

    onMessage({
      t,
      raw: Number(raw.toFixed(3)),
      smoothed: Number(smoothed.toFixed(3)),
      signal: 'ok',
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
