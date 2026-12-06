// Always visible in mock mode so fake data is never mistaken for a live demo.
import './MockBadge.css'

export default function MockBadge({ mode }) {
  return (
    <div className="mock-badge">
      <span className="mock-tag">MOCK</span>
      <span className="mock-mode">{mode}</span>
      <span className="mock-keys">F focused · U unfocused · D drifting · L lost · Space auto · T tuning</span>
    </div>
  )
}
