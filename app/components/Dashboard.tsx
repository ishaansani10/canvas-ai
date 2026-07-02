'use client'

import ChatInterface, { type Message } from './ChatInterface'

type Course = { id: number; name: string; course_code: string }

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

type Props = {
  courses: Course[]
  profile: Profile | null
  selectedCourseId: number | null
  loadingCourseId: number | null
  courseContext: Record<number, CourseContext>
  sidebarOpen: boolean
  onCourseSelect: (course: Course) => void
  onSidebarToggle: () => void
  onSidebarClose: () => void
  onRefresh: () => void
  chatHistory: Record<number, Message[]>
  onHistoryUpdate: (courseId: number, messages: Message[]) => void
  sessionExpired: boolean
  failedCourses: Record<number, boolean>
  onReconnect: () => void
  onRetryCourseFetch: (course: Course) => void
  overviewMode: boolean
  loadingOverview: boolean
  overviewHistory: Message[]
  onOverviewSelect: () => void
  onOverviewHistoryUpdate: (messages: Message[]) => void
}

function getGradeDot(context: CourseContext | undefined): { color: string; title: string } {
  if (!context) return { color: 'bg-zinc-600', title: 'No grade data' }
  const entry = Array.isArray(context.enrollment) ? context.enrollment[0] : context.enrollment
  if (!entry || typeof entry !== 'object') return { color: 'bg-zinc-600', title: 'No grade data' }
  const grades = (entry as Record<string, unknown>).grades
  if (!grades || typeof grades !== 'object') return { color: 'bg-zinc-600', title: 'No grade data' }
  const score = (grades as Record<string, unknown>).current_score
  if (typeof score !== 'number') return { color: 'bg-zinc-600', title: 'No grade data' }
  if (score >= 80) return { color: 'bg-green-500', title: `${score}% — B or above` }
  if (score >= 70) return { color: 'bg-yellow-500', title: `${score}% — C` }
  return { color: 'bg-red-500', title: `${score}% — D or below` }
}

function GraduationCapIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path d="M10.394 2.08a1 1 0 00-.788 0l-7 3a1 1 0 000 1.84L5.25 8.051a.999.999 0 01.356-.257l4-1.714a1 1 0 11.788 1.838L7.667 9.088l1.94.831a1 1 0 00.787 0l7-3a1 1 0 000-1.838l-7-3zM3.31 9.397L5 10.12v4.102a8.969 8.969 0 00-1.05-.174 1 1 0 01-.89-.89 11.115 11.115 0 01.25-3.762zM9.3 16.573A9.026 9.026 0 007 14.935v-3.957l1.818.78a3 3 0 002.364 0l5.508-2.361a11.026 11.026 0 01.25 3.762 1 1 0 01-.89.89 8.968 8.968 0 00-5.35 2.524 1 1 0 01-1.4 0zM6 18a1 1 0 001-1v-2.065a8.935 8.935 0 00-2-.712V17a1 1 0 001 1z" />
    </svg>
  )
}

function Spinner() {
  return (
    <svg
      className="animate-spin h-5 w-5 text-zinc-400"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  )
}

export default function Dashboard({
  courses,
  profile,
  selectedCourseId,
  loadingCourseId,
  courseContext,
  sidebarOpen,
  onCourseSelect,
  onSidebarToggle,
  onSidebarClose,
  onRefresh,
  chatHistory,
  onHistoryUpdate,
  sessionExpired,
  failedCourses,
  onReconnect,
  onRetryCourseFetch,
  overviewMode,
  loadingOverview,
  overviewHistory,
  onOverviewSelect,
  onOverviewHistoryUpdate,
}: Props) {
  const isLoadingSelected = selectedCourseId !== null && loadingCourseId === selectedCourseId
  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? null
  const selectedContext = selectedCourseId !== null ? courseContext[selectedCourseId] : undefined
  const showChat = selectedCourse !== null && selectedContext !== undefined && !isLoadingSelected

  return (
    <div className="h-screen flex flex-col bg-zinc-950 overflow-hidden">

      {/* Navbar */}
      <nav className="sticky top-0 z-50 h-14 shrink-0 border-b border-zinc-800 bg-zinc-950 flex items-center justify-between px-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onSidebarToggle}
            className="md:hidden p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            aria-label="Toggle sidebar"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <span className="text-blue-400"><GraduationCapIcon /></span>
          <span className="text-white font-bold text-lg tracking-tight">Canvas AI</span>
        </div>
        {profile && (
          <span className="text-zinc-400 text-sm">{profile.name}</span>
        )}
      </nav>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">

        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            className="fixed top-14 inset-x-0 bottom-0 bg-black/50 z-30 md:hidden"
            onClick={onSidebarClose}
          />
        )}

        {/* Sidebar */}
        <aside
          className={[
            'flex flex-col w-64 shrink-0 bg-zinc-950 border-r border-zinc-800 overflow-y-auto',
            'fixed top-14 bottom-0 left-0 z-40 transition-transform duration-200',
            sidebarOpen ? 'translate-x-0' : '-translate-x-full',
            'md:static md:top-auto md:bottom-auto md:left-auto md:z-auto md:translate-x-0',
          ].join(' ')}
        >
          <div className="px-4 py-3 border-b border-zinc-800 shrink-0">
            <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">My Courses</h2>
          </div>

          {/* All Courses Overview option */}
          <div className="px-2 pt-2 pb-1">
            <button
              onClick={onOverviewSelect}
              className={[
                'w-full text-left px-3 py-2.5 rounded-lg transition-all duration-150 flex items-center gap-2.5',
                overviewMode
                  ? 'bg-indigo-500/10 text-indigo-300 border border-indigo-500/20'
                  : 'text-zinc-300 hover:bg-zinc-800/50 hover:translate-x-0.5',
              ].join(' ')}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 shrink-0 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
              <div className="min-w-0">
                <p className="font-semibold text-sm leading-tight">All Courses</p>
                <p className="text-xs text-zinc-500 mt-0.5">Cross-course overview</p>
              </div>
            </button>
          </div>
          <div className="mx-3 border-b border-zinc-800 mb-1" />

          <ul className="flex-1 overflow-y-auto py-2">
            {courses.map((course) => {
              const isSelected = selectedCourseId === course.id
              const isLoading = loadingCourseId === course.id
              const isFailed = failedCourses[course.id] === true
              const dot = getGradeDot(courseContext[course.id])

              if (isFailed) {
                return (
                  <li key={course.id} className="px-2">
                    <button
                      onClick={() => onRetryCourseFetch(course)}
                      className="w-full text-left px-3 py-2.5 rounded-lg transition-all duration-150 hover:bg-zinc-800/50 hover:translate-x-0.5"
                    >
                      <p className="font-semibold text-sm leading-tight text-zinc-300">{course.course_code}</p>
                      <p className="text-xs text-amber-500 mt-0.5">Failed to load — retry</p>
                    </button>
                  </li>
                )
              }

              return (
                <li key={course.id} className="px-2">
                  <button
                    onClick={() => onCourseSelect(course)}
                    className={[
                      'w-full text-left px-3 py-2.5 rounded-lg transition-all duration-150',
                      isSelected
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-300 hover:bg-zinc-800/50 hover:translate-x-0.5',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm leading-tight truncate">{course.course_code}</p>
                      <div className="shrink-0 flex items-center gap-1.5">
                        {isLoading
                          ? <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                          : <span className={`w-2 h-2 rounded-full ${dot.color}`} title={dot.title} />
                        }
                      </div>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5 truncate">{course.name}</p>
                  </button>
                </li>
              )
            })}
          </ul>
        </aside>

        {/* Main content */}
        <main className="flex-1 overflow-hidden flex flex-col">
          {selectedCourseId === null && !overviewMode && (
            <div className="flex-1 flex items-center justify-center">
              <p className="text-zinc-500 text-sm">Select a course to start chatting</p>
            </div>
          )}

          {isLoadingSelected && (
            <div className="flex-1 flex flex-col items-center justify-center gap-3">
              <Spinner />
              <p className="text-zinc-400 text-sm">Loading course data...</p>
            </div>
          )}

          {overviewMode && loadingOverview && (
            <div className="flex-1 flex flex-col items-center justify-center gap-3">
              <Spinner />
              <p className="text-zinc-400 text-sm">Loading all courses...</p>
            </div>
          )}

          {overviewMode && !loadingOverview && (
            <ChatInterface
              key="overview"
              isOverview
              allCourses={courses}
              allContexts={courseContext}
              onRefresh={onRefresh}
              initialMessages={overviewHistory}
              onHistoryUpdate={onOverviewHistoryUpdate}
            />
          )}

          {showChat && (
            <ChatInterface
              key={selectedCourse.id}
              course={selectedCourse}
              context={selectedContext}
              onRefresh={onRefresh}
              initialMessages={chatHistory[selectedCourse.id] ?? []}
              onHistoryUpdate={(msgs) => onHistoryUpdate(selectedCourse.id, msgs)}
            />
          )}
        </main>

      </div>

      {/* Session expired overlay */}
      {sessionExpired && (
        <div className="fixed inset-0 z-50 bg-zinc-950/95 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 max-w-sm w-full text-center">
            <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-white font-semibold text-lg">Session expired</h2>
            <p className="text-zinc-400 text-sm mt-2 leading-relaxed">
              Your Canvas session has expired. Please reconnect to continue.
            </p>
            <button
              onClick={onReconnect}
              className="mt-6 w-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-2.5 rounded-lg transition-colors"
            >
              Reconnect to Canvas
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
