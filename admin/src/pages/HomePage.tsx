import { useEffect, useState } from 'react'

import { API_URL, getHealth, type Health } from '../services/api'

// Page d'exemple : appelle /health et affiche l'état de l'API et de la base.
function HomePage() {
  const [health, setHealth] = useState<Health | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    getHealth()
      .then(setHealth)
      .catch(() => setError(true))
  }, [])

  return (
    <main style={{ maxWidth: 640, margin: '4rem auto', padding: '0 1rem' }}>
      <h1>Fitness — Administration</h1>
      {error && <p>API ({API_URL}) : <strong>injoignable</strong></p>}
      {!error && !health && <p>Chargement…</p>}
      {health && (
        <p>
          API : <strong>{health.status}</strong> · base de données : <strong>{health.database}</strong>
        </p>
      )}
    </main>
  )
}

export default HomePage
