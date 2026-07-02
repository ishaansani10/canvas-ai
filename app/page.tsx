'use client'

import { useRef, useState } from 'react'
import Dashboard from './components/Dashboard'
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
      setCourses(connectData)

      if (profileRes.ok) {
        const profileData = await profileRes.json()
        setProfile(profileData)
      }
    } catch (e) {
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
      />
    )
  }

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center px-4 py-16">
      <div className="w-full max-w-md text-center mb-10">
        <h1 className="text-5xl font-bold text-white tracking-tight">Canvas AI</h1>
        <p className="text-zinc-400 mt-3 text-xl">Your AI-powered study assistant</p>
        <p className="text-zinc-500 mt-4 text-sm leading-relaxed">
          Connect your Canvas account to get instant answers about assignments, grades, and coursework
        </p>
      </div>

      <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-8">
        <div className="mb-5">
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">
            Canvas URL
          </label>
          <input
            type="text"
            value={canvasUrl}
            onChange={(e) => setCanvasUrl(e.target.value)}
            placeholder="gatech.instructure.com"
            disabled={loading}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3.5 py-2.5 text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 transition-colors"
          />
        </div>

        <div className="mb-7">
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">
            Personal Access Token
          </label>
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste your Canvas token here"
            disabled={loading}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3.5 py-2.5 text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 transition-colors"
          />
          <p className="text-zinc-500 text-xs mt-2">
            Generate this from Canvas &rarr; Settings &rarr; New Access Token
          </p>
        </div>

        <button
          onClick={handleConnect}
          disabled={loading}
          className={[
            'w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:cursor-not-allowed text-white font-medium py-2.5 rounded-lg transition-all flex items-center justify-center gap-2 text-sm',
            canvasUrl.trim() && token.trim() && !loading
              ? 'animate-pulse ring-2 ring-blue-500/40 ring-offset-2 ring-offset-zinc-900'
              : '',
          ].join(' ')}
        >
          {loading ? (
            <>
              <svg
                className="animate-spin h-4 w-4 text-white"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Connecting...
            </>
          ) : (
            'Connect to Canvas'
          )}
        </button>

        {error && (
          <p className="mt-4 text-red-400 text-sm text-center">{error}</p>
        )}
      </div>
    </div>
  )
}
