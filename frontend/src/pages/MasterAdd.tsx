import type { FormEvent } from 'react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

const BACKEND_API = import.meta.env.VITE_BACKEND_API || 'http://localhost:8000';

export default function MasterAdd() {
  const [title, setTitle] = useState('')
  const [genre, setGenre] = useState('')
  const [rating, setRating] = useState('')
  const [duration, setDuration] = useState('')
  const [cinemaName, setCinemaName] = useState('')
  const [screenName, setScreenName] = useState('')
  const [showDate, setShowDate] = useState('')
  const [showTime, setShowTime] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!title.trim()) {
      setError('Title is required');
      return
    }

    if (!imageFile) {
      setError('Image is required');
      return;
    }

    const formData = new FormData();
    formData.append('title', title.trim());
    if (genre.trim()) formData.append('genre', genre.trim())
    if (rating.trim()) formData.append('rating', rating.trim())
    if (duration.trim()) formData.append('duration', duration.trim())
    if (cinemaName.trim()) formData.append('cinemaName', cinemaName.trim())
    if (screenName.trim()) formData.append('screenName', screenName.trim())
    if (showDate) formData.append('showDate', showDate)
    if (showTime) formData.append('showTime', showTime)
    formData.append('image', imageFile)

    setSubmitting(true)
    try {
      const response = await fetch(`${BACKEND_API}/api/master`, {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || `Request failed: ${response.status}`)
      }

      await response.json()

      setSuccessMessage('Master entry created successfully')
      // Make Them Empty again
      setTitle('')
      setGenre('')
      setRating('')
      setDuration('')
      setCinemaName('')
      setScreenName('')
      setShowDate('')
      setShowTime('')
      setImageFile(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create master entry')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page master-add-page">
      <header className="page-header">
        <h1>Add Master Movie</h1>
        <div className="nav-links">
          <Link to="/" className="nav-link">← Sync</Link>
          <Link to="/shows" className="nav-link">Browse Shows →</Link>
        </div>
      </header>

      <main className="page-content">
        <form className="form-card" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="title">Title *</label>
              <input
                id="title"
                type="text"
                value={title}
                placeholder="Movie title"
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="genre">Genre</label>
              <input
                id="genre"
                type="text"
                value={genre}
                placeholder="e.g. Action, Drama"
                onChange={(e) => setGenre(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="rating">Rating</label>
              <input
                id="rating"
                type="text"
                value={rating}
                placeholder="e.g. UA"
                onChange={(e) => setRating(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="duration">Duration (minutes)</label>
              <input
                id="duration"
                type="number"
                min={0}
                value={duration}
                placeholder="e.g. 120"
                onChange={(e) => setDuration(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="cinemaName">Cinema</label>
              <input
                id="cinemaName"
                type="text"
                value={cinemaName}
                placeholder="Cinema name"
                onChange={(e) => setCinemaName(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="screenName">Screen</label>
              <input
                id="screenName"
                type="text"
                value={screenName}
                placeholder="e.g. Screen 3"
                onChange={(e) => setScreenName(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="showDate">Show Date</label>
              <input
                id="showDate"
                type="date"
                value={showDate}
                onChange={(e) => setShowDate(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="showTime">Show Time</label>
              <input
                id="showTime"
                type="time"
                value={showTime}
                onChange={(e) => setShowTime(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="image">Poster Image *</label>
            <input
              id="image"
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0]
                setImageFile(file || null)
              }}
            />
          </div>

          {error && <p className="error-message">Error: {error}</p>}
          {successMessage && <p className="success-message">{successMessage}</p>}

          <button
            type="submit"
            className="primary-button"
            disabled={submitting}
          >
            {submitting ? 'Saving...' : 'Save Master Entry'}
          </button>
        </form>
      </main>
    </div>
  )
}

