const COURSE_COLORS = ['#7c3aed', '#2563eb', '#059669', '#d97706', '#dc2626', '#0891b2', '#9333ea']

interface CalendarEvent {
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

export async function POST(request: Request) {
  let canvasUrl: string, token: string, courses: unknown[]
  try {
    const body = await request.json()
    canvasUrl = body.canvasUrl
    token = body.token
    courses = body.courses ?? []
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  if (!canvasUrl || !token) {
    return Response.json({ error: 'canvasUrl and token are required' }, { status: 400 })
  }

  const base = `https://${canvasUrl}/api/v1`
  const headers = { Authorization: `Bearer ${token}` }

  const courseColorMap: Record<number, string> = {}
  ;(courses as { id: number }[]).forEach((c, i) => {
    courseColorMap[c.id] = COURSE_COLORS[i % COURSE_COLORS.length]
  })

  const [assignmentResults, upcomingEvents] = await Promise.all([
    Promise.all(
      (courses as { id: number; name: string }[]).map((course) =>
        fetch(`${base}/courses/${course.id}/assignments?per_page=100&include[]=submission`, { headers })
          .then((r) => (r.ok ? r.json() : []))
          .then((assignments: unknown[]) => ({ course, assignments }))
          .catch(() => ({ course, assignments: [] as unknown[] }))
      )
    ),
    fetch(`${base}/users/self/upcoming_events?per_page=50`, { headers })
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
  ])

  const events: CalendarEvent[] = []

  for (const { course, assignments } of assignmentResults) {
    for (const raw of assignments as Record<string, unknown>[]) {
      if (!raw.due_at) continue
      const sub = raw.submission as Record<string, unknown> | null | undefined
      let submissionStatus: CalendarEvent['submissionStatus'] = null
      if (sub) {
        if (sub.graded_at) submissionStatus = 'graded'
        else if (sub.submitted_at) submissionStatus = sub.late ? 'late' : 'submitted'
        else submissionStatus = 'unsubmitted'
      }
      events.push({
        id: `assignment-${raw.id}`,
        title: raw.name as string,
        courseId: course.id,
        courseName: course.name,
        courseColor: courseColorMap[course.id],
        type: 'assignment',
        dueDate: raw.due_at as string,
        submissionStatus,
        pointsPossible: typeof raw.points_possible === 'number' ? raw.points_possible : null,
        url: (raw.html_url as string) ?? null,
      })
    }
  }

  for (const raw of upcomingEvents as Record<string, unknown>[]) {
    const contextCode = raw.context_code as string | undefined
    const courseId = contextCode?.startsWith('course_')
      ? parseInt(contextCode.replace('course_', ''), 10)
      : null
    const course = courseId
      ? (courses as { id: number; name: string }[]).find((c) => c.id === courseId)
      : null
    events.push({
      id: `event-${raw.id}`,
      title: raw.title as string,
      courseId,
      courseName: (course?.name ?? raw.context_name ?? 'Canvas') as string,
      courseColor: courseId && courseColorMap[courseId] ? courseColorMap[courseId] : '#6b7280',
      type: 'event',
      dueDate: (raw.start_at ?? null) as string | null,
      submissionStatus: null,
      pointsPossible: null,
      url: (raw.html_url ?? null) as string | null,
    })
  }

  events.sort((a, b) => {
    if (!a.dueDate) return 1
    if (!b.dueDate) return -1
    return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
  })

  return Response.json({ events })
}
