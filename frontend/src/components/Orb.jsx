// Continuously pulsing orb. Color and pulse speed glide toward the current state
// in an animation loop, so state changes blend instead of jumping.
import { useEffect, useRef } from 'react'
import { ORB_TRANSITION_SECONDS, STATES } from '../config.js'
import './Orb.css'

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export default function Orb({ state }) {
  const ref = useRef(null)
  const targetRef = useRef(STATES[state])
  targetRef.current = STATES[state]

  useEffect(() => {
    let frame
    let last = performance.now()
    let phase = 0
    let period = targetRef.current.pulseSeconds
    let color = hexToRgb(targetRef.current.color)

    function step(now) {
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      const target = targetRef.current
      // Exponential easing: ~95% of the way there after ORB_TRANSITION_SECONDS.
      const k = 1 - Math.exp((-3 * dt) / ORB_TRANSITION_SECONDS)
      const targetColor = hexToRgb(target.color)
      color = color.map((c, i) => c + (targetColor[i] - c) * k)
      period += (target.pulseSeconds - period) * k
      phase = (phase + (dt / period) * 2 * Math.PI) % (2 * Math.PI)

      const pulse = (1 - Math.cos(phase)) / 2 // 0..1, smooth at both ends
      const el = ref.current
      if (el) {
        el.style.setProperty('--orb-rgb', color.map(Math.round).join(', '))
        el.style.setProperty('--pulse', pulse.toFixed(4))
      }
      frame = requestAnimationFrame(step)
    }

    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div className="orb" ref={ref} role="img" aria-label={STATES[state].label}>
      <div className="orb-halo" />
      <div className="orb-ring" />
      <div className="orb-core" />
    </div>
  )
}
