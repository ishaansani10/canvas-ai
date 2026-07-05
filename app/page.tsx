'use client'

import { useRef, useState } from 'react'
import Dashboard from './components/Dashboard'
import ThemeToggle from './components/ThemeToggle'
import type { Message } from './components/ChatInterface'

type Course = {
  id: number
  name: string
  course_code: string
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
}

export default function Home() {
  const [canvasUrl, setCanvasUrl] = useState('')
  const [token, setToken] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [courses, setCourses] = useState<Course[] | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [courseContext, setCourseContext] = useState<Record<number, CourseContext>>({})
  const courseContextCacheRef = useRef<Record<number, CourseContext>>({})
  const [loadingCourseId, setLoadingCourseId] = useState<number | null>(null)
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [chatHistory, setChatHistory] = useState<Record<number, Message[]>>({})
  const [overviewMode, setOverviewMode] = useState(false)
  const [loadingOverview, setLoadingOverview] = useState(false)
  const [overviewHistory, setOverviewHistory] = useState<Message[]>([])
  const [sessionExpired, setSessionExpired] = useState(false)
  const [failedCourses, setFailedCourses] = useState<Record<number, boolean>>({})
  const [landingExiting, setLandingExiting] = useState(false)
  const pendingCoursesRef = useRef<Course[] | null>(null)
  const pendingProfileRef = useRef<Profile | null>(null)

  const handleHistoryUpdate = (courseId: number, messages: Message[]) => {
    setChatHistory((prev) => ({ ...prev, [courseId]: messages }))
  }

  const handleReconnect = () => {
    setCourses(null)
    setProfile(null)
    setCourseContext({})
    courseContextCacheRef.current = {}
    setChatHistory({})
    setSessionExpired(false)
    setFailedCourses({})
    setSelectedCourseId(null)
    setLoadingCourseId(null)
    setSidebarOpen(false)
    setError('')
    setOverviewMode(false)
    setLoadingOverview(false)
    setOverviewHistory([])
    setLandingExiting(false)
    pendingCoursesRef.current = null
    pendingProfileRef.current = null
  }

  const handleConnect = async () => {
    setError('')
    setLoading(true)
    try {
      const [connectRes, profileRes] = await Promise.all([
        fetch('/api/canvas/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ canvasUrl, token }),
        }),
        fetch('/api/canvas/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ canvasUrl, token }),
        }),
      ])

      const connectData = await connectRes.json()
      if (!connectRes.ok) {
        throw new Error(connectData.error)
      }
      pendingCoursesRef.current = connectData

      if (profileRes.ok) {
        const profileData = await profileRes.json()
        pendingProfileRef.current = profileData
      }

      // Fade out landing, then mount dashboard
      setLandingExiting(true)
      setTimeout(() => {
        setCourses(pendingCoursesRef.current!)
        if (pendingProfileRef.current) setProfile(pendingProfileRef.current)
      }, 200)
    } catch (e) {
      setLandingExiting(false)
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const fetchCourseContext = async (courseId: number) => {
    setLoadingCourseId(courseId)
    setFailedCourses((prev) => ({ ...prev, [courseId]: false }))
    try {
      const res = await fetch('/api/canvas/course-context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canvasUrl, token, courseId }),
      })
      if (!res.ok) {
        if (res.status === 401) {
          setSessionExpired(true)
          return
        }
        throw new Error(`HTTP ${res.status}`)
      }
      const data = await res.json()
      courseContextCacheRef.current[courseId] = data
      setCourseContext((prev) => ({ ...prev, [courseId]: data }))
    } catch {
      setFailedCourses((prev) => ({ ...prev, [courseId]: true }))
    } finally {
      setLoadingCourseId(null)
    }
  }

  const handleCourseSelect = async (course: Course) => {
    setOverviewMode(false)
    setSelectedCourseId(course.id)
    setSidebarOpen(false)
    if (courseContextCacheRef.current[course.id] === undefined) {
      await fetchCourseContext(course.id)
    }
  }

  const handleRefreshCourse = async () => {
    if (overviewMode) {
      if (!courses) return
      courseContextCacheRef.current = {}
      setCourseContext({})
      setLoadingOverview(true)
      try {
        await Promise.all(courses.map((c) => fetchCourseContext(c.id)))
      } finally {
        setLoadingOverview(false)
      }
      return
    }
    if (selectedCourseId === null) return
    const courseId = selectedCourseId
    delete courseContextCacheRef.current[courseId]
    setCourseContext((prev) => {
      const next = { ...prev }
      delete next[courseId]
      return next
    })
    await fetchCourseContext(courseId)
  }

  const handleOverviewSelect = async () => {
    setOverviewMode(true)
    setSelectedCourseId(null)
    setSidebarOpen(false)

    const missingIds = (courses ?? [])
      .map((c) => c.id)
      .filter((id) => courseContextCacheRef.current[id] === undefined)

    if (missingIds.length > 0) {
      setLoadingOverview(true)
      try {
        await Promise.all(missingIds.map((id) => fetchCourseContext(id)))
      } finally {
        setLoadingOverview(false)
      }
    }
  }

  if (courses !== null) {
    return (
      <div className="dashboard-enter">
      <Dashboard
        courses={courses}
        profile={profile}
        selectedCourseId={selectedCourseId}
        loadingCourseId={loadingCourseId}
        courseContext={courseContext}
        sidebarOpen={sidebarOpen}
        onCourseSelect={handleCourseSelect}
        onSidebarToggle={() => setSidebarOpen((o) => !o)}
        onSidebarClose={() => setSidebarOpen(false)}
        onRefresh={handleRefreshCourse}
        chatHistory={chatHistory}
        onHistoryUpdate={handleHistoryUpdate}
        sessionExpired={sessionExpired}
        failedCourses={failedCourses}
        onReconnect={handleReconnect}
        onRetryCourseFetch={handleCourseSelect}
        overviewMode={overviewMode}
        loadingOverview={loadingOverview}
        overviewHistory={overviewHistory}
        onOverviewSelect={handleOverviewSelect}
        onOverviewHistoryUpdate={(msgs) => setOverviewHistory(msgs)}
        canvasUrl={canvasUrl}
        token={token}
      />
      </div>
    )
  }

  return (
    <div
      className={`min-h-screen flex flex-col items-center justify-center px-4 py-12${landingExiting ? ' landing-exit' : ''}`}
      style={{ background: 'var(--bg-gradient)' }}
    >
      {/* Fixed theme toggle */}
      <div className="fixed top-4 right-4 z-50">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-[420px]">

        {/* Logo area */}
        <div className="flex flex-col items-center mb-8">
          <div
            className="flex items-center justify-center rounded-full mb-4"
            style={{
              width: 64,
              height: 64,
              background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-hover))',
              boxShadow: 'var(--shadow-accent)',
            }}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 20 20" fill="white" aria-hidden="true">
              <path d="M10.394 2.08a1 1 0 00-.788 0l-7 3a1 1 0 000 1.84L5.25 8.051a.999.999 0 01.356-.257l4-1.714a1 1 0 11.788 1.838L7.667 9.088l1.94.831a1 1 0 00.787 0l7-3a1 1 0 000-1.838l-7-3zM3.31 9.397L5 10.12v4.102a8.969 8.969 0 00-1.05-.174 1 1 0 01-.89-.89 11.115 11.115 0 01.25-3.762zM9.3 16.573A9.026 9.026 0 007 14.935v-3.957l1.818.78a3 3 0 002.364 0l5.508-2.361a11.026 11.026 0 01.25 3.762 1 1 0 01-.89.89 8.968 8.968 0 00-5.35 2.524 1 1 0 01-1.4 0zM6 18a1 1 0 001-1v-2.065a8.935 8.935 0 00-2-.712V17a1 1 0 001 1z" />
            </svg>
          </div>
          <h1 className="text-[32px] font-semibold text-content-primary tracking-tight leading-none">
            Canvas AI
          </h1>
          <p className="text-[16px] text-content-secondary mt-2">
            Your intelligent study assistant
          </p>
        </div>

        {/* Card */}
        <div
          className="w-full bg-surface-card border border-surface-primary"
          style={{
            borderRadius: 'var(--radius-xl)',
            padding: '32px',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <p className="text-[11px] font-semibold uppercase tracking-widest text-content-muted mb-5">
            Connect your Canvas account
          </p>

          {/* Canvas URL */}
          <div className="mb-4">
            <label className="block text-[13px] text-content-secondary mb-1.5">
              Canvas URL
            </label>
            <div
              className="input-landing flex items-center gap-2 px-3"
              style={{
                paddingTop: 11,
                paddingBottom: 11,
                ...(loading ? { opacity: 0.5, pointerEvents: 'none' as const } : {}),
              }}
            >
              {/* Globe icon */}
              <svg className="shrink-0 text-content-muted" xmlns="http://www.w3.org/2000/svg" width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="2" y1="12" x2="22" y2="12" />
                <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
              </svg>
              <span className="shrink-0 text-[13px] text-content-muted select-none">https://</span>
              <input
                type="text"
                value={canvasUrl}
                onChange={(e) => setCanvasUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
                placeholder="gatech.instructure.com"
                className="flex-1 bg-transparent text-[14px] text-content-primary placeholder:text-content-muted outline-none min-w-0"
              />
            </div>
          </div>

          {/* Access Token */}
          <div className="mb-1.5">
            <label className="block text-[13px] text-content-secondary mb-1.5">
              Personal Access Token
            </label>
            <div
              className="input-landing flex items-center gap-2 px-3"
              style={{
                paddingTop: 11,
                paddingBottom: 11,
                ...(loading ? { opacity: 0.5, pointerEvents: 'none' as const } : {}),
              }}
            >
              {/* Key icon */}
              <svg className="shrink-0 text-content-muted" xmlns="http://www.w3.org/2000/svg" width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                <circle cx="7.5" cy="15.5" r="5.5" />
                <path d="M21 2l-9.6 9.6M15.5 7.5L19 4M17 6l2-2" />
              </svg>
              <input
                type={showPassword ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
                placeholder="Paste your token here"
                className="flex-1 bg-transparent text-[14px] text-content-primary placeholder:text-content-muted outline-none min-w-0"
              />
              {/* Eye toggle */}
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                className="shrink-0 text-content-muted hover:text-content-secondary transition-colors p-0.5"
                aria-label={showPassword ? 'Hide token' : 'Show token'}
              >
                {showPassword ? (
                  /* Eye-off */
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  /* Eye */
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>
          <p className="text-[12px] text-content-muted mb-6">
            Canvas → Account → Settings → New Access Token
          </p>

          {/* Connect button */}
          <button
            onClick={handleConnect}
            disabled={loading}
            className="btn-connect"
          >
            {loading && (
              <svg className="animate-spin" xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            )}
            {loading ? 'Connecting…' : 'Connect to Canvas'}
          </button>

          {/* Error */}
          {error && (
            <div key={error} className="animate-fade-in flex items-start gap-2 mt-3">
              <svg className="shrink-0 mt-0.5 text-red-500" xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <span className="text-[13px] text-red-500 leading-snug">{error}</span>
            </div>
          )}

          {/* Footer */}
          <div className="border-t border-surface-primary mt-6 pt-5">
            <p className="text-[12px] text-content-muted text-center leading-relaxed">
              Your token is never stored. It lives only in your browser session.
            </p>
          </div>
        </div>

      </div>
    </div>
  )
}
