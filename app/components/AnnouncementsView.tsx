'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Announcement, AnnouncementAttachment } from '../api/canvas/announcements/route'

// ── Types ─────────────────────────────────────────────────────────────────────

type Course = { id: number; name: string; course_code: string }

export type AnnouncementsCache = {
  items: Announcement[]
  fetchedAt: number
}

type Props = {
  courses: Course[]
  canvasUrl: string
  token: string
  cache: AnnouncementsCache | null
  onCacheUpdate: (cache: AnnouncementsCache) => void
}

// ── Constants ─────────────────────────────────────────────────────────────────

const COURSE_COLORS = [
  '#7c3aed', '#2563eb', '#059669', '#d97706',
  '#dc2626', '#0891b2', '#db2777', '#ea580c',
]

// ── Helpers ───────────────────────────────────────────────────────────────────

function courseColor(courses: Course[], courseId: number): string {
  const idx = courses.findIndex((c) => c.id === courseId)
  return idx >= 0 ? COURSE_COLORS[idx % COURSE_COLORS.length] : '#6b7280'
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
  if (days < 30) return `${Math.floor(days / 7)}w ago`
  if (days < 365) return `${Math.floor(days / 30)}mo ago`
  return `${Math.floor(days / 365)}y ago`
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

// ── Skeleton ──────────────────────────────────────────────────────────────────

function SkeletonList() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {[120, 180, 90, 150, 110, 140].map((w, i) => (
        <div
          key={i}
          className="animate-pulse"
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid var(--border-primary)',
            display: 'flex', flexDirection: 'column', gap: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--bg-tertiary)', flexShrink: 0 }} />
            <div style={{ width: 60, height: 9, borderRadius: 4, backgroundColor: 'var(--bg-tertiary)' }} />
          </div>
          <div style={{ width: w, height: 13, borderRadius: 4, backgroundColor: 'var(--bg-tertiary)', marginLeft: 16 }} />
          <div style={{ width: '90%', height: 10, borderRadius: 4, backgroundColor: 'var(--bg-tertiary)', marginLeft: 16 }} />
        </div>
      ))}
    </div>
  )
}

// ── Announcement list item ────────────────────────────────────────────────────

function AnnouncementRow({
  item,
  courses,
  selected,
  onClick,
}: {
  item: Announcement
  courses: Course[]
  selected: boolean
  onClick: () => void
}) {
  const isUnread = item.read_state === 'unread'
  const color = courseColor(courses, item.courseId)
  const preview = stripHtml(item.message).slice(0, 80)

  return (
    <button
      onClick={onClick}
      style={{
        width: '100%',
        textAlign: 'left',
        padding: '12px 14px 12px 12px',
        borderBottom: '1px solid var(--border-primary)',
        borderLeft: selected
          ? `3px solid var(--accent-primary)`
          : isUnread
          ? `3px solid ${color}`
          : '3px solid transparent',
        backgroundColor: selected
          ? 'var(--accent-soft)'
          : 'transparent',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        transition: 'background-color 0.1s ease',
      }}
      onMouseEnter={(e) => {
        if (!selected) (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)'
      }}
      onMouseLeave={(e) => {
        if (!selected) (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'
      }}
    >
      {/* Course label + dot */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
        <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {item.courseCode}
        </span>
        {isUnread && (
          <span style={{
            width: 6, height: 6, borderRadius: '50%',
            backgroundColor: 'var(--accent-primary)',
            marginLeft: 'auto', flexShrink: 0,
          }} />
        )}
      </div>

      {/* Title */}
      <p style={{
        fontSize: 13,
        fontWeight: isUnread ? 600 : 400,
        color: 'var(--text-primary)',
        margin: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}>
        {item.title}
      </p>

      {/* Preview */}
      {preview && (
        <p style={{
          fontSize: 12,
          color: 'var(--text-secondary)',
          margin: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {preview}
        </p>
      )}

      {/* Date */}
      <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>
        {item.posted_at ? timeAgo(item.posted_at) : ''}
      </p>
    </button>
  )
}

// ── Announcement detail ───────────────────────────────────────────────────────

function AnnouncementDetail({
  item,
  courses,
  canvasUrl,
  token,
  onBack,
}: {
  item: Announcement
  courses: Course[]
  canvasUrl: string
  token: string
  onBack?: () => void
}) {
  const color = courseColor(courses, item.courseId)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)

  // Open all external links in new tab
  useEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const links = el.querySelectorAll('a[href]')
    links.forEach((a) => {
      const href = (a as HTMLAnchorElement).href
      if (href.startsWith('http')) {
        a.setAttribute('target', '_blank')
        a.setAttribute('rel', 'noopener noreferrer')
      }
    })
  }, [item.id])

  async function handleDownload(att: AnnouncementAttachment) {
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
      a.href = url
      a.download = att.display_name
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      // non-critical
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Header */}
      <div style={{
        padding: '16px 24px',
        borderBottom: '1px solid var(--border-primary)',
        backgroundColor: 'var(--bg-secondary)',
        flexShrink: 0,
      }}>
        {/* Back button (mobile) */}
        {onBack && (
          <button
            onClick={onBack}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              fontSize: 12, color: 'var(--accent-primary)',
              background: 'none', border: 'none', cursor: 'pointer',
              padding: 0, marginBottom: 12, fontWeight: 500,
            }}
          >
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            Back
          </button>
        )}

        {/* Course pill */}
        <div style={{ marginBottom: 10 }}>
          <span style={{
            display: 'inline-block',
            fontSize: 11, fontWeight: 600,
            padding: '3px 9px', borderRadius: 99,
            backgroundColor: color + '22',
            color: color,
            border: `1px solid ${color}44`,
          }}>
            {item.courseCode} — {item.courseName}
          </span>
        </div>

        {/* Title */}
        <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 10px', lineHeight: 1.3 }}>
          {item.title}
        </h2>

        {/* Author + date */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {item.author.avatar_image_url && (
            <img
              src={item.author.avatar_image_url}
              alt={item.author.display_name}
              style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
            />
          )}
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
            <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{item.author.display_name}</span>
            {item.posted_at && (
              <> · {fullDate(item.posted_at)}</>
            )}
          </p>
        </div>
      </div>

      {/* Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
        <div
          ref={bodyRef}
          className="prose-canvas"
          dangerouslySetInnerHTML={{ __html: item.message }}
          style={{ maxWidth: 720 }}
        />

        {/* Attachments */}
        {item.attachments.length > 0 && (
          <div style={{ marginTop: 28, paddingTop: 20, borderTop: '1px solid var(--border-primary)' }}>
            <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
              Attachments ({item.attachments.length})
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {item.attachments.map((att) => (
                <div
                  key={att.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '10px 14px',
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border-primary)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  {/* File icon */}
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="var(--text-muted)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {att.display_name}
                    </p>
                    <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                      {formatSize(att.size)}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDownload(att)}
                    disabled={downloadingId === att.id}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 5,
                      padding: '5px 10px', borderRadius: 6,
                      border: '1px solid var(--border-primary)',
                      backgroundColor: 'var(--bg-secondary)',
                      color: 'var(--text-secondary)', fontSize: 12,
                      cursor: downloadingId === att.id ? 'wait' : 'pointer',
                      opacity: downloadingId === att.id ? 0.5 : 1,
                      flexShrink: 0,
                    }}
                  >
                    <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    {downloadingId === att.id ? 'Downloading…' : 'Download'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Empty states ──────────────────────────────────────────────────────────────

function EmptyDetail() {
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32, textAlign: 'center' }}>
      <svg width="48" height="48" fill="none" viewBox="0 0 24 24" stroke="var(--text-muted)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 11l19-9-9 19-2-8-8-2z" />
      </svg>
      <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: 0 }}>Select an announcement to read it</p>
    </div>
  )
}

// ── Main AnnouncementsView ────────────────────────────────────────────────────

export default function AnnouncementsView({ courses, canvasUrl, token, cache, onCacheUpdate }: Props) {
  const [loading, setLoading] = useState(!cache)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<Announcement[]>(cache?.items ?? [])
  const [selected, setSelected] = useState<Announcement | null>(null)
  const [filter, setFilter] = useState<number | 'all'>('all')
  const [search, setSearch] = useState('')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list')

  const fetchedRef = useRef(!!cache)

  const fetchAnnouncements = useCallback(async (bust = false) => {
    if (!bust && fetchedRef.current) return
    fetchedRef.current = true
    if (bust) setRefreshing(true)
    else setLoading(true)
    setError(null)

    try {
      const res = await fetch('/api/canvas/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canvasUrl, token, courses }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as { announcements: Announcement[]; error?: string }
      if (data.error) throw new Error(data.error)
      const newItems = data.announcements
      setItems(newItems)
      onCacheUpdate({ items: newItems, fetchedAt: Date.now() })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load announcements')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [canvasUrl, token, courses, onCacheUpdate])

  useEffect(() => {
    fetchAnnouncements()
  }, [fetchAnnouncements])

  // Mark as read — optimistic local update + background API call
  const markRead = useCallback((item: Announcement) => {
    if (item.read_state === 'read') return
    setItems((prev) =>
      prev.map((a) => a.id === item.id && a.courseId === item.courseId ? { ...a, read_state: 'read' } : a)
    )
    onCacheUpdate({
      items: items.map((a) => a.id === item.id && a.courseId === item.courseId ? { ...a, read_state: 'read' } : a),
      fetchedAt: cache?.fetchedAt ?? Date.now(),
    })
    fetch('/api/canvas/announcements/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ canvasUrl, token, announcementId: item.id, courseId: item.courseId }),
    }).catch(() => { /* non-critical */ })
  }, [items, canvasUrl, token, cache, onCacheUpdate])

  function handleSelect(item: Announcement) {
    setSelected(item)
    markRead(item)
    setMobileView('detail')
  }

  // ── Filtering ─────────────────────────────────────────────────────────────

  const q = search.toLowerCase()
  const filtered = items.filter((a) => {
    if (filter !== 'all' && a.courseId !== filter) return false
    if (unreadOnly && a.read_state !== 'unread') return false
    if (q && !a.title.toLowerCase().includes(q) && !stripHtml(a.message).toLowerCase().includes(q)) return false
    return true
  })

  const unreadCount = items.filter((a) => a.read_state === 'unread').length

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <div
        style={{
          flexShrink: 0,
          borderBottom: '1px solid var(--border-primary)',
          backgroundColor: 'var(--bg-secondary)',
        }}
      >
        {/* Row 1: title + controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Announcements
            </h2>
            {unreadCount > 0 && (
              <span style={{
                fontSize: 11, fontWeight: 700, padding: '1px 7px',
                borderRadius: 99, backgroundColor: '#ef4444',
                color: '#fff',
              }}>
                {unreadCount}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {/* Search */}
            <div style={{ position: 'relative' }}>
              <svg style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }}
                width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search…"
                style={{
                  height: 30, paddingLeft: 26, paddingRight: 10,
                  fontSize: 12, width: 140,
                  backgroundColor: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-primary)',
                  borderRadius: 7, outline: 'none',
                }}
              />
            </div>

            {/* Unread only */}
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 12, color: 'var(--text-secondary)', userSelect: 'none' }}>
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => setUnreadOnly(e.target.checked)}
                style={{ accentColor: 'var(--accent-primary)', cursor: 'pointer' }}
              />
              Unread only
            </label>

            {/* Refresh */}
            <button
              onClick={() => fetchAnnouncements(true)}
              disabled={refreshing || loading}
              title="Refresh"
              style={{
                width: 28, height: 28,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                borderRadius: 7, border: '1px solid var(--border-primary)',
                backgroundColor: 'var(--bg-input)',
                color: 'var(--text-muted)', cursor: 'pointer',
                opacity: refreshing || loading ? 0.4 : 1,
              }}
            >
              <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                style={{ animation: refreshing ? 'spin 1s linear infinite' : 'none' }}>
                <path d="M23 4v6h-6" /><path d="M1 20v-6h6" />
                <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
              </svg>
            </button>
          </div>
        </div>

        {/* Row 2: course filter pills */}
        <div style={{ display: 'flex', gap: 6, padding: '0 16px 10px', overflowX: 'auto', scrollbarWidth: 'none' }}>
          {[{ id: 'all' as const, label: 'All Courses' }, ...courses.map((c) => ({ id: c.id as number | 'all', label: c.course_code }))].map((opt) => {
            const active = filter === opt.id
            const color = opt.id !== 'all' ? courseColor(courses, opt.id as number) : 'var(--accent-primary)'
            return (
              <button
                key={String(opt.id)}
                onClick={() => setFilter(opt.id)}
                style={{
                  padding: '4px 12px', borderRadius: 99, fontSize: 12, fontWeight: active ? 600 : 400,
                  border: `1.5px solid ${active ? color : 'var(--border-primary)'}`,
                  backgroundColor: active ? (opt.id !== 'all' ? color + '22' : 'var(--accent-soft)') : 'transparent',
                  color: active ? (opt.id !== 'all' ? color : 'var(--accent-primary)') : 'var(--text-secondary)',
                  cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0,
                  transition: 'all 0.12s ease',
                }}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Body ─────────────────────────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* ── List panel ─────────────────────────────────────────────────── */}
        <div
          className={mobileView === 'detail' ? 'hidden md:flex' : 'flex'}
          style={{
            width: '40%',
            minWidth: 240,
            flexDirection: 'column',
            borderRight: '1px solid var(--border-primary)',
            overflowY: 'auto',
          }}
        >
          {loading && <SkeletonList />}

          {!loading && error && (
            <div style={{ padding: 24, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <p style={{ fontSize: 13, color: 'var(--color-error)' }}>{error}</p>
              <button onClick={() => fetchAnnouncements(true)} style={{ fontSize: 13, color: 'var(--accent-primary)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}>
                Retry
              </button>
            </div>
          )}

          {!loading && !error && filtered.length === 0 && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center', gap: 8 }}>
              {unreadOnly && items.length > 0 ? (
                <>
                  <svg width="32" height="32" fill="none" viewBox="0 0 24 24" stroke="var(--color-success)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <p style={{ fontSize: 14, color: 'var(--color-success)', fontWeight: 600, margin: 0 }}>You&apos;re all caught up ✓</p>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>No unread announcements</p>
                </>
              ) : items.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>No announcements in your courses yet</p>
              ) : (
                <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>No announcements match your search</p>
              )}
            </div>
          )}

          {!loading && !error && filtered.map((item) => (
            <AnnouncementRow
              key={`${item.courseId}-${item.id}`}
              item={item}
              courses={courses}
              selected={selected?.id === item.id && selected?.courseId === item.courseId}
              onClick={() => handleSelect(item)}
            />
          ))}
        </div>

        {/* ── Detail panel ───────────────────────────────────────────────── */}
        <div
          className={mobileView === 'list' ? 'hidden md:flex' : 'flex'}
          style={{ flex: 1, flexDirection: 'column', overflow: 'hidden' }}
        >
          {selected ? (
            <AnnouncementDetail
              item={selected}
              courses={courses}
              canvasUrl={canvasUrl}
              token={token}
              onBack={mobileView === 'detail' ? () => setMobileView('list') : undefined}
            />
          ) : (
            <EmptyDetail />
          )}
        </div>
      </div>
    </div>
  )
}
