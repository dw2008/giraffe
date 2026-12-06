// Live-adjustable thresholds. Defaults come from config.js; changes made in the
// tuning panel are remembered in this browser (localStorage) until reset.
import { useCallback, useEffect, useState } from 'react'
import { DRIFT_THRESHOLD, FOCUS_THRESHOLD, TUNING_RANGES, TUNING_STORAGE_KEY } from './config.js'

export const DEFAULT_TUNING = {
  focusThreshold: FOCUS_THRESHOLD,
  driftThreshold: DRIFT_THRESHOLD,
}

function clampToRange(key, value) {
  const { min, max } = TUNING_RANGES[key]
  return Math.min(max, Math.max(min, value))
}

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(TUNING_STORAGE_KEY) ?? '{}')
    const tuning = { ...DEFAULT_TUNING }
    for (const key of Object.keys(DEFAULT_TUNING)) {
      if (typeof saved[key] === 'number' && Number.isFinite(saved[key])) {
        tuning[key] = clampToRange(key, saved[key])
      }
    }
    return tuning
  } catch {
    return { ...DEFAULT_TUNING }
  }
}

export function useTuning() {
  const [tuning, setTuning] = useState(loadSaved)

  useEffect(() => {
    try {
      localStorage.setItem(TUNING_STORAGE_KEY, JSON.stringify(tuning))
    } catch {
      // Storage blocked (private window etc.): tuning still works for this session.
    }
  }, [tuning])

  const setValue = useCallback((key, value) => {
    setTuning((prev) => ({ ...prev, [key]: clampToRange(key, value) }))
  }, [])

  const reset = useCallback(() => setTuning({ ...DEFAULT_TUNING }), [])

  return { tuning, setValue, reset }
}
