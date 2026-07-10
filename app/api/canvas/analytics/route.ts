type RawSubmission = {
  score?: number | null
  workflow_state?: string | null
  submitted_at?: string | null
  late?: boolean | null
  graded_at?: string | null
}

type RawAssignment = {
  id?: number
  name?: string
  due_at?: string | null
  points_possible?: number | null
  submission?: RawSubmission | null
  submission_types?: string[]
  omit_from_final_grade?: boolean
}

type CourseInput = { id: number; name: string; course_code: string }

export type GradeTrendPoint = { date: string; grade: number }

export type AssignmentGroupStat = { name: string; averageScore: number; count: number }

export type CourseAnalytics = {
  courseId: number
  courseName: string
  courseCode: string
  currentGradePercent: number | null
  currentGrade: string | null
  assignmentCount: number
  gradedCount: number
  missingCount: number
  submittedCount: number
  dueThisWeek: number
  averageScorePercent: number | null
  gradeTrend: GradeTrendPoint[]
  assignmentGroups: AssignmentGroupStat[]
}

const SUBMISSION_TYPE_LABELS: Record<string, string> = {
  online_quiz: 'Quizzes',
  online_text_entry: 'Written',
  online_upload: 'File Upload',
  discussion_topic: 'Discussions',
  media_recording: 'Media',
  none: 'Ungraded',
  not_graded: 'Ungraded',
  on_paper: 'In Person',
  external_tool: 'External Tool',
}

function submissionTypeLabel(types: string[] | undefined): string {
  if (!types || types.length === 0) return 'Other'
  return SUBMISSION_TYPE_LABELS[types[0]] ?? 'Other'
}

function isSubmitted(sub: RawSubmission | null | undefined): boolean {
  if (!sub) return false
  const ws = sub.workflow_state
  return ws === 'submitted' || ws === 'graded' || ws === 'pending_review' || sub.submitted_at != null
}

function isGraded(sub: RawSubmission | null | undefined): boolean {
  return sub?.score != null && sub.score !== undefined
}

function computeCourseAnalytics(
  course: CourseInput,
  rawAssignments: unknown,
  rawEnrollment: unknown,
): CourseAnalytics {
  const assignments: RawAssignment[] = Array.isArray(rawAssignments)
    ? (rawAssignments as RawAssignment[]).filter((a) => !a.omit_from_final_grade)
    : []

  // Extract current grade from enrollment — use Canvas values directly, never compute
  let currentGradePercent: number | null = null
  let currentGrade: string | null = null
  if (Array.isArray(rawEnrollment) && rawEnrollment.length > 0) {
    const entry = rawEnrollment[0] as Record<string, unknown>
    const grades = entry.grades as Record<string, unknown> | null | undefined
    if (grades) {
      if (typeof grades.current_score === 'number') currentGradePercent = grades.current_score
      if (typeof grades.current_grade === 'string') currentGrade = grades.current_grade
    }
  }

  const now = new Date()
  const weekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)

  let gradedCount = 0
  let missingCount = 0
  let submittedCount = 0
  let dueThisWeek = 0

  const scoredPoints: { score: number; possible: number; dueAt: string }[] = []
  const groupAccum: Record<string, { total: number; count: number }> = {}

  for (const a of assignments) {
    const sub = a.submission
    const dueDate = a.due_at ? new Date(a.due_at) : null
    const possible = a.points_possible ?? 0

    if (isGraded(sub)) {
      gradedCount++
      if (possible > 0 && sub!.score != null) {
        scoredPoints.push({ score: sub!.score, possible, dueAt: a.due_at ?? '' })
        const groupName = submissionTypeLabel(a.submission_types)
        if (!groupAccum[groupName]) groupAccum[groupName] = { total: 0, count: 0 }
        groupAccum[groupName].total += (sub!.score / possible) * 100
        groupAccum[groupName].count++
      }
    }

    if (isSubmitted(sub)) {
      submittedCount++
    } else if (dueDate && dueDate < now) {
      missingCount++
    }

    if (dueDate && dueDate >= now && dueDate < weekFromNow && !isSubmitted(sub)) {
      dueThisWeek++
    }
  }

  const averageScorePercent =
    scoredPoints.length > 0
      ? scoredPoints.reduce((s, p) => s + (p.score / p.possible) * 100, 0) / scoredPoints.length
      : null

  // Build grade trend: running cumulative average sorted by due date
  const gradedWithDates = scoredPoints
    .filter((p) => p.dueAt)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))

  const gradeTrend: GradeTrendPoint[] = []
  let runningSum = 0
  for (let i = 0; i < gradedWithDates.length; i++) {
    runningSum += (gradedWithDates[i].score / gradedWithDates[i].possible) * 100
    gradeTrend.push({
      date: gradedWithDates[i].dueAt,
      grade: Math.round((runningSum / (i + 1)) * 10) / 10,
    })
  }

  const assignmentGroups: AssignmentGroupStat[] = Object.entries(groupAccum)
    .map(([name, { total, count }]) => ({
      name,
      averageScore: Math.round((total / count) * 10) / 10,
      count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  return {
    courseId: course.id,
    courseName: course.name,
    courseCode: course.course_code,
    currentGradePercent,
    currentGrade,
    assignmentCount: assignments.length,
    gradedCount,
    missingCount,
    submittedCount,
    dueThisWeek,
    averageScorePercent,
    gradeTrend,
    assignmentGroups,
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      courses: CourseInput[]
      courseContexts: Record<string, { assignments?: unknown; enrollment?: unknown } | null>
    }

    const { courses, courseContexts } = body

    const analytics: CourseAnalytics[] = courses.map((course) => {
      const ctx = courseContexts[String(course.id)]
      if (!ctx) {
        return {
          courseId: course.id,
          courseName: course.name,
          courseCode: course.course_code,
          currentGradePercent: null,
          currentGrade: null,
          assignmentCount: 0,
          gradedCount: 0,
          missingCount: 0,
          submittedCount: 0,
          dueThisWeek: 0,
          averageScorePercent: null,
          gradeTrend: [],
          assignmentGroups: [],
        }
      }
      return computeCourseAnalytics(course, ctx.assignments, ctx.enrollment)
    })

    return Response.json(analytics)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal error'
    return Response.json({ error: message }, { status: 500 })
  }
}
