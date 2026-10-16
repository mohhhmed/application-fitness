import { useEffect, useState } from 'react'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

type ApiStatus = 'chargement' | 'ok' | 'injoignable'

function App() {
  const [status, setStatus] = useState<ApiStatus>('chargement')

  useEffect(() => {
    fetch(`${API_URL}/health`)
      .then((res) => setStatus(res.ok ? 'ok' : 'injoignable'))
      .catch(() => setStatus('injoignable'))
  }, [])

  return (
    <main style={{ maxWidth: 640, margin: '4rem auto', padding: '0 1rem' }}>
      <h1>Fitness — Administration</h1>
      <p>
        API ({API_URL}) : <strong>{status}</strong>
      </p>
    </main>
  )
}

export default App
