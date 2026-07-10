'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Announcement } from '../api/canvas/announcements/route'

type Props = {
  courseId: number
  courseName: string
  courseCode: string
  canvasUrl: string
  token: string
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60_000)
  const hrs = Math.floor(diff / 3_600_000)
  const days = Math.floor(diff / 86_400_000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hrs < 24) return `${hrs}h ago`
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function fullDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
    year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

function formatSize(bytes: number): string {
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`
  if (bytes >= 1_024) return `${Math.round(bytes / 1_024)} KB`
  return `${bytes} B`
}

function SkeletonList() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      {[140, 200, 160, 110].map((w, i) => (
        <div key={i} className="animate-pulse" style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-primary)', display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ width: w, height: 13, borderRadius: 4, backgroundColor: 'var(--bg-tertiary)' }} />
          <div style={{ width: '85%', height: 10, borderRadius: 4, backgroundColor: 'var(--bg-tertiary)' }} />
          <div style={{ width: 50, height: 9, borderRadius: 4, backgroundColor: 'var(--bg-tertiary)' }} />
        </div>
      ))}
    </div>
  )
}

export default function AnnouncementsTab({ courseId, courseName, courseCode, canvasUrl, token }: Props) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<Announcement[]>([])
  const [selected, setSelected] = useState<Announcement | null>(null)
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list')
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const fetchedRef = useRef(false)
  const bodyRef = useRef<HTMLDivElement>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/canvas/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          canvasUrl, token,
          courses: [{ id: courseId, name: courseName, course_code: courseCode }],
        }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as { announcements: Announcement[]; error?: string }
      if (data.error) throw new Error(data.error)
      setItems(data.announcements)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load announcements')
    } finally {
      setLoading(false)
    }
  }, [courseId, courseName, courseCode, canvasUrl, token])

  useEffect(() => {
    if (!fetchedRef.current) {
      fetchedRef.current = true
      fetchData()
    }
  }, [fetchData])

  // Open external links in new tab
  useEffect(() => {
    const el = bodyRef.current
    if (!el || !selected) return
    el.querySelectorAll('a[href]').forEach((a) => {
      const href = (a as HTMLAnchorElement).href
      if (href.startsWith('http')) {
        a.setAttribute('target', '_blank')
        a.setAttribute('rel', 'noopener noreferrer')
      }
    })
  }, [selected?.id])

  function markRead(item: Announcement) {
    if (item.read_state === 'read') return
    setItems((prev) => prev.map((a) => a.id === item.id ? { ...a, read_state: 'read' } : a))
    fetch('/api/canvas/announcements/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ canvasUrl, token, announcementId: item.id, courseId }),
    }).catch(() => {})
  }

  function handleSelect(item: Announcement) {
    setSelected(item)
    markRead(item)
    setMobileView('detail')
  }

  async function handleDownload(att: { id: number; url: string; display_name: string }) {
    if (downloadingId !== null) return
    setDownloadingId(att.id)
    try {
      const res = await fetch('/api/canvas/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileUrl: att.url, token, fileName: att.display_name }),
      })
      if (!res.ok) throw new Error()
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = att.display_name
      document.body.appendChild(a); a.click()
      document.body.removeChild(a); URL.revokeObjectURL(url)
    } catch { /* non-critical */ } finally {
      setDownloadingId(null)
    }
  }

  const ACCENT = '#7c3aed'

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>

      {/* ── List ─────────────────────────────────────────────────────────── */}
      <div
        style={{
          width: mobileView === 'detail' ? 0 : '40%',
          minWidth: mobileView === 'detail' ? 0 : 240,
          flexShrink: 0,
          borderRight: mobileView !== 'detail' ? '1px solid var(--border-primary)' : 'none',
          overflowY: 'auto',
          overflowX: 'hidden',
          transition: 'width 0.2s ease',
          display: 'flex',
          flexDirection: 'column',
        }}
        className="md-list-panel"
      >
        {loading && <SkeletonList />}

        {!loading && error && (
          <div style={{ padding: 24, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <p style={{ fontSize: 13, color: 'var(--color-error)', margin: 0 }}>{error}</p>
            <button onClick={fetchData} style={{ fontSize: 13, color: 'var(--accent-primary)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}>
              Retry
            </button>
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}>No announcements for this course yet</p>
          </div>
        )}

        {!loading && !error && items.map((item) => {
          const isUnread = item.read_state === 'unread'
          const isSelected = selected?.id === item.id
          const preview = stripHtml(item.message).slice(0, 70)
          return (
            <button
              key={item.id}
              onClick={() => handleSelect(item)}
              style={{
                width: '100%', textAlign: 'left',
                padding: '12px 14px 12px 12px',
                borderBottom: '1px solid var(--border-primary)',
                borderLeft: isSelected ? `3px solid var(--accent-primary)` : isUnread ? `3px solid ${ACCENT}` : '3px solid transparent',
                backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4,
              }}
              onMouseEnter={(e) => { if (!isSelected) (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)' }}
              onMouseLeave={(e) => { if (!isSelected) (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <p style={{ fontSize: 13, fontWeight: isUnread ? 600 : 400, color: 'var(--text-primary)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                  {item.title}
                </p>
                {isUnread && <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: 'var(--accent-primary)', flexShrink: 0 }} />}
              </div>
              {preview && (
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {preview}
                </p>
              )}
              <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>
                {item.author.display_name} · {item.posted_at ? timeAgo(item.posted_at) : ''}
              </p>
            </button>
          )
        })}
      </div>

      {/* ── Detail ───────────────────────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
        {selected ? (
          <>
            {/* Detail header */}
            <div style={{ flexShrink: 0, padding: '16px 24px', borderBottom: '1px solid var(--border-primary)', backgroundColor: 'var(--bg-secondary)' }}>
              {mobileView === 'detail' && (
                <button
                  onClick={() => setMobileView('list')}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--accent-primary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0, marginBottom: 12, fontWeight: 500 }}
                >
                  <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                  Back
                </button>
              )}
              <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 10px', lineHeight: 1.3 }}>
                {selected.title}
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {selected.author.avatar_image_url && (
                  <img src={selected.author.avatar_image_url} alt={selected.author.display_name} style={{ width: 26, height: 26, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                )}
                <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{selected.author.display_name}</span>
                  {selected.posted_at && <> · {fullDate(selected.posted_at)}</>}
                </p>
              </div>
            </div>

            {/* Detail body */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
              <div ref={bodyRef} className="prose-canvas" dangerouslySetInnerHTML={{ __html: selected.message }} style={{ maxWidth: 720 }} />

              {selected.attachments.length > 0 && (
                <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--border-primary)' }}>
                  <p style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                    Attachments
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {selected.attachments.map((att) => (
                      <div key={att.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-md)' }}>
                        <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="var(--text-muted)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                        </svg>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-primary)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{att.display_name}</p>
                          <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '1px 0 0' }}>{formatSize(att.size)}</p>
                        </div>
                        <button
                          onClick={() => handleDownload(att)}
                          disabled={downloadingId === att.id}
                          style={{ padding: '4px 8px', borderRadius: 5, border: '1px solid var(--border-primary)', backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)', fontSize: 11, cursor: downloadingId === att.id ? 'wait' : 'pointer', opacity: downloadingId === att.id ? 0.5 : 1, flexShrink: 0 }}
                        >
                          {downloadingId === att.id ? '…' : 'Download'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center', gap: 10 }}>
            <svg width="40" height="40" fill="none" viewBox="0 0 24 24" stroke="var(--text-muted)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 11l19-9-9 19-2-8-8-2z" />
            </svg>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>Select an announcement to read it</p>
          </div>
        )}
      </div>
    </div>
  )
}
