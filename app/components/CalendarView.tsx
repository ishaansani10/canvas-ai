'use client'

import { useEffect, useState } from 'react'

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CalendarEvent {
  id: string
  title: string
  courseId: number | null
  courseName: string
  courseColor: string
  type: 'assignment' | 'event'
  dueDate: string | null
  submissionStatus: 'submitted' | 'graded' | 'late' | 'unsubmitted' | null
  pointsPossible: number | null
  url: string | null
}

type CalView = 'month' | 'week' | 'agenda'

type Props = {
  canvasUrl: string
  token: string
  courses: { id: number; name: string; course_code: string }[]
  onViewInChat: (courseId: number, title: string) => void
}

// ── Date helpers ──────────────────────────────────────────────────────────────

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function startOfWeek(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay())
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

function formatMonthYear(d: Date): string {
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`
}

function formatWeekRange(d: Date): string {
  const start = startOfWeek(d)
  const end = addDays(start, 6)
  if (start.getMonth() === end.getMonth()) {
    return `${MONTH_NAMES[start.getMonth()]} ${start.getDate()}–${end.getDate()}, ${start.getFullYear()}`
  }
  return `${MONTH_NAMES[start.getMonth()]} ${start.getDate()} – ${MONTH_NAMES[end.getMonth()]} ${end.getDate()}, ${start.getFullYear()}`
}

function formatFullDate(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

function formatTime(isoStr: string): string {
  return new Date(isoStr).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

function formatDateTime(isoStr: string): string {
  const d = new Date(isoStr)
  return (
    d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) +
    ' at ' +
    d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  )
}

function eventsForDay(events: CalendarEvent[], day: Date): CalendarEvent[] {
  return events.filter((e) => e.dueDate && isSameDay(new Date(e.dueDate), day))
}

function getMonthGrid(year: number, month: number): (Date | null)[] {
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (Date | null)[] = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d))
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

// ── Status badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: CalendarEvent['submissionStatus'] }) {
  if (!status) return null
  const isGood = status === 'graded' || status === 'submitted'
  const isWarn = status === 'late'
  const label = { graded: 'Graded', submitted: 'Submitted', late: 'Late', unsubmitted: 'Not submitted' }[status]
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 500,
        padding: '2px 7px',
        borderRadius: 99,
        whiteSpace: 'nowrap',
        backgroundColor: isGood ? 'var(--color-success-bg)' : isWarn ? 'var(--color-warning-bg)' : 'var(--color-error-bg)',
        color: isGood ? 'var(--color-success)' : isWarn ? 'var(--color-warning)' : 'var(--color-error)',
        border: `1px solid ${isGood ? 'var(--color-success-border)' : isWarn ? 'var(--color-warning-border)' : 'var(--color-error-border)'}`,
      }}
    >
      {label}
    </span>
  )
}

// ── Event detail popover ──────────────────────────────────────────────────────

function EventDetailPopover({
  event,
  onClose,
  onViewInChat,
}: {
  event: CalendarEvent
  onClose: () => void
  onViewInChat: (courseId: number, title: string) => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(2px)' }}
      onClick={onClose}
    >
      <div
        className="bg-surface-card border border-surface-primary rounded-2xl w-full max-w-sm"
        style={{ padding: 24, boxShadow: 'var(--shadow-md)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <p className="font-semibold text-content-primary" style={{ fontSize: 15, lineHeight: 1.4 }}>
              {event.title}
            </p>
            <div className="flex items-center gap-1.5 mt-1.5">
              <span className="rounded-full shrink-0" style={{ width: 8, height: 8, backgroundColor: event.courseColor }} />
              <span className="text-content-muted truncate" style={{ fontSize: 12 }}>{event.courseName}</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="shrink-0 text-content-muted hover:text-content-secondary transition-colors"
            style={{ fontSize: 18, lineHeight: 1, marginTop: 2 }}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Details */}
        <div className="flex flex-col gap-2.5" style={{ fontSize: 13 }}>
          {event.dueDate && (
            <div className="flex items-center gap-2.5">
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span className="text-content-secondary">{formatDateTime(event.dueDate)}</span>
            </div>
          )}
          {event.pointsPossible !== null && (
            <div className="flex items-center gap-2.5">
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                <circle cx="12" cy="8" r="6" /><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11" />
              </svg>
              <span className="text-content-secondary">{event.pointsPossible} pts</span>
            </div>
          )}
          {event.submissionStatus && (
            <div className="flex items-center gap-2.5">
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <StatusBadge status={event.submissionStatus} />
            </div>
          )}
        </div>

        {event.courseId !== null && (
          <button
            onClick={() => { onViewInChat(event.courseId!, event.title); onClose() }}
            className="mt-5 w-full text-white font-medium rounded-lg transition-colors"
            style={{ fontSize: 13, padding: '10px 0', backgroundColor: 'var(--accent-primary)' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--accent-hover)' }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--accent-primary)' }}
          >
            View in Chat →
          </button>
        )}
      </div>
    </div>
  )
}

// ── Day events popover (month view) ───────────────────────────────────────────

function DayEventsPopover({
  date,
  events,
  onClose,
  onEventClick,
}: {
  date: Date
  events: CalendarEvent[]
  onClose: () => void
  onEventClick: (e: CalendarEvent) => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(2px)' }}
      onClick={onClose}
    >
      <div
        className="bg-surface-card border border-surface-primary rounded-2xl w-full max-w-sm"
        style={{ padding: 20, maxHeight: '70vh', display: 'flex', flexDirection: 'column', boxShadow: 'var(--shadow-md)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3 shrink-0">
          <p className="font-semibold text-content-primary" style={{ fontSize: 14 }}>{formatFullDate(date)}</p>
          <button onClick={onClose} className="text-content-muted hover:text-content-secondary transition-colors" style={{ fontSize: 18 }}>✕</button>
        </div>
        <div className="overflow-y-auto flex flex-col gap-1.5">
          {events.map((ev) => (
            <button
              key={ev.id}
              onClick={() => { onClose(); onEventClick(ev) }}
              className="w-full text-left rounded-xl p-3 transition-colors"
              style={{ borderLeft: `3px solid ${ev.courseColor}`, backgroundColor: 'var(--bg-tertiary)' }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-secondary)' }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)' }}
            >
              <p className="text-content-primary font-medium truncate" style={{ fontSize: 13 }}>{ev.title}</p>
              <div className="flex items-center justify-between mt-1 gap-2">
                <p className="text-content-muted truncate" style={{ fontSize: 11 }}>{ev.courseName}</p>
                {ev.dueDate && <p className="text-content-muted shrink-0" style={{ fontSize: 11 }}>{formatTime(ev.dueDate)}</p>}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Agenda View ───────────────────────────────────────────────────────────────

function AgendaView({
  events,
  showPast,
  onEventClick,
}: {
  events: CalendarEvent[]
  showPast: boolean
  onEventClick: (e: CalendarEvent) => void
}) {
  const today = startOfDay(new Date())

  const filtered = showPast
    ? events.filter((e) => e.dueDate)
    : events.filter((e) => {
        if (!e.dueDate) return false
        return startOfDay(new Date(e.dueDate)) >= today
      })

  if (filtered.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-content-muted" style={{ fontSize: 13 }}>
          {showPast ? 'No events found.' : 'No upcoming events.'}
        </p>
      </div>
    )
  }

  // Group by calendar day
  const groups = new Map<string, CalendarEvent[]>()
  for (const ev of filtered) {
    const key = startOfDay(new Date(ev.dueDate!)).toISOString()
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(ev)
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto" style={{ maxWidth: 720, padding: '16px 16px 40px' }}>
        {[...groups.entries()].map(([key, dayEvents]) => {
          const date = new Date(key)
          const isPast = date < today
          const isToday = isSameDay(date, new Date())
          return (
            <div key={key} className="mb-5">
              {/* Date header */}
              <div
                className="flex items-center gap-3 py-1.5 mb-1 sticky top-0"
                style={{ backgroundColor: 'var(--bg-primary)', zIndex: 1 }}
              >
                <span
                  className="font-semibold"
                  style={{
                    fontSize: 13,
                    color: isToday
                      ? 'var(--accent-primary)'
                      : isPast
                      ? 'var(--color-error)'
                      : 'var(--text-primary)',
                  }}
                >
                  {isToday ? 'Today' : formatFullDate(date)}
                </span>
                <div className="flex-1 h-px" style={{ backgroundColor: 'var(--border-primary)' }} />
              </div>

              {/* Event rows */}
              <div className="flex flex-col gap-0.5">
                {dayEvents.map((ev) => {
                  const isSubmitted = ev.submissionStatus === 'submitted' || ev.submissionStatus === 'graded'
                  return (
                    <button
                      key={ev.id}
                      onClick={() => onEventClick(ev)}
                      className="w-full text-left flex items-center gap-3 rounded-xl px-3 py-2 transition-colors"
                      style={{ opacity: isSubmitted ? 0.55 : 1 }}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)' }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = '' }}
                    >
                      <span className="shrink-0 rounded-full" style={{ width: 9, height: 9, backgroundColor: ev.courseColor }} />
                      <div className="flex-1 min-w-0">
                        <p className="text-content-muted truncate" style={{ fontSize: 12 }}>{ev.courseName}</p>
                        <p className="text-content-primary font-medium truncate" style={{ fontSize: 14 }}>
                          {isSubmitted && <span style={{ color: 'var(--color-success)' }}>✓ </span>}
                          {ev.title}
                        </p>
                      </div>
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        {ev.dueDate && (
                          <span className="text-content-muted" style={{ fontSize: 12 }}>{formatTime(ev.dueDate)}</span>
                        )}
                        <StatusBadge status={ev.submissionStatus} />
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Month View ────────────────────────────────────────────────────────────────

function MonthView({
  currentDate,
  events,
  onEventClick,
  onDayClick,
}: {
  currentDate: Date
  events: CalendarEvent[]
  onEventClick: (e: CalendarEvent) => void
  onDayClick: (date: Date, events: CalendarEvent[]) => void
}) {
  const today = new Date()
  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const grid = getMonthGrid(year, month)
  const weeks: (Date | null)[][] = []
  for (let i = 0; i < grid.length; i += 7) weeks.push(grid.slice(i, i + 7))

  return (
    <div className="flex-1 overflow-y-auto">
      <div style={{ padding: '0 8px 24px', minWidth: 320 }}>
        {/* Day name header */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 2 }}>
          {DAY_NAMES.map((name) => (
            <div key={name} className="text-center font-medium text-content-muted" style={{ fontSize: 11, padding: '6px 0' }}>
              {name}
            </div>
          ))}
        </div>

        {/* Weeks grid */}
        <div className="flex flex-col gap-1">
          {weeks.map((week, wi) => (
            <div key={wi} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
              {week.map((day, di) => {
                if (!day) {
                  return (
                    <div
                      key={di}
                      style={{ minHeight: 88, borderRadius: 8, backgroundColor: 'var(--bg-secondary)', opacity: 0.4 }}
                    />
                  )
                }
                const isPast = startOfDay(day) < startOfDay(today)
                const isToday = isSameDay(day, today)
                const dayEvs = eventsForDay(events, day)
                const visible = dayEvs.slice(0, 3)
                const overflow = dayEvs.length - visible.length

                return (
                  <div
                    key={di}
                    onClick={() => dayEvs.length > 0 && onDayClick(day, dayEvs)}
                    style={{
                      minHeight: 88,
                      padding: '5px 4px',
                      borderRadius: 8,
                      border: `1px solid ${isToday ? 'var(--accent-primary)' : 'var(--border-primary)'}`,
                      backgroundColor: isPast ? 'var(--bg-secondary)' : 'var(--bg-primary)',
                      cursor: dayEvs.length > 0 ? 'pointer' : 'default',
                      opacity: isPast && !isToday ? 0.65 : 1,
                    }}
                    onMouseEnter={(e) => {
                      if (dayEvs.length > 0) (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)'
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.backgroundColor = isPast ? 'var(--bg-secondary)' : 'var(--bg-primary)'
                    }}
                  >
                    {/* Date number */}
                    <div className="flex justify-end mb-0.5">
                      <span
                        className="flex items-center justify-center font-semibold"
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          fontSize: 12,
                          backgroundColor: isToday ? 'var(--accent-primary)' : 'transparent',
                          color: isToday ? '#fff' : 'var(--text-primary)',
                        }}
                      >
                        {day.getDate()}
                      </span>
                    </div>

                    {/* Event pills */}
                    <div className="flex flex-col gap-0.5">
                      {visible.map((ev) => (
                        <button
                          key={ev.id}
                          onClick={(e) => { e.stopPropagation(); onEventClick(ev) }}
                          className="w-full text-left rounded truncate"
                          style={{
                            fontSize: 10,
                            padding: '1px 4px',
                            borderLeft: `3px solid ${ev.courseColor}`,
                            backgroundColor: ev.courseColor + '1a',
                            color: 'var(--text-primary)',
                            lineHeight: 1.6,
                          }}
                          title={ev.title}
                        >
                          {ev.title}
                        </button>
                      ))}
                      {overflow > 0 && (
                        <button
                          onClick={(e) => { e.stopPropagation(); onDayClick(day, dayEvs) }}
                          style={{ fontSize: 10, color: 'var(--accent-primary)', paddingLeft: 4, textAlign: 'left' }}
                        >
                          +{overflow} more
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Week View ─────────────────────────────────────────────────────────────────

const HOUR_HEIGHT = 56
const DAY_START = 6
const DAY_END = 24
const TOTAL_HOURS = DAY_END - DAY_START

function WeekView({
  currentDate,
  events,
  onEventClick,
}: {
  currentDate: Date
  events: CalendarEvent[]
  onEventClick: (e: CalendarEvent) => void
}) {
  const today = new Date()
  const weekStart = startOfWeek(currentDate)
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const hours = Array.from({ length: TOTAL_HOURS }, (_, i) => DAY_START + i)

  function hourLabel(h: number) {
    if (h === 12) return '12 pm'
    return h > 12 ? `${h - 12} pm` : `${h} am`
  }

  return (
    <div className="flex-1 overflow-auto">
      <div style={{ minWidth: 560 }}>
        {/* Sticky day headers */}
        <div
          className="sticky top-0 z-10"
          style={{
            display: 'grid',
            gridTemplateColumns: '52px repeat(7, 1fr)',
            borderBottom: '1px solid var(--border-primary)',
            backgroundColor: 'var(--bg-primary)',
          }}
        >
          <div />
          {days.map((day, i) => {
            const isToday = isSameDay(day, today)
            return (
              <div key={i} className="text-center py-2" style={{ borderLeft: '1px solid var(--border-primary)' }}>
                <p className="text-content-muted" style={{ fontSize: 11 }}>{DAY_NAMES[i]}</p>
                <div className="flex justify-center mt-0.5">
                  <span
                    className="flex items-center justify-center font-semibold"
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: '50%',
                      fontSize: 13,
                      backgroundColor: isToday ? 'var(--accent-primary)' : 'transparent',
                      color: isToday ? '#fff' : 'var(--text-primary)',
                    }}
                  >
                    {day.getDate()}
                  </span>
                </div>
              </div>
            )
          })}
        </div>

        {/* Time grid + events */}
        <div style={{ display: 'flex' }}>
          {/* Time labels */}
          <div style={{ width: 52, flexShrink: 0 }}>
            {hours.map((h) => (
              <div
                key={h}
                className="text-right pr-2 text-content-muted"
                style={{ height: HOUR_HEIGHT, fontSize: 10, paddingTop: 4 }}
              >
                {hourLabel(h)}
              </div>
            ))}
          </div>

          {/* Day columns */}
          {days.map((day, di) => {
            const dayEvs = eventsForDay(events, day)
            return (
              <div
                key={di}
                style={{
                  flex: 1,
                  position: 'relative',
                  borderLeft: '1px solid var(--border-primary)',
                }}
              >
                {/* Hour rows */}
                {hours.map((h) => (
                  <div
                    key={h}
                    style={{ height: HOUR_HEIGHT, borderBottom: '1px solid var(--border-primary)' }}
                  />
                ))}

                {/* Event blocks */}
                {dayEvs.map((ev) => {
                  if (!ev.dueDate) return null
                  const d = new Date(ev.dueDate)
                  const localHour = d.getHours() + d.getMinutes() / 60
                  if (localHour < DAY_START || localHour >= DAY_END) return null
                  const top = (localHour - DAY_START) * HOUR_HEIGHT
                  return (
                    <button
                      key={ev.id}
                      onClick={() => onEventClick(ev)}
                      title={ev.title}
                      style={{
                        position: 'absolute',
                        top,
                        left: 2,
                        right: 2,
                        height: 44,
                        borderRadius: 6,
                        backgroundColor: ev.courseColor + '22',
                        borderLeft: `3px solid ${ev.courseColor}`,
                        padding: '3px 6px',
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: 'pointer',
                        zIndex: 1,
                      }}
                    >
                      <p className="text-content-primary font-medium truncate" style={{ fontSize: 11 }}>{ev.title}</p>
                      <p className="text-content-muted truncate" style={{ fontSize: 10 }}>{formatTime(ev.dueDate)}</p>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ── CalendarView ──────────────────────────────────────────────────────────────

export default function CalendarView({ canvasUrl, token, courses, onViewInChat }: Props) {
  const [view, setView] = useState<CalView>('agenda')
  const [currentDate, setCurrentDate] = useState(new Date())
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null)
  const [dayPopover, setDayPopover] = useState<{ date: Date; events: CalendarEvent[] } | null>(null)
  const [showPast, setShowPast] = useState(false)

  useEffect(() => {
    loadEvents()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function loadEvents() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/canvas/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canvasUrl, token, courses }),
      })
      if (!res.ok) throw new Error('Failed')
      const data = await res.json()
      setEvents(data.events)
    } catch {
      setError('Failed to load calendar events.')
    } finally {
      setLoading(false)
    }
  }

  function navPrev() {
    if (view === 'month') setCurrentDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
    else if (view === 'week') setCurrentDate((d) => addDays(d, -7))
  }

  function navNext() {
    if (view === 'month') setCurrentDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
    else if (view === 'week') setCurrentDate((d) => addDays(d, 7))
  }

  const showNav = view === 'month' || view === 'week'
  const navLabel = view === 'month' ? formatMonthYear(currentDate) : formatWeekRange(currentDate)

  return (
    <div className="flex-1 flex flex-col overflow-hidden">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div
        className="shrink-0 flex items-center justify-between border-b border-surface-primary"
        style={{ height: 52, padding: '0 16px', gap: 12 }}
      >
        {/* Left: nav controls */}
        <div className="flex items-center gap-2">
          {showNav ? (
            <>
              <button
                onClick={navPrev}
                className="flex items-center justify-center rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-tertiary transition-colors"
                style={{ width: 28, height: 28 }}
                aria-label="Previous"
              >
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <span className="font-semibold text-content-primary" style={{ fontSize: 14, minWidth: 150, textAlign: 'center' }}>
                {navLabel}
              </span>
              <button
                onClick={navNext}
                className="flex items-center justify-center rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-tertiary transition-colors"
                style={{ width: 28, height: 28 }}
                aria-label="Next"
              >
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
              <button
                onClick={() => setCurrentDate(new Date())}
                className="rounded-lg text-content-secondary hover:text-content-primary hover:bg-surface-tertiary transition-colors"
                style={{ fontSize: 12, fontWeight: 500, padding: '4px 10px', border: '1px solid var(--border-primary)' }}
              >
                Today
              </button>
            </>
          ) : (
            <span className="font-semibold text-content-primary" style={{ fontSize: 14 }}>
              Upcoming
            </span>
          )}
        </div>

        {/* Right: show-past toggle (agenda only) + view segmented control */}
        <div className="flex items-center gap-2">
          {view === 'agenda' && (
            <button
              onClick={() => setShowPast((p) => !p)}
              className="rounded-lg transition-colors"
              style={{
                fontSize: 12,
                fontWeight: 500,
                padding: '4px 10px',
                border: '1px solid var(--border-primary)',
                color: showPast ? 'var(--accent-primary)' : 'var(--text-muted)',
                backgroundColor: showPast ? 'var(--accent-soft)' : 'transparent',
              }}
            >
              Show past
            </button>
          )}
          <div
            className="flex"
            style={{ backgroundColor: 'var(--bg-tertiary)', borderRadius: 8, padding: 2, gap: 1 }}
          >
            {(['month', 'week', 'agenda'] as CalView[]).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className="capitalize font-medium transition-all"
                style={{
                  fontSize: 12,
                  padding: '4px 10px',
                  borderRadius: 6,
                  backgroundColor: view === v ? 'var(--bg-primary)' : 'transparent',
                  color: view === v ? 'var(--text-primary)' : 'var(--text-muted)',
                  boxShadow: view === v ? 'var(--shadow-sm)' : 'none',
                }}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Loading ─────────────────────────────────────────────────────────── */}
      {loading && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3">
          <svg className="spinner-pulse" xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" viewBox="0 0 24 24" style={{ color: 'var(--accent-primary)' }}>
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <p className="text-content-secondary" style={{ fontSize: 13 }}>Loading calendar…</p>
        </div>
      )}

      {/* ── Error ───────────────────────────────────────────────────────────── */}
      {!loading && error && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3">
          <p className="text-content-secondary" style={{ fontSize: 13 }}>{error}</p>
          <button
            onClick={loadEvents}
            className="text-accent hover:underline"
            style={{ fontSize: 13 }}
          >
            Retry
          </button>
        </div>
      )}

      {/* ── Views ───────────────────────────────────────────────────────────── */}
      {!loading && !error && (
        <>
          {view === 'agenda' && (
            <AgendaView events={events} showPast={showPast} onEventClick={setSelectedEvent} />
          )}
          {view === 'month' && (
            <MonthView
              currentDate={currentDate}
              events={events}
              onEventClick={setSelectedEvent}
              onDayClick={(date, evs) => setDayPopover({ date, events: evs })}
            />
          )}
          {view === 'week' && (
            <WeekView currentDate={currentDate} events={events} onEventClick={setSelectedEvent} />
          )}
        </>
      )}

      {/* ── Popovers ────────────────────────────────────────────────────────── */}
      {selectedEvent && (
        <EventDetailPopover
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onViewInChat={onViewInChat}
        />
      )}
      {dayPopover && (
        <DayEventsPopover
          date={dayPopover.date}
          events={dayPopover.events}
          onClose={() => setDayPopover(null)}
          onEventClick={(ev) => { setDayPopover(null); setSelectedEvent(ev) }}
        />
      )}
    </div>
  )
}
