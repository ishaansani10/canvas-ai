'use client'

import { useState } from 'react'
import AnalyticsView from './AnalyticsView'
import AnnouncementsView, { type AnnouncementsCache } from './AnnouncementsView'
import CalendarView from './CalendarView'
import ChatInterface, { type CourseTab } from './ChatInterface'
import ReminderSettings from './ReminderSettings'
import ThemeToggle from './ThemeToggle'
import TodoView from './TodoView'

// ── Types ─────────────────────────────────────────────────────────────────────

type Term = {
  id: number
  name: string
  start_at: string | null
  end_at: string | null
}

type Course = {
  id: number
  name: string
  course_code: string
  enrollment_state: 'active' | 'completed'
  term?: Term
}

type Profile = {
  id: number
  name: string
  email: string | null
  avatar_url: string | null
  bio: string | null
}

type CourseContext = {
  assignments: unknown | null
  syllabus: unknown | null
  announcements: unknown | null
  modules: unknown | null
  enrollment: unknown | null
  syllabusData?: unknown
}

type AppSection = 'course' | 'calendar' | 'todo' | 'analytics' | 'announcements'

type Props = {
  courses: Course[]
  profile: Profile | null
  selectedCourseId: number | null
  loadingCourseId: number | null
  courseContext: Record<number, CourseContext>
  sidebarOpen: boolean
  onCourseSelect: (course: Course) => void
  onLoadCourseContext: (course: Course) => void
  onSidebarToggle: () => void
  onSidebarClose: () => void
  onRefresh: () => void
  sessionExpired: boolean
  failedCourses: Record<number, boolean>
  onReconnect: () => void
  onRetryCourseFetch: (course: Course) => void
  overviewMode: boolean
  loadingOverview: boolean
  onOverviewSelect: () => void
  canvasUrl: string
  token: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function getGradeDot(context: CourseContext | undefined): { hex: string; title: string } {
  if (!context) return { hex: 'var(--text-muted)', title: 'No grade data' }
  const entry = Array.isArray(context.enrollment) ? context.enrollment[0] : context.enrollment
  if (!entry || typeof entry !== 'object') return { hex: 'var(--text-muted)', title: 'No grade data' }
  const grades = (entry as Record<string, unknown>).grades
  if (!grades || typeof grades !== 'object') return { hex: 'var(--text-muted)', title: 'No grade data' }
  const g = grades as Record<string, unknown>
  const letter = typeof g.current_grade === 'string' ? g.current_grade : null
  const score = typeof g.current_score === 'number' ? g.current_score : null

  if (letter) {
    const title = score !== null ? `${score}% — ${letter}` : letter
    const up = letter.toUpperCase()
    if (up === 'A' || up === 'A+' || up === 'A-') return { hex: 'var(--color-success)', title }
    if (up === 'B+' || up === 'B' || up === 'B-') return { hex: '#2563eb', title }
    if (up.startsWith('C')) return { hex: 'var(--color-warning)', title }
    if (up.startsWith('D')) return { hex: 'var(--color-warning)', title }
    if (up === 'F') return { hex: 'var(--color-error)', title }
    if (up === 'PASS' || up === 'COMPLETE') return { hex: 'var(--color-success)', title }
    if (up === 'FAIL' || up === 'INCOMPLETE' || up === 'NO_PASS') return { hex: 'var(--color-error)', title }
  }

  if (score !== null) {
    const title = letter ? `${score}% — ${letter}` : `${score}%`
    if (score >= 90) return { hex: 'var(--color-success)', title }
    if (score >= 80) return { hex: '#2563eb', title }
    if (score >= 70) return { hex: 'var(--color-warning)', title }
    return { hex: 'var(--color-error)', title }
  }

  return { hex: 'var(--text-muted)', title: 'No grade data' }
}

function Spinner() {
  return (
    <svg
      className="spinner-pulse h-5 w-5 text-content-muted"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  )
}

// ── Bottom-nav items ──────────────────────────────────────────────────────────

const BOTTOM_NAV: { id: Exclude<AppSection, 'course'>; label: string; icon: React.ReactNode }[] = [
  {
    id: 'calendar',
    label: 'Calendar',
    icon: (
      <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8"  y1="2" x2="8"  y2="6" />
        <line x1="3"  y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    id: 'todo',
    label: 'To-Do',
    icon: (
      <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 11 12 14 22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    ),
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: (
      <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6"  y1="20" x2="6"  y2="14" />
      </svg>
    ),
  },
  {
    id: 'announcements',
    label: 'Announcements',
    icon: (
      <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 10.5V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h12.5" />
        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        <path d="M18 14v4" />
        <path d="M18 22v.01" />
        <circle cx="18" cy="19" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
]

const ACTIVE_ONLY_SECTIONS: AppSection[] = ['calendar', 'todo', 'announcements']

// ── Dashboard ─────────────────────────────────────────────────────────────────

export default function Dashboard({
  courses,
  profile,
  selectedCourseId,
  loadingCourseId,
  courseContext,
  sidebarOpen,
  onCourseSelect,
  onLoadCourseContext,
  onSidebarToggle,
  onSidebarClose,
  onRefresh,
  sessionExpired,
  failedCourses,
  onReconnect,
  onRetryCourseFetch,
  overviewMode,
  loadingOverview,
  onOverviewSelect,
  canvasUrl,
  token,
}: Props) {
  const [search, setSearch] = useState('')
  const [activeSection, setActiveSection] = useState<AppSection>('course')
  const [courseTabMap, setCourseTabMap] = useState<Record<number, CourseTab>>({})
  const [pendingChatMessage, setPendingChatMessage] = useState<string | null>(null)
  const [announcementsCache, setAnnouncementsCache] = useState<AnnouncementsCache | null>(null)
  const [pastCoursesOpen, setPastCoursesOpen] = useState(false)

  const activeCourses = courses.filter((c) => c.enrollment_state === 'active')
  const pastCourses = courses.filter((c) => c.enrollment_state === 'completed')

  // Active contexts only for overview
  const activeContexts: Record<number, CourseContext> = {}
  for (const c of activeCourses) {
    if (courseContext[c.id] !== undefined) activeContexts[c.id] = courseContext[c.id]
  }

  const announcementsUnreadCount = announcementsCache
    ? announcementsCache.items.filter((a) => a.read_state === 'unread').length
    : 0

  const isLoadingSelected = selectedCourseId !== null && loadingCourseId === selectedCourseId
  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? null
  const selectedContext = selectedCourseId !== null ? courseContext[selectedCourseId] : undefined
  const showChat = selectedCourse !== null && selectedContext !== undefined && !isLoadingSelected

  const filteredActive = activeCourses.filter(
    (c) =>
      (c.course_code ?? '').toLowerCase().includes(search.toLowerCase()) ||
      (c.name ?? '').toLowerCase().includes(search.toLowerCase()),
  )
  const filteredPast = pastCourses.filter(
    (c) =>
      (c.course_code ?? '').toLowerCase().includes(search.toLowerCase()) ||
      (c.name ?? '').toLowerCase().includes(search.toLowerCase()),
  )

  // Group past courses by term, sorted newest-first
  const pastTermGroups: { key: string; termName: string; courses: Course[] }[] = []
  {
    const termMap = new Map<string, { termName: string; courses: Course[]; start_at: string | null }>()
    for (const c of filteredPast) {
      const key = c.term ? String(c.term.id) : '__no_term__'
      const name = c.term?.name ?? 'Other Courses'
      if (!termMap.has(key)) termMap.set(key, { termName: name, courses: [], start_at: c.term?.start_at ?? null })
      termMap.get(key)!.courses.push(c)
    }
    const sorted = Array.from(termMap.entries()).sort((a, b) => {
      const aMs = a[1].start_at ? new Date(a[1].start_at).getTime() : 0
      const bMs = b[1].start_at ? new Date(b[1].start_at).getTime() : 0
      return bMs - aMs
    })
    for (const [key, v] of sorted) pastTermGroups.push({ key, termName: v.termName, courses: v.courses })
  }

  function handleCourseClick(course: Course) {
    setActiveSection('course')
    onCourseSelect(course)
  }

  function handleViewInChat(courseId: number, title: string) {
    const course = courses.find((c) => c.id === courseId)
    if (!course) return
    setActiveSection('course')
    setCourseTabMap((prev) => ({ ...prev, [courseId]: 'chat' }))
    setPendingChatMessage(`Tell me about ${title}`)
    onCourseSelect(course)
  }

  function handleOpenCourseChat(courseId: number, message: string) {
    const course = courses.find((c) => c.id === courseId)
    if (!course) return
    setActiveSection('course')
    setCourseTabMap((prev) => ({ ...prev, [courseId]: 'chat' }))
    setPendingChatMessage(message)
    onCourseSelect(course)
  }

  function handleOverviewClick() {
    setActiveSection('course')
    onOverviewSelect()
  }

  function getActiveTab(courseId: number): CourseTab {
    return courseTabMap[courseId] ?? 'chat'
  }

  function setActiveTab(courseId: number, tab: CourseTab) {
    setCourseTabMap((prev) => ({ ...prev, [courseId]: tab }))
  }

  const isOverviewActive = overviewMode && activeSection === 'course'
  const showActiveOnlyBanner =
    selectedCourse?.enrollment_state === 'completed' &&
    ACTIVE_ONLY_SECTIONS.includes(activeSection)

  // ── Sidebar course item (reused for active & past) ──────────────────────────
  function renderCourseItem(course: Course, isPast = false) {
    const isSelected = activeSection === 'course' && selectedCourseId === course.id
    const isLoading = loadingCourseId === course.id
    const isFailed = failedCourses[course.id] === true
    const dot = getGradeDot(courseContext[course.id])

    if (isFailed) {
      return (
        <li key={course.id}>
          <button
            onClick={() => onRetryCourseFetch(course)}
            className="w-full text-left rounded-[var(--radius-md)] transition-colors"
            style={{ padding: '10px 12px' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)' }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = '' }}
          >
            <p className="font-semibold uppercase text-content-secondary truncate" style={{ fontSize: 12 }}>
              {course.course_code}
            </p>
            <p className="truncate" style={{ fontSize: 11, color: 'var(--color-warning)', marginTop: 2 }}>
              Failed to load — retry
            </p>
          </button>
        </li>
      )
    }

    return (
      <li key={course.id} style={isPast ? { opacity: 0.8 } : undefined}>
        <button
          onClick={() => handleCourseClick(course)}
          className="w-full text-left rounded-[var(--radius-md)]"
          style={
            isSelected
              ? { padding: '10px 9px', marginLeft: -3, paddingLeft: 9, borderLeft: '3px solid var(--accent-primary)', backgroundColor: 'var(--accent-soft)' }
              : { padding: '10px 12px', transition: 'background-color 0.12s ease' }
          }
          onMouseEnter={(e) => { if (!isSelected) (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)' }}
          onMouseLeave={(e) => { if (!isSelected) (e.currentTarget as HTMLElement).style.backgroundColor = '' }}
        >
          <div className="flex items-center justify-between gap-2">
            <p
              className="font-semibold uppercase truncate"
              style={{ fontSize: 12, color: isSelected ? 'var(--accent-primary)' : 'var(--text-secondary)' }}
            >
              {course.course_code}
            </p>
            <div className="shrink-0">
              {isLoading ? (
                <svg className="spinner-pulse text-content-muted" xmlns="http://www.w3.org/2000/svg" width="12" height="12" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : isPast ? (
                <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                  DONE
                </span>
              ) : (
                <span className="block rounded-full" style={{ width: 8, height: 8, backgroundColor: dot.hex }} title={dot.title} />
              )}
            </div>
          </div>
          <p className="text-content-primary truncate" style={{ fontSize: 13, marginTop: 2 }}>
            {course.name}
          </p>
        </button>
      </li>
    )
  }

  return (
    <div className="h-screen flex flex-col bg-surface-primary overflow-hidden">

      {/* ── Navbar ──────────────────────────────────────────────────────────── */}
      <nav
        className="sticky top-0 z-50 shrink-0 border-b border-surface-primary flex items-center justify-between"
        style={{
          height: 52,
          padding: '0 20px',
          backdropFilter: 'blur(12px)',
          backgroundColor: 'color-mix(in srgb, var(--bg-primary) 85%, transparent)',
        }}
      >
        {/* Left */}
        <div className="flex items-center" style={{ gap: 10 }}>
          <button
            onClick={onSidebarToggle}
            className="md:hidden p-1.5 rounded-md text-content-secondary hover:text-content-primary hover:bg-surface-card transition-colors"
            aria-label="Toggle sidebar"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <div
            className="flex items-center justify-center rounded-full shrink-0"
            style={{
              width: 28,
              height: 28,
              background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-hover))',
            }}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 20 20" fill="white" aria-hidden="true">
              <path d="M10.394 2.08a1 1 0 00-.788 0l-7 3a1 1 0 000 1.84L5.25 8.051a.999.999 0 01.356-.257l4-1.714a1 1 0 11.788 1.838L7.667 9.088l1.94.831a1 1 0 00.787 0l7-3a1 1 0 000-1.838l-7-3zM3.31 9.397L5 10.12v4.102a8.969 8.969 0 00-1.05-.174 1 1 0 01-.89-.89 11.115 11.115 0 01.25-3.762zM9.3 16.573A9.026 9.026 0 007 14.935v-3.957l1.818.78a3 3 0 002.364 0l5.508-2.361a11.026 11.026 0 01.25 3.762 1 1 0 01-.89.89 8.968 8.968 0 00-5.35 2.524 1 1 0 01-1.4 0zM6 18a1 1 0 001-1v-2.065a8.935 8.935 0 00-2-.712V17a1 1 0 001 1z" />
            </svg>
          </div>
          <span className="text-content-primary font-semibold" style={{ fontSize: 16 }}>Canvas Amigo</span>
        </div>

        {/* Right */}
        <div className="flex items-center" style={{ gap: 12 }}>
          {(isOverviewActive || (activeSection === 'course' && selectedCourse)) && (
            <span
              className="text-content-muted hidden sm:block"
              style={{ fontSize: 13, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {isOverviewActive ? 'All Courses' : selectedCourse!.name}
            </span>
          )}
          {(isOverviewActive || (activeSection === 'course' && selectedCourse)) && (
            <div className="hidden sm:block shrink-0 self-stretch flex items-center">
              <div className="w-px bg-surface-primary" style={{ height: 16, alignSelf: 'center' }} />
            </div>
          )}
          <ThemeToggle />
          <ReminderSettings profile={profile} courses={activeCourses} courseContext={courseContext} />
          {profile && (
            <span
              className="text-content-secondary hidden sm:block"
              style={{ fontSize: 13, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {profile.name}
            </span>
          )}
          {profile && (
            <div
              className="shrink-0 rounded-full flex items-center justify-center font-semibold text-white select-none"
              style={{
                width: 28,
                height: 28,
                background: 'var(--accent-primary)',
                fontSize: 12,
              }}
              title={profile.name}
            >
              {profile.name.trim().charAt(0).toUpperCase()}
            </div>
          )}
        </div>
      </nav>

      {/* ── Body ────────────────────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            className="sidebar-overlay fixed inset-x-0 bottom-0 bg-black/40 z-30 md:hidden"
            style={{ top: 52 }}
            onClick={onSidebarClose}
          />
        )}

        {/* ── Sidebar ─────────────────────────────────────────────────────── */}
        <aside
          className={[
            'flex flex-col shrink-0 bg-surface-sidebar border-r border-surface-primary',
            'fixed bottom-0 left-0 z-40',
            sidebarOpen ? 'translate-x-0' : '-translate-x-full',
            'md:static md:translate-x-0',
          ].join(' ')}
          style={{ width: 260, top: 52, transition: 'transform 0.25s ease-out' }}
        >
          {/* Top: title + search */}
          <div className="shrink-0 px-4 pt-4 pb-3">
            <h2
              className="font-medium text-content-muted uppercase"
              style={{ fontSize: 11, letterSpacing: '0.08em' }}
            >
              My Courses
            </h2>
            <div className="relative mt-3">
              <svg
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-content-muted pointer-events-none"
                xmlns="http://www.w3.org/2000/svg"
                width="13" height="13" fill="none" viewBox="0 0 24 24"
                stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search courses..."
                className="w-full bg-surface-tertiary text-content-primary placeholder:text-content-muted rounded-[var(--radius-md)] pl-8 pr-3 outline-none border-0"
                style={{ height: 34, fontSize: 13 }}
              />
            </div>
          </div>

          {/* All Courses overview */}
          <div className="shrink-0 px-2 pb-1">
            <button
              onClick={handleOverviewClick}
              className="w-full text-left rounded-[var(--radius-md)] flex items-center gap-2.5 transition-colors"
              style={
                isOverviewActive
                  ? { padding: '10px 9px', marginLeft: -3, paddingLeft: 9, borderLeft: '3px solid var(--accent-primary)', backgroundColor: 'var(--accent-soft)' }
                  : { padding: '10px 12px' }
              }
              onMouseEnter={(e) => { if (!isOverviewActive) (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)' }}
              onMouseLeave={(e) => { if (!isOverviewActive) (e.currentTarget as HTMLElement).style.backgroundColor = '' }}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg" width="15" height="15" fill="none" viewBox="0 0 24 24"
                stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                style={{ color: isOverviewActive ? 'var(--accent-primary)' : 'var(--text-muted)', flexShrink: 0 }}
              >
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
              <div className="min-w-0">
                <p className="font-semibold leading-tight" style={{ fontSize: 13, color: isOverviewActive ? 'var(--accent-primary)' : 'var(--text-primary)' }}>
                  All Courses
                </p>
                <p className="text-content-muted truncate" style={{ fontSize: 11, marginTop: 2 }}>
                  Cross-course overview
                </p>
              </div>
            </button>
          </div>

          <div className="mx-3 border-t border-surface-primary mb-1 shrink-0" />

          {/* Course list — scrollable area contains active + past */}
          <div className="flex-1 overflow-y-auto">

            {/* Active courses */}
            <ul className="px-2 py-1">
              {filteredActive.length === 0 && search && (
                <li className="px-3 py-2 text-center text-content-muted" style={{ fontSize: 12 }}>
                  No active courses match
                </li>
              )}
              {filteredActive.map((course) => renderCourseItem(course, false))}
            </ul>

            {/* Past Courses collapsible section */}
            {(pastCourses.length > 0 || (search && filteredPast.length > 0)) && (
              <>
                <div className="mx-3 border-t border-surface-primary my-1 shrink-0" />
                <div className="px-2">
                  <button
                    onClick={() => setPastCoursesOpen((o) => !o)}
                    className="w-full flex items-center gap-1.5 rounded-[var(--radius-md)] px-2 py-1.5 transition-colors"
                    style={{ color: 'var(--text-muted)' }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)' }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = '' }}
                  >
                    <svg
                      width="11" height="11" fill="none" viewBox="0 0 24 24"
                      stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"
                      style={{ transition: 'transform 0.18s ease', transform: pastCoursesOpen ? 'rotate(90deg)' : 'rotate(0deg)', flexShrink: 0 }}
                    >
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                    <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      Past Courses
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 'auto' }}>
                      {pastCourses.length}
                    </span>
                  </button>

                  {pastCoursesOpen && (
                    <div>
                      {pastTermGroups.length === 0 && search ? (
                        <p className="px-2 py-2 text-content-muted" style={{ fontSize: 12 }}>No past courses match</p>
                      ) : (
                        pastTermGroups.map((group) => (
                          <div key={group.key}>
                            <p
                              className="px-2 pt-2 pb-1 font-medium text-content-muted uppercase truncate"
                              style={{ fontSize: 10, letterSpacing: '0.07em' }}
                            >
                              {group.termName}
                            </p>
                            <ul>
                              {group.courses.map((course) => renderCourseItem(course, true))}
                            </ul>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* ── Bottom nav divider ─────────────────────────────────────────── */}
          <div className="mx-3 border-t border-surface-primary mt-1 shrink-0" />

          {/* Bottom nav: Calendar, To-Do, Analytics, Announcements */}
          <nav className="shrink-0 px-2 py-2">
            {BOTTOM_NAV.map((item) => {
              const isActive = activeSection === item.id
              const badge = item.id === 'announcements' && announcementsUnreadCount > 0
                ? announcementsUnreadCount
                : null
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveSection(item.id)}
                  className="w-full text-left rounded-[var(--radius-md)] flex items-center gap-2.5"
                  style={
                    isActive
                      ? { padding: '9px 9px', marginLeft: -3, paddingLeft: 9, borderLeft: '3px solid var(--accent-primary)', backgroundColor: 'var(--accent-soft)' }
                      : { padding: '9px 12px', transition: 'background-color 0.12s ease' }
                  }
                  onMouseEnter={(e) => { if (!isActive) (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)' }}
                  onMouseLeave={(e) => { if (!isActive) (e.currentTarget as HTMLElement).style.backgroundColor = '' }}
                >
                  <span style={{ color: isActive ? 'var(--accent-primary)' : 'var(--text-muted)', flexShrink: 0 }}>
                    {item.icon}
                  </span>
                  <span
                    className="font-medium"
                    style={{ fontSize: 13, color: isActive ? 'var(--accent-primary)' : 'var(--text-primary)', flex: 1 }}
                  >
                    {item.label}
                  </span>
                  {badge !== null && (
                    <span style={{
                      fontSize: 10, fontWeight: 700,
                      padding: '1px 5px', borderRadius: 99,
                      backgroundColor: '#ef4444', color: '#fff',
                      flexShrink: 0,
                    }}>
                      {badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          {/* Disconnect footer */}
          <div className="shrink-0 border-t border-surface-primary px-4 py-4">
            <div className="flex items-center justify-between">
              <span className="text-content-muted" style={{ fontSize: 12 }}>Canvas Amigo</span>
              <button
                onClick={onReconnect}
                className="text-content-muted hover:text-content-secondary transition-colors"
                style={{ fontSize: 12 }}
              >
                Disconnect →
              </button>
            </div>
          </div>
        </aside>

        {/* ── Main content ─────────────────────────────────────────────────── */}
        <main className="flex-1 overflow-hidden flex flex-col">

          {/* Banner: past course selected + active-only section */}
          {showActiveOnlyBanner && (
            <div
              className="shrink-0 flex items-center justify-center gap-2 px-4 py-2"
              style={{ backgroundColor: 'var(--bg-tertiary)', borderBottom: '1px solid var(--border-primary)' }}
            >
              <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                These views show current semester only
              </span>
            </div>
          )}

          {/* Global section views */}
          {activeSection === 'calendar' && (
            <CalendarView
              canvasUrl={canvasUrl}
              token={token}
              courses={activeCourses}
              onViewInChat={handleViewInChat}
            />
          )}
          {activeSection === 'todo' && (
            <TodoView
              courses={activeCourses}
              courseContext={activeContexts}
              onNavigateToCourseChat={handleOpenCourseChat}
            />
          )}
          {activeSection === 'analytics' && (
            <AnalyticsView
              courses={courses}
              courseContext={courseContext}
              canvasUrl={canvasUrl}
              token={token}
              loadingCourseId={loadingCourseId}
              onLoadCourseContext={onLoadCourseContext}
              onNavigateToCourse={(courseId) => {
                const course = courses.find((c) => c.id === courseId)
                if (course) handleCourseClick(course)
              }}
            />
          )}
          {activeSection === 'announcements' && (
            <AnnouncementsView
              courses={activeCourses}
              canvasUrl={canvasUrl}
              token={token}
              cache={announcementsCache}
              onCacheUpdate={setAnnouncementsCache}
            />
          )}

          {/* Course views */}
          {activeSection === 'course' && (
            <>
              {selectedCourseId === null && !overviewMode && (
                <div className="flex-1 flex items-center justify-center">
                  <p className="text-content-muted" style={{ fontSize: 13 }}>Select a course to start chatting</p>
                </div>
              )}

              {isLoadingSelected && (
                <div className="flex-1 flex flex-col items-center justify-center gap-3">
                  <Spinner />
                  <p className="text-content-secondary" style={{ fontSize: 13 }}>Loading course data...</p>
                </div>
              )}

              {overviewMode && loadingOverview && (
                <div className="flex-1 flex flex-col items-center justify-center gap-3">
                  <Spinner />
                  <p className="text-content-secondary" style={{ fontSize: 13 }}>Loading all courses...</p>
                </div>
              )}

              {overviewMode && !loadingOverview && (
                <ChatInterface
                  key="overview"
                  isOverview
                  allCourses={activeCourses}
                  allContexts={activeContexts}
                  onRefresh={onRefresh}
                  canvasUrl={canvasUrl}
                  token={token}
                />
              )}

              {showChat && (
                <ChatInterface
                  key={selectedCourse.id}
                  course={selectedCourse}
                  context={selectedContext}
                  onRefresh={onRefresh}
                  activeTab={getActiveTab(selectedCourse.id)}
                  onTabChange={(tab) => setActiveTab(selectedCourse.id, tab)}
                  canvasUrl={canvasUrl}
                  token={token}
                  initialMessage={pendingChatMessage}
                  onInitialMessageConsumed={() => setPendingChatMessage(null)}
                />
              )}
            </>
          )}

        </main>
      </div>

      {/* ── Session expired overlay ──────────────────────────────────────── */}
      {sessionExpired && (
        <div className="fixed inset-0 z-50 bg-surface-primary/95 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-card border border-surface-primary rounded-2xl p-8 max-w-sm w-full text-center shadow-theme-md">
            <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} style={{ color: 'var(--color-error)' }}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-content-primary font-semibold text-lg">Session expired</h2>
            <p className="text-content-secondary mt-2 leading-relaxed" style={{ fontSize: 13 }}>
              Your Canvas session has expired. Please reconnect to continue.
            </p>
            <button
              onClick={onReconnect}
              className="mt-6 w-full bg-accent hover:bg-accent-hover text-white font-medium rounded-lg transition-colors"
              style={{ fontSize: 14, padding: '10px 0' }}
            >
              Reconnect to Canvas
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
