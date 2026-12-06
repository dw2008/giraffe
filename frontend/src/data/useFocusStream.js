// The only place that knows whether data is mock or real. Both sources feed the
// same handleMessage path, so components can't tell them apart.
import { useEffect, useRef, useState } from 'react'
import {
  BANDS,
  BRIDGE_URL,
  GRAPH_WINDOW_SECONDS,
  STALE_AFTER_MS,
} from '../config.js'
import { createMockSource } from './mockSource.js'
import { createWebSocketSource } from './websocketSource.js'

// `npm run dev:mock` (Vite mode "mock") or any URL with ?mock
export const IS_MOCK =
  import.meta.env.MODE === 'mock' ||
  new URLSearchParams(window.location.search).has('mock')

const MOCK_KEYS = { f: 'focused', u: 'unfocused', d: 'drifting', l: 'lost', ' ': 'auto' }

const finiteOrNull = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null)

// Band shares (0–1) for alpha, beta and theta, or null unless all three are usable.
function normalizeBands(bands) {
  if (!bands || typeof bands !== 'object') return null
  const out = {}
  for (const { key } of BANDS) {
    const share = finiteOrNull(bands[key])
    if (share === null) return null
    out[key] = share
  }
  return out
}

// Never trust the wire: NaN can't arrive as JSON, but be defensive anyway.
function normalize(message) {
  const t = finiteOrNull(message?.t)
  if (t === null) return null
  const raw = finiteOrNull(message.raw)
  const smoothed = finiteOrNull(message.smoothed)
  const ok = message.signal === 'ok' && smoothed !== null
  return {
    t,
    raw: ok ? raw : null,
    smoothed: ok ? smoothed : null,
    bands: ok ? normalizeBands(message.bands) : null,
    signal: ok ? 'ok' : 'lost',
    receivedAt: performance.now(),
  }
}

export function useFocusStream() {
  const [points, setPoints] = useState([])
  const [connected, setConnected] = useState(false)
  const [stale, setStale] = useState(false)
  const [everHadSignal, setEverHadSignal] = useState(false)
  const [mockMode, setMockMode] = useState('auto')
  const sourceRef = useRef(null)
  const lastReceivedRef = useRef(0)

  useEffect(() => {
    function handleMessage(message) {
      const point = normalize(message)
      if (!point) return
      lastReceivedRef.current = point.receivedAt
      setStale(false)
      if (point.signal === 'ok') setEverHadSignal(true)
      setPoints((prev) => {
        const last = prev[prev.length - 1]
        // A smaller t means the bridge restarted its session: start fresh.
        const base = last && point.t < last.t ? [] : prev
        const cutoff = point.t - GRAPH_WINDOW_SECONDS - 1
        return [...base.filter((p) => p.t >= cutoff), point]
      })
    }

    const source = IS_MOCK
      ? createMockSource({ onMessage: handleMessage })
      : createWebSocketSource({
          url: BRIDGE_URL,
          onMessage: handleMessage,
          onConnectionChange: setConnected,
        })
    if (IS_MOCK) setConnected(true)
    sourceRef.current = source

    const staleTimer = setInterval(() => {
      const last = lastReceivedRef.current
      setStale(last > 0 && performance.now() - last > STALE_AFTER_MS)
    }, 500)

    return () => {
      clearInterval(staleTimer)
      source.stop()
    }
  }, [])

  useEffect(() => {
    if (!IS_MOCK) return undefined
    function onKeyDown(event) {
      const mode = MOCK_KEYS[event.key.toLowerCase()]
      if (!mode) return
      event.preventDefault()
      sourceRef.current?.setMode(mode)
      setMockMode(mode)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return {
    points,
    latest: points[points.length - 1] ?? null,
    connected,
    stale,
    everHadSignal,
    isMock: IS_MOCK,
    mockMode,
  }
}
