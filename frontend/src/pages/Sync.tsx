import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

const CINEPOLIS_API = import.meta.env.VITE_API_URL
const BACKEND_SYNC_API = import.meta.env.VITE_BACKEND_SYNC_API
const SYNC_AUTH_TOKEN = import.meta.env.VITE_SYNC_AUTH_TOKEN

interface SyncStats {
  totalReceived: number
  inserted: number
  updated: number
  skipped: number
  failed: number
}

export default function Sync() {
  const [status, setStatus] = useState<string>('Ready to sync')
  const [stats, setStats] = useState<SyncStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [jobRunId, setJobRunId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const runSync = async () => {
    setIsLoading(true)
    setError(null)
    setStats(null)

    try {
      // STEP 1: Browser fetches Cinepolis API
      setStatus('Fetching shows from Cinepolis API...')

      const response = await fetch(CINEPOLIS_API, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`Cinepolis API Error: ${response.status}`)
      }

      const data = await response.json()

      if (!data?.status || !data?.data?.allShows) {
        throw new Error('Invalid API response format')
      }

      const allShows = data.data.allShows;
      console.log(`Fetched ${allShows.length} shows from Cinepolis`)
      setStatus(`Fetched ${allShows.length} shows. Sending to backend...`)

      // STEP 2: Send raw data to backend
      const syncResponse = await fetch(BACKEND_SYNC_API, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${SYNC_AUTH_TOKEN}`,
        },
        body: JSON.stringify({ allShows }),
      })

      if (!syncResponse.ok) {
        const errorData = await syncResponse.json().catch(() => ({}))
        throw new Error(errorData.error || `Backend Error: ${syncResponse.status}`)
      }

      const result = await syncResponse.json();

      setJobRunId(result.jobRunId)
      setStats(result.stats)
      setStatus('Sync completed successfully!')

      console.log('Sync complete:', result)

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sync failed'
      setError(message)
      setStatus('Sync failed')
      console.error('Error:', err)
    } finally {
      setIsLoading(false)
    }
  }

  // Auto-run sync on mount
  useEffect(() => {
    runSync()
  }, [])

  return (
    <div className="page sync-page">
      <header className="page-header">
        <h1>Cinepolis Sync</h1>
        <div className="nav-links">
          <Link to="/shows" className="nav-link">Browse Shows →</Link>
          <Link to="/master/add" className="nav-link">Add Master Movie →</Link>
        </div>
      </header>

      <main className="page-content">
        <div className="sync-status">
          <p className={`status ${error ? 'error' : ''}`}>{status}</p>

          <button
            onClick={runSync}
            disabled={isLoading}
            className="sync-button"
          >
            {isLoading ? 'Syncing...' : 'Run Sync'}
          </button>
        </div>

        {error && <p className="error-message">Error: {error}</p>}

        {stats && (
          <div className="stats-box">
            <h3>Sync Results</h3>
            <p className="job-id"><strong>Job ID:</strong> {jobRunId}</p>
            <table className="stats-table">
              <tbody>
                <tr><td>Total Received:</td><td>{stats.totalReceived}</td></tr>
                <tr><td>Inserted:</td><td className="inserted">{stats.inserted}</td></tr>
                <tr><td>Updated:</td><td className="updated">{stats.updated}</td></tr>
                <tr><td>Skipped:</td><td className="skipped">{stats.skipped}</td></tr>
                <tr><td>Failed:</td><td className="failed">{stats.failed}</td></tr>
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div >
  );
}