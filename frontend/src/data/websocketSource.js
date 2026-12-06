// Real data source: connects to bridge.py and reconnects if it restarts.
import { RECONNECT_MAX_MS, RECONNECT_MIN_MS } from '../config.js'

export function createWebSocketSource({ url, onMessage, onConnectionChange }) {
  let socket = null
  let retryTimer = null
  let retryDelay = RECONNECT_MIN_MS
  let stopped = false

  function connect() {
    socket = new WebSocket(url)

    socket.onopen = () => {
      retryDelay = RECONNECT_MIN_MS
      onConnectionChange(true)
    }

    socket.onmessage = (event) => {
      try {
        onMessage(JSON.parse(event.data))
      } catch {
        console.warn('Ignoring non-JSON message from bridge:', event.data)
      }
    }

    socket.onclose = () => {
      onConnectionChange(false)
      if (stopped) return
      retryTimer = setTimeout(connect, retryDelay)
      retryDelay = Math.min(retryDelay * 2, RECONNECT_MAX_MS)
    }

    // An error is always followed by close, which handles the retry.
    socket.onerror = () => {}
  }

  connect()

  return {
    setMode() {},
    stop() {
      stopped = true
      clearTimeout(retryTimer)
      socket?.close()
    },
  }
}
