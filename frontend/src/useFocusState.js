// Turns the score stream into what the orb shows: focused, drifting, unfocused,
// lost or waiting. Thresholds come in as arguments so they can be tuned live.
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

export function scoreState(smoothed, variability, { focusThreshold, driftThreshold }) {
  if (variability !== null && variability >= driftThreshold) return 'drifting'
  return smoothed >= focusThreshold ? 'focused' : 'unfocused'
}

const SCORE_STATES = new Set(['focused', 'drifting', 'unfocused'])

export function useFocusState({ points, latest, connected, stale, everHadSignal }, thresholds) {
  const [tracker, setTracker] = useState({ shown: 'waiting', candidate: null, since: 0 })
  const variability = useMemo(() => scoreVariability(points), [points])
  const { focusThreshold, driftThreshold } = thresholds

  useEffect(() => {
    setTracker((prev) => {
      if (!connected || !latest || !everHadSignal) {
        return { shown: 'waiting', candidate: null, since: 0 }
      }
      // Losing the signal shows right away: never pass it off as a low score.
      if (stale || latest.signal !== 'ok') {
        return { shown: 'lost', candidate: null, since: 0 }
      }

      const next = scoreState(latest.smoothed, variability, { focusThreshold, driftThreshold })
      // Coming back from lost/waiting there's nothing to flicker against.
      if (!SCORE_STATES.has(prev.shown)) return { shown: next, candidate: null, since: 0 }
      if (next === prev.shown) return { ...prev, candidate: null }
      if (next !== prev.candidate) return { ...prev, candidate: next, since: latest.t }
      if (latest.t - prev.since >= STATE_HOLD_SECONDS) {
        return { shown: next, candidate: null, since: 0 }
      }
      return prev
    })
  }, [latest, connected, stale, everHadSignal, variability, focusThreshold, driftThreshold])

  return { state: tracker.shown, variability }
}
