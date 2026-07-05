'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

// ── Types ─────────────────────────────────────────────────────────────────────

type Profile = {
  id: number
  name: string
  email: string | null
  avatar_url: string | null
  bio: string | null
}

type CourseContext = {
  assignments: unknown | null
  enrollment: unknown | null
  [key: string]: unknown
}

type Course = { id: number; name: string; course_code: string }

type Props = {
  profile: Profile | null
  courses: Course[]
  courseContext: Record<number, CourseContext>
}

type ReminderPrefs = {
  browserEnabled: boolean
  emailEnabled: boolean
  email: string
  timings: string[]
}

type FlatAssignment = {
  id: number
  name: string
  courseName: string
  courseCode: string
  due_at: string | null
  points_possible: number | null
  daysUntil: number | null
}

// ── Constants ─────────────────────────────────────────────────────────────────

const PREFS_KEY = 'reminder_prefs'
const NOTIFIED_PREFIX = 'notified_'
const CHECK_INTERVAL_MS = 5 * 60 * 1000 // 5 minutes
const WINDOW_MS = 5 * 60 * 1000         // ±5-minute fire window

const TIMINGS = [
  { value: '1h',  label: '1 hour before',  ms: 3_600_000 },
  { value: '3h',  label: '3 hours before', ms: 10_800_000 },
  { value: '1d',  label: '1 day before',   ms: 86_400_000 },
  { value: '2d',  label: '2 days before',  ms: 172_800_000 },
  { value: '1w',  label: '1 week before',  ms: 604_800_000 },
]

const DEFAULT_PREFS: ReminderPrefs = {
  browserEnabled: false,
  emailEnabled: false,
  email: '',
  timings: ['1d'],
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function daysUntil(isoDate: string | null): number | null {
  if (!isoDate) return null
  return Math.ceil((new Date(isoDate).getTime() - Date.now()) / 86_400_000)
}

function extractAssignments(
  courses: Course[],
  courseContext: Record<number, CourseContext>,
): FlatAssignment[] {
  const result: FlatAssignment[] = []
  for (const course of courses) {
    const ctx = courseContext[course.id]
    if (!ctx || !Array.isArray(ctx.assignments)) continue
    for (const raw of ctx.assignments as Record<string, unknown>[]) {
      const sub = raw.submission as Record<string, unknown> | null | undefined
      const ws = sub?.workflow_state as string | null | undefined
      const isSubmitted =
        ws === 'submitted' || ws === 'graded' || ws === 'pending_review' || !!sub?.submitted_at
      if (isSubmitted) continue
      const dueAt = raw.due_at as string | null
      const days = daysUntil(dueAt)
      if (days !== null && days < 0) continue // skip past-due
      result.push({
        id: raw.id as number,
        name: raw.name as string,
        courseName: course.name,
        courseCode: course.course_code,
        due_at: dueAt,
        points_possible: raw.points_possible as number | null,
        daysUntil: days,
      })
    }
  }
  return result
}

function loadPrefs(): ReminderPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<ReminderPrefs>) }
  } catch { /* ignore */ }
  return { ...DEFAULT_PREFS }
}

function savePrefs(prefs: ReminderPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) } catch { /* ignore */ }
}

function notificationKey(assignmentId: number, timing: string) {
  return `${NOTIFIED_PREFIX}${assignmentId}_${timing}`
}

function wasNotified(assignmentId: number, timing: string): boolean {
  try { return !!localStorage.getItem(notificationKey(assignmentId, timing)) } catch { return false }
}

function markNotified(assignmentId: number, timing: string) {
  try { localStorage.setItem(notificationKey(assignmentId, timing), '1') } catch { /* ignore */ }
}

// ── Toggle switch ─────────────────────────────────────────────────────────────

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      style={{
        width: 36,
        height: 20,
        borderRadius: 999,
        border: 'none',
        backgroundColor: on ? 'var(--accent-primary)' : 'var(--bg-tertiary)',
        cursor: 'pointer',
        position: 'relative',
        flexShrink: 0,
        transition: 'background-color 0.2s ease',
        padding: 0,
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 2,
          left: on ? 18 : 2,
          width: 16,
          height: 16,
          borderRadius: '50%',
          backgroundColor: '#fff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
          transition: 'left 0.2s ease',
        }}
      />
    </button>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function ReminderSettings({ profile, courses, courseContext }: Props) {
  const [panelOpen, setPanelOpen] = useState(false)
  const [prefs, setPrefs] = useState<ReminderPrefs>(DEFAULT_PREFS)
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission>('default')
  const [sending, setSending] = useState(false)
  const [testSent, setTestSent] = useState(false)
  const [testError, setTestError] = useState<string | null>(null)
  const [savedIndicator, setSavedIndicator] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs

  // ── Load prefs on mount ─────────────────────────────────────────────────────

  useEffect(() => {
    const loaded = loadPrefs()
    if (profile?.email && !loaded.email) loaded.email = profile.email ?? ''
    setPrefs(loaded)
    if (typeof Notification !== 'undefined') {
      setBrowserPermission(Notification.permission)
    }
  }, [profile?.email])

  // ── Close panel on outside click / Escape ────────────────────────────────────

  useEffect(() => {
    if (!panelOpen) return
    function onMouseDown(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setPanelOpen(false)
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setPanelOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [panelOpen])

  // ── Scheduler ────────────────────────────────────────────────────────────────

  const checkAndNotify = useCallback(() => {
    const p = prefsRef.current
    if (!p.browserEnabled && !p.emailEnabled) return
    if (typeof Notification === 'undefined') return
    if (p.browserEnabled && Notification.permission !== 'granted') return

    const now = Date.now()
    const assignments = extractAssignments(courses, courseContext)

    for (const a of assignments) {
      if (!a.due_at) continue
      const dueMs = new Date(a.due_at).getTime()

      for (const timing of TIMINGS) {
        if (!p.timings.includes(timing.value)) continue
        const targetMs = dueMs - timing.ms
        const inWindow = now >= targetMs - WINDOW_MS && now <= targetMs + WINDOW_MS

        if (!inWindow) continue
        if (wasNotified(a.id, timing.value)) continue

        markNotified(a.id, timing.value)

        // Browser notification
        if (p.browserEnabled && Notification.permission === 'granted') {
          try {
            new Notification('Canvas AI', {
              body: `${timing.label}: ${a.name} (${a.courseCode})`,
              icon: '/favicon.ico',
            })
          } catch { /* ignore */ }
        }

        // Email notification
        if (p.emailEnabled && p.email) {
          fetch('/api/reminders/email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to: p.email,
              reminderType: 'reminder',
              assignments: assignments
                .filter((x) => x.daysUntil !== null && x.daysUntil >= 0 && x.daysUntil <= 7)
                .map((x) => ({
                  name: x.name,
                  courseName: x.courseName,
                  due_at: x.due_at,
                  points_possible: x.points_possible,
                  daysUntil: x.daysUntil ?? 0,
                })),
            }),
          }).catch(() => { /* non-critical */ })
        }
      }
    }
  }, [courses, courseContext])

  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current)

    if (
      (prefs.browserEnabled && browserPermission === 'granted') ||
      prefs.emailEnabled
    ) {
      checkAndNotify() // immediate check on enable or mount
      intervalRef.current = setInterval(checkAndNotify, CHECK_INTERVAL_MS)
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [prefs.browserEnabled, prefs.emailEnabled, browserPermission, checkAndNotify])

  // ── Handlers ─────────────────────────────────────────────────────────────────

  async function handleBrowserToggle(on: boolean) {
    if (!on) {
      setPrefs((p) => ({ ...p, browserEnabled: false }))
      return
    }
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'granted') {
      setPrefs((p) => ({ ...p, browserEnabled: true }))
      setBrowserPermission('granted')
      return
    }
    const result = await Notification.requestPermission()
    setBrowserPermission(result)
    setPrefs((p) => ({ ...p, browserEnabled: result === 'granted' }))
  }

  function handleTimingToggle(value: string) {
    setPrefs((p) => ({
      ...p,
      timings: p.timings.includes(value)
        ? p.timings.filter((t) => t !== value)
        : [...p.timings, value],
    }))
  }

  async function handleTestEmail() {
    if (!prefs.email) return
    setSending(true)
    setTestSent(false)
    setTestError(null)
    try {
      const assignments = extractAssignments(courses, courseContext)
      const res = await fetch('/api/reminders/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: prefs.email,
          reminderType: 'test',
          assignments: assignments
            .filter((a) => a.daysUntil !== null && a.daysUntil >= 0 && a.daysUntil <= 7)
            .map((a) => ({
              name: a.name,
              courseName: a.courseName,
              due_at: a.due_at,
              points_possible: a.points_possible,
              daysUntil: a.daysUntil ?? 0,
            })),
        }),
      })
      const data = await res.json() as { success?: boolean; error?: string }
      if (!res.ok || data.error) throw new Error(data.error ?? 'Failed')
      setTestSent(true)
    } catch (e) {
      setTestError(e instanceof Error ? e.message : 'Failed to send')
    } finally {
      setSending(false)
    }
  }

  function handleSave() {
    savePrefs(prefs)
    setSavedIndicator(true)
    setTimeout(() => setSavedIndicator(false), 2000)
  }

  // ── Urgency badge ─────────────────────────────────────────────────────────────

  const assignments = extractAssignments(courses, courseContext)
  const hasUrgent = assignments.some((a) => a.daysUntil !== null && a.daysUntil <= 1)

  // ── Render ────────────────────────────────────────────────────────────────────

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '7px 10px',
    borderRadius: 7,
    border: '1px solid var(--border-primary)',
    backgroundColor: 'var(--bg-input)',
    color: 'var(--text-primary)',
    fontSize: 13,
    outline: 'none',
    boxSizing: 'border-box',
  }

  return (
    <div ref={panelRef} style={{ position: 'relative' }}>
      {/* Bell button */}
      <button
        onClick={() => setPanelOpen((v) => !v)}
        title="Deadline Reminders"
        aria-label="Deadline Reminders"
        style={{
          position: 'relative',
          width: 32,
          height: 32,
          borderRadius: 8,
          border: 'none',
          backgroundColor: panelOpen ? 'var(--bg-tertiary)' : 'transparent',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-secondary)',
          transition: 'background-color 0.12s',
        }}
        onMouseEnter={(e) => { if (!panelOpen) (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)' }}
        onMouseLeave={(e) => { if (!panelOpen) (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent' }}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {/* Urgency dot */}
        {hasUrgent && (
          <span
            style={{
              position: 'absolute',
              top: 5,
              right: 5,
              width: 6,
              height: 6,
              borderRadius: '50%',
              backgroundColor: '#ef4444',
              border: '1.5px solid var(--bg-primary)',
            }}
          />
        )}
      </button>

      {/* Settings panel */}
      {panelOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: 340,
            maxWidth: 'calc(100vw - 16px)',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-primary)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-md)',
            zIndex: 100,
            overflow: 'hidden',
          }}
        >
          {/* Panel header */}
          <div
            style={{
              padding: '14px 16px',
              borderBottom: '1px solid var(--border-primary)',
              backgroundColor: 'var(--bg-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                Deadline Reminders
              </span>
            </div>
            <button
              onClick={() => setPanelOpen(false)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1, padding: 2 }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 20, maxHeight: 480, overflowY: 'auto' }}>

            {/* ── Section 1: Browser notifications ─────────────────────────── */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                    Browser Notifications
                  </p>
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    Works while this tab is open
                  </p>
                </div>
                <Toggle
                  on={prefs.browserEnabled}
                  onChange={handleBrowserToggle}
                />
              </div>

              {/* Permission status */}
              {prefs.browserEnabled && browserPermission === 'granted' && (
                <p style={{ fontSize: 12, color: 'var(--color-success)', margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Browser notifications enabled
                </p>
              )}
              {browserPermission === 'denied' && (
                <p style={{ fontSize: 12, color: 'var(--color-error)', margin: '0 0 10px' }}>
                  Notifications blocked — enable them in your browser settings
                </p>
              )}

              {/* Timing checkboxes */}
              {prefs.browserEnabled && browserPermission === 'granted' && (
                <TimingCheckboxes timings={prefs.timings} onToggle={handleTimingToggle} />
              )}
            </div>

            <div style={{ height: 1, backgroundColor: 'var(--border-primary)' }} />

            {/* ── Section 2: Email reminders ────────────────────────────────── */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                    Email Reminders
                  </p>
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    Sent via Resend
                  </p>
                </div>
                <Toggle
                  on={prefs.emailEnabled}
                  onChange={(v) => setPrefs((p) => ({ ...p, emailEnabled: v }))}
                />
              </div>

              {prefs.emailEnabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                      SEND REMINDERS TO
                    </label>
                    <input
                      type="email"
                      value={prefs.email}
                      onChange={(e) => {
                        setPrefs((p) => ({ ...p, email: e.target.value }))
                        setTestSent(false)
                        setTestError(null)
                      }}
                      placeholder="your@email.com"
                      style={inputStyle}
                    />
                  </div>

                  <TimingCheckboxes timings={prefs.timings} onToggle={handleTimingToggle} />

                  {/* Test email */}
                  <div>
                    <button
                      onClick={handleTestEmail}
                      disabled={sending || !prefs.email.includes('@')}
                      style={{
                        width: '100%',
                        padding: '7px 12px',
                        borderRadius: 7,
                        border: '1px solid var(--border-primary)',
                        backgroundColor: 'var(--bg-secondary)',
                        color: sending || !prefs.email.includes('@') ? 'var(--text-muted)' : 'var(--text-secondary)',
                        fontSize: 12,
                        fontWeight: 500,
                        cursor: sending || !prefs.email.includes('@') ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                      }}
                    >
                      {sending ? (
                        <>
                          <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                          </svg>
                          Sending…
                        </>
                      ) : (
                        'Send a test email'
                      )}
                    </button>
                    {testSent && (
                      <p style={{ fontSize: 12, color: 'var(--color-success)', marginTop: 5, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        Email sent! Check your inbox
                      </p>
                    )}
                    {testError && (
                      <p style={{ fontSize: 12, color: 'var(--color-error)', marginTop: 5 }}>
                        {testError}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Save button */}
          <div
            style={{
              padding: '12px 16px',
              borderTop: '1px solid var(--border-primary)',
              backgroundColor: 'var(--bg-secondary)',
            }}
          >
            <button
              onClick={handleSave}
              style={{
                width: '100%',
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: savedIndicator ? 'var(--color-success)' : 'var(--accent-primary)',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'background-color 0.2s',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              {savedIndicator ? (
                <>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Saved!
                </>
              ) : (
                'Save preferences'
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Timing checkboxes ─────────────────────────────────────────────────────────

function TimingCheckboxes({
  timings,
  onToggle,
}: {
  timings: string[]
  onToggle: (value: string) => void
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <p style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        Remind me
      </p>
      {TIMINGS.map((t) => {
        const checked = timings.includes(t.value)
        return (
          <label
            key={t.value}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              fontSize: 13,
              color: 'var(--text-secondary)',
            }}
          >
            <span
              onClick={() => onToggle(t.value)}
              style={{
                width: 16,
                height: 16,
                borderRadius: 4,
                border: `2px solid ${checked ? 'var(--accent-primary)' : 'var(--border-secondary)'}`,
                backgroundColor: checked ? 'var(--accent-primary)' : 'transparent',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {checked && (
                <svg width="9" height="8" viewBox="0 0 9 8" fill="none">
                  <path d="M1 3.5L3.5 6.5L8 1" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            <span onClick={() => onToggle(t.value)}>{t.label}</span>
          </label>
        )
      })}
    </div>
  )
}
