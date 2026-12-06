// Last 60 seconds of alpha, beta and theta as each band's share (%) of their
// total power, one colored line per band. Gaps break the lines like FocusGraph.
import { useId, useMemo, useRef } from 'react'
import { BAND_GRAPH_Y_MAX, BANDS, GRAPH_WINDOW_SECONDS } from '../config.js'
import { PAD, makeScales, segments, smoothPath, useElementSize, useSmoothScroll } from './graphUtils.js'
import './FocusGraph.css'

const Y_TICKS = [0, 25, 50, 75, 100]

// Color key with each band's latest share, e.g. "● α Alpha 10%".
export function BandLegend({ latest }) {
  return (
    <div className="band-legend">
      {BANDS.map(({ key, symbol, label, hz, color }) => {
        const share = latest?.bands?.[key]
        return (
          <span key={key} className="band-legend-item" title={hz} style={{ '--band-color': color }}>
            <span className="band-swatch" />
            <span className="band-name">
              {symbol} {label}
            </span>
            <span className="band-value">{share === undefined || share === null ? '—' : `${Math.round(share * 100)}%`}</span>
          </span>
        )
      })}
    </div>
  )
}

export default function BandGraph({ points }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '') // safe inside url(#...)
  const wrapRef = useRef(null)
  const scrollRef = useRef(null)
  const size = useElementSize(wrapRef)
  const scales = useMemo(() => makeScales(size, BAND_GRAPH_Y_MAX), [size])
  const latest = points[points.length - 1]
  const tEnd = latest?.t ?? 0

  const lines = useMemo(
    () =>
      BANDS.map(({ key, color }) => ({
        key,
        color,
        paths: segments(
          points,
          (p) => (p.bands ? p.bands[key] * 100 : null),
          tEnd,
          scales,
        ).map(smoothPath),
      })),
    [points, tEnd, scales],
  )

  useSmoothScroll(scrollRef, latest, scales.plotW)

  const { width: W, height: H } = size
  const { plotW, plotH, y } = scales

  return (
    <div className="focus-graph-wrap" ref={wrapRef}>
      {W > 0 && H > 0 && (
        <svg className="focus-graph" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <defs>
            <clipPath id={`${id}-clip`}>
              <rect x={PAD.left} y={PAD.top - 4} width={plotW} height={plotH + 8} />
            </clipPath>
          </defs>

          {Y_TICKS.map((v) => (
            <g key={v}>
              <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
              <text className="axis-label" x={PAD.left - 10} y={y(v)} textAnchor="end" dominantBaseline="middle">
                {v}%
              </text>
            </g>
          ))}

          <g clipPath={`url(#${id}-clip)`}>
            <g ref={scrollRef}>
              {lines.map(({ key, color, paths }) =>
                paths.map((d, i) => <path key={`${key}${i}`} className="band-line" d={d} stroke={color} />),
              )}
            </g>
          </g>

          <text className="axis-label" x={PAD.left} y={H - 8}>−{GRAPH_WINDOW_SECONDS}s</text>
          <text className="axis-label" x={W - PAD.right} y={H - 8} textAnchor="end">now</text>
        </svg>
      )}
    </div>
  )
}
