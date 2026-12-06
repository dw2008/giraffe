// Last 60 seconds of focus scores as a smooth SVG line. Signal gaps break the line
// instead of dropping it to zero. The plot scrolls continuously between updates.
// The SVG measures its container and draws at that pixel size, so it fills the
// space it's given without stretching the text.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FOCUS_THRESHOLD,
  GRAPH_WINDOW_SECONDS,
  GRAPH_UPDATE_SECONDS,
  GRAPH_Y_MAX,
  STATES,
} from '../config.js'
import './FocusGraph.css'

const PAD = { left: 44, right: 12, top: 12, bottom: 30 }
const Y_TICKS = [0, 4, 8, 12].filter((v) => v <= GRAPH_Y_MAX)

function makeScales({ width, height }) {
  const plotW = Math.max(width - PAD.left - PAD.right, 1)
  const plotH = Math.max(height - PAD.top - PAD.bottom, 1)
  return {
    plotW,
    plotH,
    x: (t, tEnd) => PAD.left + ((t - tEnd + GRAPH_WINDOW_SECONDS) / GRAPH_WINDOW_SECONDS) * plotW,
    y: (v) => PAD.top + plotH - (Math.min(v, GRAPH_Y_MAX) / GRAPH_Y_MAX) * plotH,
  }
}

// Split into runs of consecutive non-null values so gaps stay gaps.
function segments(points, key, tEnd, scales) {
  const runs = []
  let run = []
  for (const p of points) {
    if (p[key] === null) {
      if (run.length) runs.push(run)
      run = []
    } else {
      run.push([scales.x(p.t, tEnd), scales.y(p[key])])
    }
  }
  if (run.length) runs.push(run)
  return runs
}

// Catmull-Rom spline through the points, written as cubic Béziers.
function smoothPath(run) {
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

function useElementSize(ref) {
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

export default function FocusGraph({ points }) {
  const wrapRef = useRef(null)
  const scrollRef = useRef(null)
  const size = useElementSize(wrapRef)
  const scales = useMemo(() => makeScales(size), [size])
  const latest = points[points.length - 1]
  const tEnd = latest?.t ?? 0

  const { raw, smoothed } = useMemo(
    () => ({
      raw: segments(points, 'raw', tEnd, scales).map(smoothPath),
      smoothed: segments(points, 'smoothed', tEnd, scales).map(smoothPath),
    }),
    [points, tEnd, scales],
  )

  // Slide left between updates so the line moves steadily instead of stepping.
  useEffect(() => {
    if (!latest) return undefined
    let frame
    const step = () => {
      const elapsed = Math.min((performance.now() - latest.receivedAt) / 1000, GRAPH_UPDATE_SECONDS)
      const dx = -(elapsed / GRAPH_WINDOW_SECONDS) * scales.plotW
      scrollRef.current?.setAttribute('transform', `translate(${dx} 0)`)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [latest, scales])

  const { width: W, height: H } = size
  const { plotW, plotH, y } = scales
  const thresholdY = y(FOCUS_THRESHOLD)
  const stopOffset = (thresholdY - PAD.top) / plotH

  return (
    <div className="focus-graph-wrap" ref={wrapRef}>
      {W > 0 && H > 0 && (
        <svg className="focus-graph" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <defs>
            <clipPath id="plot-clip">
              <rect x={PAD.left} y={PAD.top - 4} width={plotW} height={plotH + 8} />
            </clipPath>
            {/* Line is green above the threshold, orange below. */}
            <linearGradient id="score-stroke" gradientUnits="userSpaceOnUse" x1="0" y1={PAD.top} x2="0" y2={PAD.top + plotH}>
              <stop offset={stopOffset} stopColor={STATES.focused.color} />
              <stop offset={stopOffset} stopColor={STATES.unfocused.color} />
            </linearGradient>
            <filter id="line-glow" x="-10%" y="-50%" width="120%" height="200%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
          </defs>

          {Y_TICKS.map((v) => (
            <g key={v}>
              <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
              <text className="axis-label" x={PAD.left - 10} y={y(v)} textAnchor="end" dominantBaseline="middle">
                {v}
              </text>
            </g>
          ))}

          <line className="threshold" x1={PAD.left} x2={W - PAD.right} y1={thresholdY} y2={thresholdY} />

          <g clipPath="url(#plot-clip)">
            <g ref={scrollRef}>
              {raw.map((d, i) => (
                <path key={`r${i}`} className="raw-line" d={d} />
              ))}
              {smoothed.map((d, i) => (
                <path key={`g${i}`} className="smoothed-glow" d={d} stroke="url(#score-stroke)" filter="url(#line-glow)" />
              ))}
              {smoothed.map((d, i) => (
                <path key={`s${i}`} className="smoothed-line" d={d} stroke="url(#score-stroke)" />
              ))}
            </g>
          </g>

          <text className="axis-label" x={PAD.left} y={H - 8}>−{GRAPH_WINDOW_SECONDS}s</text>
          <text className="axis-label" x={W - PAD.right} y={H - 8} textAnchor="end">now</text>
        </svg>
      )}
    </div>
  )
}
