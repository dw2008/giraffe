// Shared drawing helpers for the scrolling 60-second graphs (focus and brainwaves).
import { useEffect, useState } from 'react'
import { GRAPH_UPDATE_SECONDS, GRAPH_WINDOW_SECONDS } from '../config.js'

export const PAD = { left: 44, right: 12, top: 12, bottom: 30 }

export function makeScales({ width, height }, yMax) {
  const plotW = Math.max(width - PAD.left - PAD.right, 1)
  const plotH = Math.max(height - PAD.top - PAD.bottom, 1)
  return {
    plotW,
    plotH,
    x: (t, tEnd) => PAD.left + ((t - tEnd + GRAPH_WINDOW_SECONDS) / GRAPH_WINDOW_SECONDS) * plotW,
    y: (v) => PAD.top + plotH - (Math.min(v, yMax) / yMax) * plotH,
  }
}

// Split into runs of consecutive non-null values so gaps stay gaps.
// `get(point)` returns the value to plot, or null for a gap.
export function segments(points, get, tEnd, scales) {
  const runs = []
  let run = []
  for (const p of points) {
    const value = get(p)
    if (value === null || value === undefined) {
      if (run.length) runs.push(run)
      run = []
    } else {
      run.push([scales.x(p.t, tEnd), scales.y(value)])
    }
  }
  if (run.length) runs.push(run)
  return runs
}

// Catmull-Rom spline through the points, written as cubic Béziers.
export function smoothPath(run) {
  if (run.length === 1) {
    const [x, y] = run[0]
    return `M${x - 2},${y} L${x + 2},${y}`
  }
  let d = `M${run[0][0]},${run[0][1]}`
  for (let i = 0; i < run.length - 1; i++) {
    const p0 = run[i - 1] ?? run[i]
    const p1 = run[i]
    const p2 = run[i + 1]
    const p3 = run[i + 2] ?? p2
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`
  }
  return d
}

// Pixel size of an element, kept up to date as it resizes.
export function useElementSize(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width: Math.round(width), height: Math.round(height) })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return size
}

// Slide the plotted lines left between updates so they move steadily instead of stepping.
export function useSmoothScroll(scrollRef, latest, plotW) {
  useEffect(() => {
    if (!latest) return undefined
    let frame
    const step = () => {
      const elapsed = Math.min((performance.now() - latest.receivedAt) / 1000, GRAPH_UPDATE_SECONDS)
      const dx = -(elapsed / GRAPH_WINDOW_SECONDS) * plotW
      scrollRef.current?.setAttribute('transform', `translate(${dx} 0)`)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [scrollRef, latest, plotW])
}
