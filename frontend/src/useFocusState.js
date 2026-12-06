// Turns the score stream into what the orb shows: focused, unfocused, lost or waiting.
import { useEffect, useState } from 'react'
import { FOCUS_THRESHOLD, STATE_HOLD_SECONDS } from './config.js'

export function scoreState(smoothed) {
  return smoothed >= FOCUS_THRESHOLD ? 'focused' : 'unfocused'
}

const SCORE_STATES = new Set(['focused', 'unfocused'])

export function useFocusState({ latest, connected, stale, everHadSignal }) {
  const [tracker, setTracker] = useState({ shown: 'waiting', candidate: null, since: 0 })

  useEffect(() => {
    setTracker((prev) => {
      if (!connected || !latest || !everHadSignal) {
        return { shown: 'waiting', candidate: null, since: 0 }
      }
      // Losing the signal shows right away: never pass it off as a low score.
      if (stale || latest.signal !== 'ok') {
        return { shown: 'lost', candidate: null, since: 0 }
      }

      const next = scoreState(latest.smoothed)
      // Coming back from lost/waiting there's nothing to flicker against.
      if (!SCORE_STATES.has(prev.shown)) return { shown: next, candidate: null, since: 0 }
      if (next === prev.shown) return { ...prev, candidate: null }
      if (next !== prev.candidate) return { ...prev, candidate: next, since: latest.t }
      if (latest.t - prev.since >= STATE_HOLD_SECONDS) {
        return { shown: next, candidate: null, since: 0 }
      }
      return prev
    })
  }, [latest, connected, stale, everHadSignal])

  return tracker.shown
}
