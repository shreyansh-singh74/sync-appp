import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';

const BACKEND_API = import.meta.env.VITE_BACKEND_API || 'http://localhost:8000'

interface Show {
  id: string
  movieName: string
  genre: string | null
  rating: string | null
  duration: string | null
  cinemaName: string | null
  screenName: string | null
  showDate: string | null
  showTime: string | null
  posterUrl: string | null
  updatedAt: string
}

interface Pagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

interface Filters {
  movie: string | null
  startDate: string | null
  endDate: string | null
  hideOld: boolean
}

interface ApiResponse {
  shows: Show[]
  pagination: Pagination
  filters: Filters
}

interface MasterDetail extends Show {
  rawData?: Record<string, unknown> | null
  movieFormat?: string | null
  isActive?: string | null
}

export default function Shows() {
  const [shows, setShows] = useState<Show[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [movieFilter, setMovieFilter] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [hideOld, setHideOld] = useState(true)
  const [currentPage, setCurrentPage] = useState(1)
  const [limit] = useState(20)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editData, setEditData] = useState<MasterDetail | null>(null)
  const [editRawJson, setEditRawJson] = useState<string>('')
  const [editError, setEditError] = useState<string | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  const fetchShows = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.set('page', currentPage.toString());
      params.set('limit', limit.toString());
      params.set('hideOld', hideOld.toString());
      
      if (movieFilter.trim()) {
        params.set('movie', movieFilter.trim());
      }
      if (startDate) {
        params.set('startDate', startDate);
      }
      if (endDate) {
        params.set('endDate', endDate);
      }

      const response = await fetch(`${BACKEND_API}/api/shows?${params}`);
      
      if (!response.ok) {
        throw new Error(`API Error: ${response.status}`)
      }

      const data: ApiResponse = await response.json();
      setShows(data.shows);
      setPagination(data.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch shows')
      setShows([]);
    } finally {
      setLoading(false);
    }
  }, [currentPage, limit, movieFilter, startDate, endDate, hideOld])

  useEffect(() => {
    fetchShows()
  }, [fetchShows]);

  // Reset to page 1 when filters change
  const handleFilterChange = () => {
    setCurrentPage(1)
  }

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '-';
    try {
      const date = new Date(dateStr)
      return date.toLocaleDateString('en-IN', { 
        day: 'numeric', 
        month: 'short',
        year: 'numeric'
      });
    } catch {
      return dateStr;
    }
  }

  const formatTime = (timeStr: string | null) => {
    if (!timeStr) return '-'
    try {
      // Normalize to a simple "HH:MM" string without timezone shifts
      const timeOnlyMatch = /^(\d{2}):(\d{2})/.exec(timeStr)
      let hhmm = ''

      if (timeOnlyMatch) {
        hhmm = `${timeOnlyMatch[1]}:${timeOnlyMatch[2]}`
      } else if (timeStr.includes('T')) {
        // e.g. "2026-02-02T10:45:00.000Z" -> "10:45"
        const afterT = timeStr.split('T')[1] || ''
        hhmm = afterT.slice(0, 5)
      }

      if (!hhmm) {
        return timeStr
      }

      const [hhStr, mmStr] = hhmm.split(':')
      const hh = Number(hhStr)
      const mm = Number(mmStr)
      if (Number.isNaN(hh) || Number.isNaN(mm)) {
        return timeStr
      }

      const date = new Date()
      date.setHours(hh, mm, 0, 0)

      return date.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    } catch {
      return timeStr
    }
  }

  const formatDuration = (duration: string | null) => {
    if (!duration) return '-'
    const mins = parseInt(duration)
    if (isNaN(mins)) return duration
    const hrs = Math.floor(mins / 60)
    const remainingMins = mins % 60
    return hrs > 0 ? `${hrs}h ${remainingMins}m` : `${mins}m`
  }

  const openEdit = async (id: string) => {
    try {
      setEditError(null)
      setSavingEdit(false)
      const resp = await fetch(`${BACKEND_API}/api/master/${id}`)
      if (!resp.ok) {
        throw new Error(`Failed to load master show: ${resp.status}`)
      }
      const data = await resp.json() as MasterDetail
      setEditingId(id)
      setEditData(data)
      setEditRawJson(JSON.stringify((data as any).rawData ?? null, null, 2))
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Failed to load master show')
    }
  }

  const closeEdit = () => {
    setEditingId(null)
    setEditData(null)
    setEditRawJson('')
    setEditError(null)
    setSavingEdit(false)
  }

  const saveEdit = async () => {
    if (!editingId || !editData) return
    setSavingEdit(true)
    setEditError(null)
    try {
      let parsedRaw: unknown = null
      if (editRawJson.trim()) {
        parsedRaw = JSON.parse(editRawJson)
        if (parsedRaw !== null && typeof parsedRaw !== 'object') {
          throw new Error('rawData JSON must be an object or null')
        }
      }

      const payload: any = {
        movieName: editData.movieName,
        genre: editData.genre,
        rating: editData.rating,
        duration: editData.duration,
        cinemaName: editData.cinemaName,
        screenName: editData.screenName,
        showDate: editData.showDate,
        showTime: editData.showTime,
        rawData: parsedRaw,
      }

      const resp = await fetch(`${BACKEND_API}/api/master/${editingId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}))
        throw new Error(body.error || `Failed to save edits: ${resp.status}`)
      }

      closeEdit()
      await fetchShows()
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Failed to save edits')
    } finally {
      setSavingEdit(false)
    }
  }

  return (
    <div className="page shows-page">
      <header className="page-header">
        <h1>Shows</h1>
        <div className="nav-links">
          <Link to="/" className="nav-link">← Sync</Link>
          <Link to="/master/add" className="nav-link">Add Master Movie →</Link>
        </div>
      </header>

      <main className="page-content">
        {/* Filters */}
        <div className="filters-section">
          <div className="filter-row">
            <div className="filter-group">
              <label htmlFor="movie-search">Movie</label>
              <input
                id="movie-search"
                type="text"
                placeholder="Search by movie name..."
                value={movieFilter}
                onChange={(e) => {
                  setMovieFilter(e.target.value);
                  handleFilterChange();
                }}
                className="filter-input"
              />
            </div>

            <div className="filter-group">
              <label htmlFor="start-date">From Date</label>
              <input
                id="start-date"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value)
                  handleFilterChange()
                }}
                className="filter-input"
              />
            </div>

            <div className="filter-group">
              <label htmlFor="end-date">To Date</label>
              <input
                id="end-date"
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value)
                  handleFilterChange()
                }}
                className="filter-input"
              />
            </div>

            <div className="filter-group checkbox-group">
              <label>
                <input
                  type="checkbox"
                  checked={hideOld}
                  onChange={(e) => {
                    setHideOld(e.target.checked);
                    handleFilterChange();
                  }}
                />
                Hide finished shows
              </label>
            </div>

          </div>
        </div>

        {/* Results Info */}
        {pagination && (
          <div className="results-info">
            Showing {shows.length > 0 ? ((currentPage - 1) * limit + 1) : 0} - {Math.min(currentPage * limit, pagination.total)} of {pagination.total} shows
          </div>
        )}

        {/* Error */}
        {error && <div className="error-message">{error}</div>}

        {/* Loading */}
        {loading && <div className="loading">Loading shows...</div>}

        {/* Shows Table */}
        {!loading && !error && (
          <div className="table-container">
            <table className="shows-table">
              <thead>
                <tr>
                  <th>Movie</th>
                  <th>Cinema</th>
                  <th>Screen</th>
                  <th>Date</th>
                  <th>Time</th>
                  <th>Duration</th>
                  <th>Rating</th>
                  <th>Edit</th>
                </tr>
              </thead>
              <tbody>
                {shows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="no-data">No shows found</td>
                  </tr>
                ) : (
                    shows.map((show) => (
                      <tr key={show.id}>
                        <td className="movie-cell">
                          <span className="movie-name">{show.movieName}</span>
                          {show.genre && <span className="movie-genre">{show.genre}</span>}
                        </td>
                        <td>{show.cinemaName || '-'}</td>
                        <td>{show.screenName || '-'}</td>
                        <td>{formatDate(show.showDate)}</td>
                        <td>{formatTime(show.showTime)}</td>
                        <td>{formatDuration(show.duration)}</td>
                        <td>
                          {show.rating && (
                            <span className={`rating rating-${show.rating.toLowerCase().replace(/[^a-z]/g, '')}`}>
                              {show.rating}
                            </span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="link-button"
                            onClick={() => openEdit(show.id)}
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {editingId && editData && (
          <div className="modal-backdrop">
            <div className="modal">
              <h2>Edit Master Show</h2>
              {editError && <div className="error-message">{editError}</div>}
              <div className="modal-body">
                <div className="form-row">
                  <div className="form-group">
                    <label>Title</label>
                    <input
                      type="text"
                      value={editData.movieName}
                      onChange={e => setEditData({ ...editData, movieName: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Genre</label>
                    <input
                      type="text"
                      value={editData.genre ?? ''}
                      onChange={e => setEditData({ ...editData, genre: e.target.value || null })}
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Rating</label>
                    <input
                      type="text"
                      value={editData.rating ?? ''}
                      onChange={e => setEditData({ ...editData, rating: e.target.value || null })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Duration (minutes)</label>
                    <input
                      type="number"
                      value={editData.duration ?? ''}
                      onChange={e => setEditData({ ...editData, duration: e.target.value || null })}
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Cinema</label>
                    <input
                      type="text"
                      value={editData.cinemaName ?? ''}
                      onChange={e => setEditData({ ...editData, cinemaName: e.target.value || null })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Screen</label>
                    <input
                      type="text"
                      value={editData.screenName ?? ''}
                      onChange={e => setEditData({ ...editData, screenName: e.target.value || null })}
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Show Date</label>
                    <input
                      type="date"
                      value={editData.showDate ?? ''}
                      onChange={e => setEditData({ ...editData, showDate: e.target.value || null })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Show Time</label>
                    <input
                      type="text"
                      value={editData.showTime ?? ''}
                      onChange={e => setEditData({ ...editData, showTime: e.target.value || null })}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label>rawData (JSON)</label>
                  <textarea
                    value={editRawJson}
                    onChange={e => setEditRawJson(e.target.value)}
                    rows={10}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="secondary-button" onClick={closeEdit} disabled={savingEdit}>
                  Cancel
                </button>
                <button type="button" className="primary-button" onClick={saveEdit} disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pagination */}
        {pagination && pagination.totalPages > 1 && (
          <div className="pagination">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="page-btn"
            >
              ← Prev
            </button>
            
            <span className="page-info">
              Page {currentPage} of {pagination.totalPages}
            </span>
            
            <button
              onClick={() => setCurrentPage(p => Math.min(pagination.totalPages, p + 1))}
              disabled={currentPage === pagination.totalPages}
              className="page-btn"
            >
              Next →
            </button>
          </div>
        )}
      </main>
    </div>
  )
}