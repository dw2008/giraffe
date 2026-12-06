import FocusGraph from './components/FocusGraph.jsx'
import MockBadge from './components/MockBadge.jsx'
import Orb from './components/Orb.jsx'
import { BRIDGE_URL, STATES } from './config.js'
import { useFocusStream } from './data/useFocusStream.js'
import { useFocusState } from './useFocusState.js'
import './App.css'

function statusDetail(state, connected) {
  if (state === 'waiting') {
    return connected ? 'Connected, waiting for EEG…' : `Waiting for bridge at ${BRIDGE_URL}…`
  }
  if (state === 'lost') return 'Check headset fit and Bluetooth'
  return 'Live EEG focus score'
}

export default function App() {
  const stream = useFocusStream()
  const state = useFocusState(stream)
  const { label, color } = STATES[state]
  const hasScore = (state === 'focused' || state === 'unfocused') && stream.latest?.smoothed != null

  return (
    <main className={`app state-${state}`} style={{ '--state-color': color }}>
      <header className="app-header">
        <h1>AI Focus Detector</h1>
        {stream.isMock && <MockBadge mode={stream.mockMode} />}
      </header>

      <section className="orb-stage">
        <Orb state={state} />
        <div className="state-text">
          <div className="state-label">{label}</div>
          <div className="state-detail">
            {hasScore ? (
              <>
                Score <span className="score">{stream.latest.smoothed.toFixed(1)}</span>
              </>
            ) : (
              statusDetail(state, stream.connected)
            )}
          </div>
        </div>
      </section>

      <section className="graph-panel">
        <div className="graph-title">Focus score · last 60 s</div>
        <FocusGraph points={stream.points} />
      </section>
    </main>
  )
}
