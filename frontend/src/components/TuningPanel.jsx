// Hidden panel (press T) for tuning thresholds live while someone wears the
// headset. A tick on each slider shows where the live value currently sits.
import { DRIFT_WINDOW_SECONDS, STATE_HOLD_SECONDS, STATES, TUNING_RANGES } from '../config.js'
import { DEFAULT_TUNING } from '../useTuning.js'
import './TuningPanel.css'

const ROWS = [
  {
    key: 'focusThreshold',
    label: 'Focus threshold',
    help: 'Smoothed score at or above this is focused, below is unfocused.',
    liveLabel: 'Live smoothed score',
    liveKey: 'smoothed',
    digits: 1,
  },
  {
    key: 'driftThreshold',
    label: 'Drifting threshold',
    help: `Shows Drifting alongside the focus state when the ${DRIFT_WINDOW_SECONDS} s swing reaches this threshold.`,
    liveLabel: `Live ${DRIFT_WINDOW_SECONDS} s swing`,
    liveKey: 'variability',
    digits: 2,
  },
]

function percentOf(key, value) {
  const { min, max } = TUNING_RANGES[key]
  return ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100
}

export default function TuningPanel({ tuning, setValue, reset, live, onClose }) {
  const isDefault = ROWS.every(({ key }) => tuning[key] === DEFAULT_TUNING[key])

  return (
    <aside className="tuning-panel" aria-label="Threshold tuning">
      <div className="tuning-header">
        <strong>Threshold tuning</strong>
        <button type="button" className="tuning-close" onClick={onClose} aria-label="Close tuning panel">
          ×
        </button>
      </div>

      {ROWS.map(({ key, label, help, liveLabel, liveKey, digits }) => {
        const liveValue = live[liveKey]
        const above = liveValue !== null && liveValue >= tuning[key]
        return (
          <div className="tuning-row" key={key}>
            <label className="tuning-label" htmlFor={`tune-${key}`}>
              <span>{label}</span>
              <span className="tuning-value">{tuning[key].toFixed(digits)}</span>
            </label>
            <div className="tuning-slider">
              <input
                id={`tune-${key}`}
                type="range"
                {...TUNING_RANGES[key]}
                value={tuning[key]}
                onChange={(event) => setValue(key, Number(event.target.value))}
              />
              {liveValue !== null && (
                <span className="tuning-live-tick" style={{ left: `${percentOf(key, liveValue)}%` }} />
              )}
            </div>
            <div className="tuning-live">
              {liveLabel}:{' '}
              <span className={above ? 'is-above' : ''}>
                {liveValue === null ? '—' : liveValue.toFixed(digits)}
              </span>
              <span className="tuning-default"> · default {DEFAULT_TUNING[key].toFixed(digits)}</span>
            </div>
            <div className="tuning-help">{help}</div>
          </div>
        )
      })}

      <div className="tuning-state">
        Orb state: <strong style={{ color: STATES[live.state].color }}>{STATES[live.state].label}</strong>
        {live.isDrifting && <span className="drift-status">Drifting</span>}
        <span className="tuning-help"> (changes after holding {STATE_HOLD_SECONDS} s)</span>
      </div>

      <div className="tuning-footer">
        <button type="button" onClick={reset} disabled={isDefault}>
          Reset to defaults
        </button>
        <span className="tuning-help">Saved in this browser · T to close</span>
      </div>
    </aside>
  )
}
