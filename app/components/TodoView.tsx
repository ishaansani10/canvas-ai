'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { AssignmentInput, Priority, PrioritizedItem } from '../api/todo/prioritize/route'

// ── Types ─────────────────────────────────────────────────────────────────────

type Course = { id: number; name: string; course_code: string }
type CourseContext = {
  assignments: unknown | null
  enrollment: unknown | null
  [key: string]: unknown
}

type ManualTask = {
  id: string
  name: string
  courseId: number | null
  dueDate: string | null
  priority: Priority
  createdAt: string
}

type Filter = 'all' | 'today' | 'week' | 'course'
type SortBy = 'ai' | 'due' | 'course' | 'points'

type Props = {
  courses: Course[]
  courseContext: Record<number, CourseContext>
  onNavigateToCourseChat: (courseId: number, message: string) => void
}

type AiCache = {
  ts: number
  prioritized: PrioritizedItem[]
  insight: string
}

// ── Constants ─────────────────────────────────────────────────────────────────

const CACHE_KEY = 'todo_ai_cache_v1'
const COMPLETED_KEY = 'todo_completed_v1'
const MANUAL_KEY = 'todo_manual_v1'
const CACHE_TTL_MS = 30 * 60 * 1000 // 30 minutes

const COURSE_COLORS = [
  '#7c3aed', '#2563eb', '#059669', '#d97706',
  '#dc2626', '#0891b2', '#db2777', '#ea580c',
]

const PRIORITY_CONFIG: Record<Priority, { border: string; badge: string; bg: string; label: string }> = {
  urgent: { border: '#ef4444', badge: '#ef4444', bg: 'rgba(239,68,68,0.08)', label: 'URGENT' },
  high:   { border: '#f97316', badge: '#f97316', bg: 'rgba(249,115,22,0.08)', label: 'HIGH' },
  medium: { border: '#eab308', badge: '#eab308', bg: 'rgba(234,179,8,0.08)',  label: 'MEDIUM' },
  low:    { border: '#6b7280', badge: '#6b7280', bg: 'rgba(107,114,128,0.08)', label: 'LOW' },
}

const PRIORITY_ORDER: Priority[] = ['urgent', 'high', 'medium', 'low']

// ── Helpers ───────────────────────────────────────────────────────────────────

function courseColor(courses: Course[], courseId: number | null): string {
  if (courseId === null) return '#6b7280'
  const idx = courses.findIndex((c) => c.id === courseId)
  return COURSE_COLORS[idx % COURSE_COLORS.length]
}

function formatDue(isoDate: string | null, daysUntilDue: number | null): { text: string; color: string } {
  if (!isoDate) return { text: 'No due date', color: 'var(--text-muted)' }
  const days = daysUntilDue
  if (days === null) return { text: 'No due date', color: 'var(--text-muted)' }
  if (days < 0) return { text: `Overdue ${Math.abs(days)}d`, color: '#ef4444' }
  if (days === 0) return { text: 'Due today', color: '#ef4444' }
  if (days === 1) return { text: 'Due tomorrow', color: '#f97316' }
  if (days <= 3) return { text: `Due in ${days} days`, color: '#f97316' }
  const d = new Date(isoDate)
  return {
    text: `Due ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
    color: 'var(--text-secondary)',
  }
}

function daysUntilDate(isoDate: string | null): number | null {
  if (!isoDate) return null
  return Math.ceil((new Date(isoDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
}

function extractGrade(enrollment: unknown): number | null {
  const entry = Array.isArray(enrollment) ? enrollment[0] : enrollment
  if (!entry || typeof entry !== 'object') return null
  const grades = (entry as Record<string, unknown>).grades
  if (!grades || typeof grades !== 'object') return null
  const score = (grades as Record<string, unknown>).current_score
  return typeof score === 'number' ? score : null
}

function buildAssignmentsFromContext(
  courses: Course[],
  courseContext: Record<number, CourseContext>,
): AssignmentInput[] {
  const result: AssignmentInput[] = []
  for (const course of courses) {
    const ctx = courseContext[course.id]
    if (!ctx || !Array.isArray(ctx.assignments)) continue
    const grade = extractGrade(ctx.enrollment)
    for (const raw of ctx.assignments as Record<string, unknown>[]) {
      const sub = raw.submission as Record<string, unknown> | null | undefined
      const ws = sub?.workflow_state as string | null | undefined
      const submittedAt = sub?.submitted_at as string | null | undefined
      const isSubmitted =
        ws === 'submitted' || ws === 'graded' || ws === 'pending_review' || !!submittedAt
      if (isSubmitted) continue

      const dueAt = raw.due_at as string | null
      if (dueAt) {
        const days = daysUntilDate(dueAt)
        if (days !== null && days < 0) continue // skip past-due
      }

      result.push({
        id: raw.id as number,
        name: raw.name as string,
        due_at: dueAt,
        points_possible: raw.points_possible as number | null,
        submission_types: (raw.submission_types as string[]) ?? [],
        courseId: course.id,
        courseName: course.name,
        courseCode: course.course_code,
        courseGradePercent: grade,
      })
    }
  }
  return result
}

function sortItems(items: PrioritizedItem[], sortBy: SortBy): PrioritizedItem[] {
  const copy = [...items]
  if (sortBy === 'ai') {
    return copy.sort((a, b) => {
      const pa = PRIORITY_ORDER.indexOf(a.priority)
      const pb = PRIORITY_ORDER.indexOf(b.priority)
      if (pa !== pb) return pa - pb
      if (a.daysUntilDue === null) return 1
      if (b.daysUntilDue === null) return -1
      return a.daysUntilDue - b.daysUntilDue
    })
  }
  if (sortBy === 'due') {
    return copy.sort((a, b) => {
      if (!a.due_at) return 1
      if (!b.due_at) return -1
      return new Date(a.due_at).getTime() - new Date(b.due_at).getTime()
    })
  }
  if (sortBy === 'course') {
    return copy.sort((a, b) => a.courseCode.localeCompare(b.courseCode))
  }
  if (sortBy === 'points') {
    return copy.sort((a, b) => (b.points_possible ?? 0) - (a.points_possible ?? 0))
  }
  return copy
}

// ── Loading skeleton ──────────────────────────────────────────────────────────

function LoadingSkeleton() {
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 24, backgroundColor: 'var(--bg-secondary)' }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="animate-pulse" style={{ height: 28, width: 120, borderRadius: 8, backgroundColor: 'var(--bg-tertiary)' }} />
        <div className="animate-pulse" style={{ height: 8, borderRadius: 8, backgroundColor: 'var(--bg-tertiary)' }} />
        <div className="animate-pulse" style={{ height: 72, borderRadius: 12, backgroundColor: 'var(--bg-tertiary)' }} />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="animate-pulse" style={{ height: 110, borderRadius: 12, backgroundColor: 'var(--bg-tertiary)' }} />
        ))}
      </div>
    </div>
  )
}

// ── Todo card ─────────────────────────────────────────────────────────────────

function TodoCard({
  item,
  courses,
  completed,
  onToggle,
  onChat,
}: {
  item: PrioritizedItem
  courses: Course[]
  completed: boolean
  onToggle: () => void
  onChat: () => void
}) {
  const p = PRIORITY_CONFIG[item.priority]
  const due = formatDue(item.due_at, item.daysUntilDue)
  const color = courseColor(courses, item.courseId)

  return (
    <div
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-primary)',
        borderLeft: `3px solid ${completed ? 'var(--border-secondary)' : p.border}`,
        borderRadius: 'var(--radius-md)',
        padding: '14px 16px',
        boxShadow: 'var(--shadow-sm)',
        opacity: completed ? 0.55 : 1,
        transition: 'opacity 0.2s ease',
        display: 'flex',
        gap: 12,
      }}
    >
      {/* Checkbox */}
      <button
        onClick={onToggle}
        aria-label={completed ? 'Mark incomplete' : 'Mark complete'}
        style={{
          width: 20,
          height: 20,
          borderRadius: 5,
          border: `2px solid ${completed ? p.border : 'var(--border-secondary)'}`,
          backgroundColor: completed ? p.border : 'transparent',
          cursor: 'pointer',
          flexShrink: 0,
          marginTop: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'all 0.15s ease',
        }}
      >
        {completed && (
          <svg width="11" height="9" viewBox="0 0 11 9" fill="none">
            <path d="M1 4L4 7.5L10 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          {/* Name */}
          <p
            style={{
              fontSize: 15,
              fontWeight: 500,
              color: 'var(--text-primary)',
              textDecoration: completed ? 'line-through' : 'none',
              lineHeight: 1.3,
              flex: 1,
              minWidth: 0,
            }}
          >
            {item.name}
          </p>
          {/* Priority badge */}
          {!completed && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: p.badge,
                backgroundColor: p.bg,
                padding: '2px 7px',
                borderRadius: 20,
                border: `1px solid ${p.border}`,
                flexShrink: 0,
                letterSpacing: '0.04em',
              }}
            >
              {p.label}
            </span>
          )}
        </div>

        {/* Course + due + points row */}
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 5 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{item.courseCode}</span>
          </span>
          <span style={{ fontSize: 13, color: due.color, fontWeight: due.color === '#ef4444' || due.color === '#f97316' ? 600 : 400 }}>
            {due.text}
          </span>
          {item.points_possible != null && (
            <span
              style={{
                fontSize: 11,
                color: 'var(--text-muted)',
                backgroundColor: 'var(--bg-tertiary)',
                padding: '1px 6px',
                borderRadius: 4,
              }}
            >
              {item.points_possible} pts
            </span>
          )}
        </div>

        {/* AI reason */}
        {item.reason && !completed && (
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: 6, lineHeight: 1.4 }}>
            {item.reason}
          </p>
        )}

        {/* Bottom row: time + start tag + chat link */}
        {!completed && (
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
            {item.suggestedTimeToComplete && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--text-muted)' }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                ~{item.suggestedTimeToComplete}
              </span>
            )}
            {item.bestTimeToStart && (
              <span
                style={{
                  fontSize: 11,
                  color: item.bestTimeToStart === 'Today' ? '#059669' : 'var(--text-muted)',
                  backgroundColor: item.bestTimeToStart === 'Today' ? 'var(--color-success-bg)' : 'var(--bg-tertiary)',
                  border: item.bestTimeToStart === 'Today' ? '1px solid var(--color-success-border)' : '1px solid var(--border-primary)',
                  padding: '2px 8px',
                  borderRadius: 20,
                  fontWeight: 500,
                }}
              >
                Start {item.bestTimeToStart.toLowerCase()}
              </span>
            )}
            <button
              onClick={onChat}
              style={{
                fontSize: 12,
                color: 'var(--accent-primary)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 0,
                marginLeft: 'auto',
                fontWeight: 500,
              }}
            >
              Chat about it →
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Manual task card ──────────────────────────────────────────────────────────

function ManualTaskCard({
  task,
  courses,
  completed,
  onToggle,
  onDelete,
}: {
  task: ManualTask
  courses: Course[]
  completed: boolean
  onToggle: () => void
  onDelete: () => void
}) {
  const p = PRIORITY_CONFIG[task.priority]
  const days = daysUntilDate(task.dueDate)
  const due = formatDue(task.dueDate, days)
  const color = courseColor(courses, task.courseId)
  const courseName = task.courseId ? courses.find((c) => c.id === task.courseId)?.course_code ?? null : null

  return (
    <div
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-primary)',
        borderLeft: `3px solid ${completed ? 'var(--border-secondary)' : p.border}`,
        borderRadius: 'var(--radius-md)',
        padding: '12px 16px',
        boxShadow: 'var(--shadow-sm)',
        opacity: completed ? 0.55 : 1,
        transition: 'opacity 0.2s ease',
        display: 'flex',
        gap: 12,
        alignItems: 'flex-start',
      }}
    >
      {/* Checkbox */}
      <button
        onClick={onToggle}
        style={{
          width: 20,
          height: 20,
          borderRadius: 5,
          border: `2px solid ${completed ? p.border : 'var(--border-secondary)'}`,
          backgroundColor: completed ? p.border : 'transparent',
          cursor: 'pointer',
          flexShrink: 0,
          marginTop: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'all 0.15s ease',
        }}
      >
        {completed && (
          <svg width="11" height="9" viewBox="0 0 11 9" fill="none">
            <path d="M1 4L4 7.5L10 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>

      {/* Pencil icon */}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)', flexShrink: 0, marginTop: 2 }}>
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
      </svg>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-primary)', textDecoration: completed ? 'line-through' : 'none' }}>
            {task.name}
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: p.badge, backgroundColor: p.bg, padding: '2px 6px', borderRadius: 20, border: `1px solid ${p.border}` }}>
              {p.label}
            </span>
            <button
              onClick={onDelete}
              title="Delete task"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 0, lineHeight: 1 }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4h6v2" />
              </svg>
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4, flexWrap: 'wrap' }}>
          {courseName && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{courseName}</span>
            </span>
          )}
          {task.dueDate && (
            <span style={{ fontSize: 12, color: due.color }}>{due.text}</span>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Add task form ─────────────────────────────────────────────────────────────

function AddTaskForm({
  courses,
  onAdd,
  onCancel,
}: {
  courses: Course[]
  onAdd: (task: ManualTask) => void
  onCancel: () => void
}) {
  const [name, setName] = useState('')
  const [courseId, setCourseId] = useState<number | null>(null)
  const [dueDate, setDueDate] = useState('')
  const [priority, setPriority] = useState<Priority>('medium')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    onAdd({
      id: `manual_${Date.now()}`,
      name: name.trim(),
      courseId,
      dueDate: dueDate || null,
      priority,
      createdAt: new Date().toISOString(),
    })
  }

  const inputStyle: React.CSSProperties = {
    padding: '7px 10px',
    borderRadius: 8,
    border: '1px solid var(--border-primary)',
    backgroundColor: 'var(--bg-input)',
    color: 'var(--text-primary)',
    fontSize: 13,
    outline: 'none',
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-primary)',
        borderRadius: 'var(--radius-md)',
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <input
        type="text"
        placeholder="Task name…"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
        style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select
          value={courseId ?? ''}
          onChange={(e) => setCourseId(e.target.value ? Number(e.target.value) : null)}
          style={{ ...inputStyle, flex: 1, minWidth: 120 }}
        >
          <option value="">— No course —</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.course_code}</option>
          ))}
        </select>
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          style={{ ...inputStyle, flex: 1, minWidth: 120 }}
        />
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as Priority)}
          style={{ ...inputStyle, flex: 1, minWidth: 100 }}
        >
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={onCancel}
          style={{
            padding: '6px 14px',
            borderRadius: 7,
            border: '1px solid var(--border-primary)',
            backgroundColor: 'var(--bg-card)',
            color: 'var(--text-secondary)',
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!name.trim()}
          style={{
            padding: '6px 14px',
            borderRadius: 7,
            border: 'none',
            backgroundColor: name.trim() ? 'var(--accent-primary)' : 'var(--text-muted)',
            color: '#fff',
            fontSize: 13,
            fontWeight: 600,
            cursor: name.trim() ? 'pointer' : 'not-allowed',
          }}
        >
          Add task
        </button>
      </div>
    </form>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function TodoView({ courses, courseContext, onNavigateToCourseChat }: Props) {
  const [prioritized, setPrioritized] = useState<PrioritizedItem[]>([])
  const [insight, setInsight] = useState('')
  const [manualTasks, setManualTasks] = useState<ManualTask[]>([])
  const [completed, setCompleted] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState<Filter>('all')
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<number | null>(null)
  const [sortBy, setSortBy] = useState<SortBy>('ai')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [showCompleted, setShowCompleted] = useState(false)
  const fetchedRef = useRef(false)

  // ── Load persisted state ────────────────────────────────────────────────────

  useEffect(() => {
    try {
      const raw = localStorage.getItem(COMPLETED_KEY)
      if (raw) setCompleted(new Set(JSON.parse(raw) as string[]))
    } catch { /* ignore */ }
    try {
      const raw = localStorage.getItem(MANUAL_KEY)
      if (raw) setManualTasks(JSON.parse(raw) as ManualTask[])
    } catch { /* ignore */ }
  }, [])

  // ── Persist completed & manual tasks ───────────────────────────────────────

  const saveCompleted = useCallback((next: Set<string>) => {
    try { localStorage.setItem(COMPLETED_KEY, JSON.stringify([...next])) } catch { /* ignore */ }
  }, [])

  const saveManual = useCallback((next: ManualTask[]) => {
    try { localStorage.setItem(MANUAL_KEY, JSON.stringify(next)) } catch { /* ignore */ }
  }, [])

  // ── Fetch prioritization ────────────────────────────────────────────────────

  const fetchPrioritization = useCallback(async (bustCache = false) => {
    // Check cache first
    if (!bustCache) {
      try {
        const raw = localStorage.getItem(CACHE_KEY)
        if (raw) {
          const cached = JSON.parse(raw) as AiCache
          if (Date.now() - cached.ts < CACHE_TTL_MS) {
            setPrioritized(cached.prioritized)
            setInsight(cached.insight)
            setLoading(false)
            return
          }
        }
      } catch { /* ignore */ }
    }

    setLoading(true)
    setError(null)
    try {
      const assignments = buildAssignmentsFromContext(courses, courseContext)
      const res = await fetch('/api/todo/prioritize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignments }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as { prioritized: PrioritizedItem[]; insight: string }
      setPrioritized(data.prioritized)
      setInsight(data.insight)
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), prioritized: data.prioritized, insight: data.insight }))
      } catch { /* ignore */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }, [courses, courseContext])

  useEffect(() => {
    if (fetchedRef.current) return
    fetchedRef.current = true
    fetchPrioritization(false)
  }, [fetchPrioritization])

  // ── Derived values ──────────────────────────────────────────────────────────

  const coursesWithData = courses.filter((c) => courseContext[c.id])

  // Filter AI items
  const filteredPrioritized = prioritized.filter((item) => {
    if (filter === 'today') return item.daysUntilDue === 0
    if (filter === 'week') return item.daysUntilDue !== null && item.daysUntilDue <= 7
    if (filter === 'course') return selectedCourseFilter === null || item.courseId === selectedCourseFilter
    return true
  })

  const sortedPrioritized = sortItems(filteredPrioritized, sortBy)

  // Active (not completed) vs done
  const activeItems = sortedPrioritized.filter((i) => !completed.has(i.assignmentId))
  const doneItems = sortedPrioritized.filter((i) => completed.has(i.assignmentId))

  // Filter manual tasks
  const filteredManual = manualTasks.filter((t) => {
    if (filter === 'today') {
      const d = daysUntilDate(t.dueDate)
      return d === 0
    }
    if (filter === 'week') {
      const d = daysUntilDate(t.dueDate)
      return d !== null && d <= 7
    }
    if (filter === 'course') {
      return selectedCourseFilter === null || t.courseId === selectedCourseFilter
    }
    return true
  })

  // Progress bar: this week's items
  const thisWeekAI = prioritized.filter((i) => i.daysUntilDue !== null && i.daysUntilDue <= 7)
  const thisWeekManual = manualTasks.filter((t) => {
    const d = daysUntilDate(t.dueDate)
    return d !== null && d >= 0 && d <= 7
  })
  const totalThisWeek = thisWeekAI.length + thisWeekManual.length
  const completedThisWeek = [...thisWeekAI, ...thisWeekManual].filter((i) =>
    completed.has('assignmentId' in i ? i.assignmentId : i.id)
  ).length
  const progressPct = totalThisWeek > 0 ? Math.round((completedThisWeek / totalThisWeek) * 100) : 0

  // ── Handlers ────────────────────────────────────────────────────────────────

  function toggleCompleted(id: string) {
    setCompleted((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      saveCompleted(next)
      return next
    })
  }

  function addManualTask(task: ManualTask) {
    setManualTasks((prev) => {
      const next = [...prev, task]
      saveManual(next)
      return next
    })
    setShowAddForm(false)
  }

  function deleteManualTask(id: string) {
    setManualTasks((prev) => {
      const next = prev.filter((t) => t.id !== id)
      saveManual(next)
      return next
    })
    setCompleted((prev) => {
      const next = new Set(prev)
      next.delete(id)
      saveCompleted(next)
      return next
    })
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  if (loading) return <LoadingSkeleton />

  const noCourseData = coursesWithData.length === 0

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 24, backgroundColor: 'var(--bg-secondary)' }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>To-Do</h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
              {noCourseData
                ? 'Open courses from the sidebar to load assignments'
                : `${prioritized.length} upcoming assignment${prioritized.length !== 1 ? 's' : ''} across ${coursesWithData.length} course${coursesWithData.length !== 1 ? 's' : ''}`}
            </p>
          </div>
          <button
            onClick={() => fetchPrioritization(true)}
            title="Re-run AI prioritization"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '6px 12px',
              borderRadius: 8,
              border: '1px solid var(--border-primary)',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-secondary)',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            Refresh
          </button>
        </div>

        {/* Progress bar */}
        {totalThisWeek > 0 && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                {completedThisWeek} of {totalThisWeek} tasks completed this week
              </span>
              <span style={{ fontSize: 12, color: 'var(--accent-primary)', fontWeight: 600 }}>
                {progressPct}%
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 99, backgroundColor: 'var(--bg-tertiary)', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${progressPct}%`,
                  borderRadius: 99,
                  backgroundColor: 'var(--accent-primary)',
                  transition: 'width 0.4s ease',
                }}
              />
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div style={{
            padding: '12px 16px',
            borderRadius: 10,
            backgroundColor: 'var(--color-error-bg)',
            border: '1px solid var(--color-error-border)',
            fontSize: 13,
            color: 'var(--color-error)',
          }}>
            Could not load AI prioritization: {error}. Showing assignments sorted by due date.
          </div>
        )}

        {/* AI insight card */}
        {insight && (
          <div
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderLeft: '3px solid var(--accent-primary)',
              borderRadius: '0 var(--radius-sm) var(--radius-sm) 0',
              padding: '14px 16px',
            }}
          >
            <p style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.6 }}>{insight}</p>
          </div>
        )}

        {/* Filter tabs + sort */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['all', 'today', 'week', 'course'] as Filter[]).map((f) => (
              <button
                key={f}
                onClick={() => { setFilter(f); if (f !== 'course') setSelectedCourseFilter(null) }}
                style={{
                  padding: '5px 12px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: filter === f ? 600 : 400,
                  border: filter === f ? '1.5px solid var(--accent-primary)' : '1.5px solid var(--border-primary)',
                  backgroundColor: filter === f ? 'var(--accent-soft)' : 'var(--bg-card)',
                  color: filter === f ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  transition: 'all 0.12s',
                }}
              >
                {f === 'all' ? 'All' : f === 'today' ? 'Today' : f === 'week' ? 'This Week' : 'By Course'}
              </button>
            ))}
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            style={{
              padding: '5px 10px',
              borderRadius: 8,
              border: '1px solid var(--border-primary)',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-secondary)',
              fontSize: 12,
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            <option value="ai">AI Priority</option>
            <option value="due">Due Date</option>
            <option value="course">Course</option>
            <option value="points">Points</option>
          </select>
        </div>

        {/* By-course sub-filter */}
        {filter === 'course' && coursesWithData.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              onClick={() => setSelectedCourseFilter(null)}
              style={{
                padding: '3px 10px',
                borderRadius: 20,
                fontSize: 11,
                fontWeight: selectedCourseFilter === null ? 700 : 400,
                border: '1px solid var(--border-primary)',
                backgroundColor: selectedCourseFilter === null ? 'var(--bg-tertiary)' : 'var(--bg-card)',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              All
            </button>
            {coursesWithData.map((c, i) => (
              <button
                key={c.id}
                onClick={() => setSelectedCourseFilter(c.id)}
                style={{
                  padding: '3px 10px',
                  borderRadius: 20,
                  fontSize: 11,
                  fontWeight: selectedCourseFilter === c.id ? 700 : 400,
                  border: `1px solid ${selectedCourseFilter === c.id ? COURSE_COLORS[i % COURSE_COLORS.length] : 'var(--border-primary)'}`,
                  backgroundColor: selectedCourseFilter === c.id ? `${COURSE_COLORS[i % COURSE_COLORS.length]}22` : 'var(--bg-card)',
                  color: selectedCourseFilter === c.id ? COURSE_COLORS[i % COURSE_COLORS.length] : 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                {c.course_code}
              </button>
            ))}
          </div>
        )}

        {/* AI todo items */}
        {activeItems.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {activeItems.map((item) => (
              <TodoCard
                key={item.assignmentId}
                item={item}
                courses={courses}
                completed={false}
                onToggle={() => toggleCompleted(item.assignmentId)}
                onChat={() => onNavigateToCourseChat(item.courseId, `Help me with "${item.name}"`)}
              />
            ))}
          </div>
        ) : !noCourseData && prioritized.length > 0 ? (
          <div
            style={{
              padding: '32px 24px',
              textAlign: 'center',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-primary)',
              borderRadius: 'var(--radius-lg)',
            }}
          >
            <p style={{ fontSize: 28, marginBottom: 8 }}>🎉</p>
            <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>All done!</p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
              {filter !== 'all' ? 'No tasks match this filter.' : 'All assignments are checked off.'}
            </p>
          </div>
        ) : !noCourseData && prioritized.length === 0 && !loading ? (
          <div
            style={{
              padding: '32px 24px',
              textAlign: 'center',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-primary)',
              borderRadius: 'var(--radius-lg)',
            }}
          >
            <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>You're all caught up!</p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>No upcoming unsubmitted assignments found.</p>
          </div>
        ) : null}

        {/* Completed items (collapsible) */}
        {doneItems.length > 0 && (
          <div>
            <button
              onClick={() => setShowCompleted((v) => !v)}
              style={{
                fontSize: 12,
                color: 'var(--text-muted)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: '4px 0',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" style={{ transform: showCompleted ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 0.15s' }}>
                <path d="M3 2l4 3-4 3V2z" />
              </svg>
              {showCompleted ? 'Hide' : 'Show'} {doneItems.length} completed
            </button>
            {showCompleted && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                {doneItems.map((item) => (
                  <TodoCard
                    key={item.assignmentId}
                    item={item}
                    courses={courses}
                    completed
                    onToggle={() => toggleCompleted(item.assignmentId)}
                    onChat={() => onNavigateToCourseChat(item.courseId, `Help me with "${item.name}"`)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Manual tasks section */}
        <div style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              My Tasks
            </h3>
            <div style={{ flex: 1, height: 1, backgroundColor: 'var(--border-primary)' }} />
          </div>

          {filteredManual.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
              {filteredManual.map((task) => (
                <ManualTaskCard
                  key={task.id}
                  task={task}
                  courses={courses}
                  completed={completed.has(task.id)}
                  onToggle={() => toggleCompleted(task.id)}
                  onDelete={() => deleteManualTask(task.id)}
                />
              ))}
            </div>
          )}

          {showAddForm ? (
            <AddTaskForm
              courses={courses}
              onAdd={addManualTask}
              onCancel={() => setShowAddForm(false)}
            />
          ) : (
            <button
              onClick={() => setShowAddForm(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                borderRadius: 8,
                border: '1.5px dashed var(--border-secondary)',
                backgroundColor: 'transparent',
                color: 'var(--text-muted)',
                fontSize: 13,
                cursor: 'pointer',
                width: '100%',
                justifyContent: 'center',
                transition: 'border-color 0.15s, color 0.15s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--accent-primary)'
                e.currentTarget.style.color = 'var(--accent-primary)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--border-secondary)'
                e.currentTarget.style.color = 'var(--text-muted)'
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Add your own task
            </button>
          )}
        </div>

      </div>
    </div>
  )
}
