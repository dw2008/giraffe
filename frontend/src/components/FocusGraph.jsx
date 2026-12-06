// Last 60 seconds of focus scores as a smooth SVG line. Signal gaps break the line
// instead of dropping it to zero. The plot scrolls continuously between updates.
// The SVG measures its container and draws at that pixel size, so it fills the
// space it's given without stretching the text.
import { useId, useMemo, useRef } from 'react'
import { GRAPH_WINDOW_SECONDS, GRAPH_Y_MAX, STATES } from '../config.js'
import { PAD, makeScales, segments, smoothPath, useElementSize, useSmoothScroll } from './graphUtils.js'
import './FocusGraph.css'

const Y_TICKS = [0, 4, 8, 12].filter((v) => v <= GRAPH_Y_MAX)

export default function FocusGraph({ points, focusThreshold }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '') // safe inside url(#...)
  const wrapRef = useRef(null)
  const scrollRef = useRef(null)
  const size = useElementSize(wrapRef)
  const scales = useMemo(() => makeScales(size, GRAPH_Y_MAX), [size])
  const latest = points[points.length - 1]
  const tEnd = latest?.t ?? 0

  const { raw, smoothed } = useMemo(
    () => ({
      raw: segments(points, (p) => p.raw, tEnd, scales).map(smoothPath),
      smoothed: segments(points, (p) => p.smoothed, tEnd, scales).map(smoothPath),
    }),
    [points, tEnd, scales],
  )

  useSmoothScroll(scrollRef, latest, scales.plotW)

  const { width: W, height: H } = size
  const { plotW, plotH, y } = scales
  const thresholdY = y(focusThreshold)
  const stopOffset = (thresholdY - PAD.top) / plotH

  return (
    <div className="focus-graph-wrap" ref={wrapRef}>
      {W > 0 && H > 0 && (
        <svg className="focus-graph" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <defs>
            <clipPath id={`${id}-clip`}>
              <rect x={PAD.left} y={PAD.top - 4} width={plotW} height={plotH + 8} />
            </clipPath>
            {/* Line is green above the threshold, orange below. */}
            <linearGradient id={`${id}-stroke`} gradientUnits="userSpaceOnUse" x1="0" y1={PAD.top} x2="0" y2={PAD.top + plotH}>
              <stop offset={stopOffset} stopColor={STATES.focused.color} />
              <stop offset={stopOffset} stopColor={STATES.unfocused.color} />
            </linearGradient>
            <filter id={`${id}-glow`} x="-10%" y="-50%" width="120%" height="200%">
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

          <g clipPath={`url(#${id}-clip)`}>
            <g ref={scrollRef}>
              {raw.map((d, i) => (
                <path key={`r${i}`} className="raw-line" d={d} />
              ))}
              {smoothed.map((d, i) => (
                <path key={`g${i}`} className="smoothed-glow" d={d} stroke={`url(#${id}-stroke)`} filter={`url(#${id}-glow)`} />
              ))}
              {smoothed.map((d, i) => (
                <path key={`s${i}`} className="smoothed-line" d={d} stroke={`url(#${id}-stroke)`} />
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
