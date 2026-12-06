import { useEffect, useState } from 'react'
import BandGraph, { BandLegend } from './components/BandGraph.jsx'
import FocusGraph from './components/FocusGraph.jsx'
import MockBadge from './components/MockBadge.jsx'
import Orb from './components/Orb.jsx'
import TuningPanel from './components/TuningPanel.jsx'
import { BRIDGE_URL, STATES } from './config.js'
import { useFocusStream } from './data/useFocusStream.js'
import { useFocusState } from './useFocusState.js'
import { useTuning } from './useTuning.js'
import './App.css'

const SCORE_STATES = new Set(['focused', 'unfocused'])

function statusDetail(state, connected) {
  if (state === 'waiting') {
    return connected ? 'Connected, waiting for EEG…' : `Waiting for bridge at ${BRIDGE_URL}…`
  }
  if (state === 'lost') return 'Check headset fit and Bluetooth'
  return 'Live EEG focus score'
}

// T toggles the tuning panel (live and mock), Escape closes it.
function useTuningPanelToggle() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 't' || event.key === 'T') setOpen((was) => !was)
      else if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  return [open, setOpen]
}

export default function App() {
  const stream = useFocusStream()
  const { tuning, setValue, reset } = useTuning()
  const { state, isDrifting, variability } = useFocusState(stream, tuning)
  const [tuningOpen, setTuningOpen] = useTuningPanelToggle()
  const { label, color } = STATES[state]
  const smoothed = stream.latest?.smoothed ?? null
  const hasScore = SCORE_STATES.has(state) && smoothed !== null

  return (
    <main className={`app state-${state}`} style={{ '--state-color': color }}>
      {stream.isMock && (
        <header className="app-header">
          <MockBadge mode={stream.mockMode} />
        </header>
      )}

      <section className="orb-stage">
        <Orb state={state} />
        <div className="state-text">
          <div className="state-label">{label}</div>
          <div className="state-detail">
            {hasScore ? (
              <>
                Score <span className="score">{smoothed.toFixed(1)}</span>
                <span className="drift-status" role="status">{isDrifting ? 'Drifting' : ''}</span>
              </>
            ) : (
              statusDetail(state, stream.connected)
            )}
          </div>
        </div>
      </section>

      <section className="graph-panel">
        <div className="graph-title">Focus score · last 60 s</div>
        <FocusGraph points={stream.points} focusThreshold={tuning.focusThreshold} />
      </section>

      <section className="graph-panel">
        <div className="graph-title graph-title-row">
          <span>Brainwaves · share of α + β + θ power</span>
          <BandLegend latest={stream.latest} />
        </div>
        <BandGraph points={stream.points} />
      </section>

      {tuningOpen && (
        <TuningPanel
          tuning={tuning}
          setValue={setValue}
          reset={reset}
          live={{
            smoothed: hasScore ? smoothed : null,
            variability,
            state,
            isDrifting: hasScore && isDrifting,
          }}
          onClose={() => setTuningOpen(false)}
        />
      )}
    </main>
  )
}
