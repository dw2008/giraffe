// Live-adjustable thresholds. Defaults come from config.js; changes made in the
// tuning panel are remembered in this browser (localStorage) until reset.
import { useCallback, useEffect, useState } from 'react'
import { DRIFT_THRESHOLD, FOCUS_THRESHOLD, TUNING_RANGES, TUNING_STORAGE_KEY } from './config.js'

const LEGACY_TUNING_STORAGE_KEY = 'giraffe.tuning.v1'
const LEGACY_FOCUS_THRESHOLD = 5.8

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
    const current = localStorage.getItem(TUNING_STORAGE_KEY)
    const saved = JSON.parse(current ?? localStorage.getItem(LEGACY_TUNING_STORAGE_KEY) ?? '{}')

    // The old dashboard saved its defaults on load, even if no slider was moved.
    if (current === null && saved.focusThreshold === LEGACY_FOCUS_THRESHOLD) {
      delete saved.focusThreshold
    }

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
