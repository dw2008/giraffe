// Tracks the orb's focus state and the separate drifting indicator.
import { useEffect, useMemo, useState } from 'react'
import { DRIFT_MIN_POINTS, DRIFT_WINDOW_SECONDS, STATE_HOLD_SECONDS } from './config.js'

// How much the smoothed score swings: its standard deviation over the last
// DRIFT_WINDOW_SECONDS (from the newest point back). Null if too few points.
export function scoreVariability(points) {
  const latest = points[points.length - 1]
  if (!latest) return null
  const recent = points
    .filter((p) => p.signal === 'ok' && p.t > latest.t - DRIFT_WINDOW_SECONDS)
    .map((p) => p.smoothed)
  if (recent.length < DRIFT_MIN_POINTS) return null
  const mean = recent.reduce((sum, x) => sum + x, 0) / recent.length
  const variance = recent.reduce((sum, x) => sum + (x - mean) ** 2, 0) / recent.length
  return Math.sqrt(variance)
}

const NO_DRIFT = { shown: false, candidate: null }
const WAITING = { focus: { shown: 'waiting', candidate: null }, drift: NO_DRIFT }
const LOST = { focus: { shown: 'lost', candidate: null }, drift: NO_DRIFT }

function holdState(previous, next, time) {
  if (next === previous.shown) {
    return previous.candidate === null ? previous : { shown: next, candidate: null }
  }
  if (next !== previous.candidate) return { shown: previous.shown, candidate: next, since: time }
  if (time - previous.since >= STATE_HOLD_SECONDS) return { shown: next, candidate: null }
  return previous
}

export function updateFocusState(previous, { latest, connected, stale, everHadSignal }, thresholds, variability) {
  if (!connected || !latest || !everHadSignal) return WAITING
  if (stale || latest.signal !== 'ok') return LOST

  const nextFocus = latest.smoothed >= thresholds.focusThreshold ? 'focused' : 'unfocused'
  const nextDrift = variability !== null && variability >= thresholds.driftThreshold
  // The first usable reading establishes both indicators immediately.
  if (previous.focus.shown === 'waiting' || previous.focus.shown === 'lost') {
    return {
      focus: { shown: nextFocus, candidate: null },
      drift: { shown: nextDrift, candidate: null },
    }
  }

  const focus = holdState(previous.focus, nextFocus, latest.t)
  const drift = holdState(previous.drift, nextDrift, latest.t)

  return focus === previous.focus && drift === previous.drift ? previous : { focus, drift }
}

export function useFocusState({ points, latest, connected, stale, everHadSignal }, thresholds) {
  const [tracker, setTracker] = useState(WAITING)
  const variability = useMemo(() => scoreVariability(points), [points])
  const { focusThreshold, driftThreshold } = thresholds

  useEffect(() => {
    setTracker((previous) => updateFocusState(
      previous,
      { latest, connected, stale, everHadSignal },
      { focusThreshold, driftThreshold },
      variability,
    ))
  }, [latest, connected, stale, everHadSignal, variability, focusThreshold, driftThreshold])

  return { state: tracker.focus.shown, isDrifting: tracker.drift.shown, variability }
}
