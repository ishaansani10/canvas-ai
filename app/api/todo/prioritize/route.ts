import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic()

export type Priority = 'urgent' | 'high' | 'medium' | 'low'

export type AssignmentInput = {
  id: number
  name: string
  due_at: string | null
  points_possible: number | null
  submission_types: string[]
  courseId: number
  courseName: string
  courseCode: string
  courseGradePercent: number | null
}

export type PrioritizedMeta = {
  assignmentId: string
  priority: Priority
  reason: string
  suggestedTimeToComplete: string
  bestTimeToStart: 'Today' | 'Tomorrow' | 'This week' | 'Next week'
}

export type PrioritizedItem = AssignmentInput & PrioritizedMeta & {
  daysUntilDue: number | null
}

type ClaudeResponse = {
  prioritized: PrioritizedMeta[]
  insight: string
}

const SUBMISSION_TYPE_LABELS: Record<string, string> = {
  online_quiz: 'Quiz',
  online_text_entry: 'Written submission',
  online_upload: 'File upload',
  discussion_topic: 'Discussion',
  media_recording: 'Media recording',
  on_paper: 'In-person',
  external_tool: 'External tool',
  none: 'No submission',
}

function typeLabel(types: string[]): string {
  if (!types || types.length === 0) return 'Assignment'
  return SUBMISSION_TYPE_LABELS[types[0]] ?? 'Assignment'
}

function isMajorAssignment(name: string, types: string[]): boolean {
  const n = name.toLowerCase()
  return (
    n.includes('exam') ||
    n.includes('midterm') ||
    n.includes('final') ||
    n.includes('project') ||
    n.includes('thesis') ||
    n.includes('presentation') ||
    (types.includes('online_upload') && !types.includes('online_quiz'))
  )
}

function daysUntil(isoDate: string | null): number | null {
  if (!isoDate) return null
  const diff = new Date(isoDate).getTime() - Date.now()
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

function formatDue(isoDate: string | null): string {
  if (!isoDate) return 'No due date'
  const days = daysUntil(isoDate)
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  if (days !== null && days < 0) return `Overdue by ${Math.abs(days)} days`
  return new Date(isoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function buildFallback(assignments: AssignmentInput[]): { prioritized: PrioritizedItem[]; insight: string } {
  const prioritized = assignments.map((a) => ({
    ...a,
    assignmentId: String(a.id),
    priority: 'medium' as Priority,
    reason: 'Sorted by due date',
    suggestedTimeToComplete: '1-2 hours',
    bestTimeToStart: 'This week' as const,
    daysUntilDue: daysUntil(a.due_at),
  })).sort((a, b) => {
    if (a.daysUntilDue === null) return 1
    if (b.daysUntilDue === null) return -1
    return a.daysUntilDue - b.daysUntilDue
  })

  return {
    prioritized,
    insight: 'Here are your upcoming assignments sorted by due date. Open individual courses to load full context for AI prioritization.',
  }
}

export async function POST(request: Request) {
  const body = (await request.json()) as { assignments: AssignmentInput[] }
  const { assignments } = body

  const now = Date.now()

  // Filter to unsubmitted with future due dates or no due date
  const upcoming = assignments.filter((a) => {
    if (!a.due_at) return true
    const days = daysUntil(a.due_at)
    return days !== null && days >= 0
  })

  if (upcoming.length === 0) {
    return Response.json({
      prioritized: [],
      insight: "You're all caught up! No upcoming assignments found.",
    })
  }

  // Build unique course grade summary
  const coursesSeen = new Set<number>()
  const courseGrades: string[] = []
  for (const a of upcoming) {
    if (!coursesSeen.has(a.courseId)) {
      coursesSeen.add(a.courseId)
      const grade = a.courseGradePercent !== null ? `${a.courseGradePercent}%` : 'no grade data'
      courseGrades.push(`- ${a.courseName} (${a.courseCode}): ${grade}`)
    }
  }

  const assignmentLines = upcoming.map((a) => {
    const days = daysUntil(a.due_at)
    const urgency = days === null ? 'no due date' : days === 0 ? 'DUE TODAY' : days === 1 ? 'DUE TOMORROW' : `due in ${days} days`
    const major = isMajorAssignment(a.name, a.submission_types) ? ' [MAJOR]' : ''
    return `ID:${a.id} | ${a.name}${major} | ${a.courseCode} | ${urgency} | ${a.points_possible ?? '?'} pts | ${typeLabel(a.submission_types)}`
  })

  const userMessage = `UPCOMING ASSIGNMENTS (${upcoming.length} total):
${assignmentLines.join('\n')}

COURSE GRADE CONTEXT:
${courseGrades.join('\n')}

Rank all ${upcoming.length} assignments by priority. Return every assignment in the prioritized array — do not omit any.`

  const systemPrompt = `You are a study prioritization assistant. Given a student's upcoming assignments across all courses, rank them by priority and create an actionable to-do list.

IMPORTANT: Respond ONLY with valid JSON. No explanation, no markdown, no code blocks. Just the raw JSON object.

{
  "prioritized": [
    {
      "assignmentId": "<string ID from the input>",
      "priority": "urgent" | "high" | "medium" | "low",
      "reason": "one sentence why this is prioritized here",
      "suggestedTimeToComplete": "2 hours",
      "bestTimeToStart": "Today" | "Tomorrow" | "This week" | "Next week"
    }
  ],
  "insight": "One paragraph summary of the student's current workload and key advice"
}

Priority guidelines:
- urgent: due within 24 hours, OR due within 3 days and high points, OR exam/project due soon
- high: due within 3-5 days, OR major assignment due within a week, OR course grade < 75%
- medium: due within 1-2 weeks
- low: no due date or due more than 2 weeks out

Consider: due dates, point values, course grade context provided. Students struggling (grade < 75%) need extra attention on those courses.`

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMessage }],
    })

    const rawText = response.content[0].type === 'text' ? response.content[0].text : ''

    // Strip markdown code block markers if present
    const jsonText = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/, '')
      .trim()

    let parsed: ClaudeResponse
    try {
      parsed = JSON.parse(jsonText) as ClaudeResponse
    } catch {
      return Response.json(buildFallback(upcoming))
    }

    // Build a lookup map for original assignment data
    const assignmentMap = new Map(upcoming.map((a) => [String(a.id), a]))

    // Merge AI metadata with original assignment data; preserve AI order
    const seenIds = new Set<string>()
    const merged: PrioritizedItem[] = []

    for (const meta of parsed.prioritized) {
      const original = assignmentMap.get(String(meta.assignmentId))
      if (!original || seenIds.has(String(meta.assignmentId))) continue
      seenIds.add(String(meta.assignmentId))
      merged.push({
        ...original,
        assignmentId: String(meta.assignmentId),
        priority: meta.priority ?? 'medium',
        reason: meta.reason ?? '',
        suggestedTimeToComplete: meta.suggestedTimeToComplete ?? '1 hour',
        bestTimeToStart: meta.bestTimeToStart ?? 'This week',
        daysUntilDue: daysUntil(original.due_at),
      })
    }

    // Append any assignments Claude missed (shouldn't happen but be safe)
    for (const a of upcoming) {
      if (!seenIds.has(String(a.id))) {
        merged.push({
          ...a,
          assignmentId: String(a.id),
          priority: 'medium',
          reason: '',
          suggestedTimeToComplete: '1 hour',
          bestTimeToStart: 'This week',
          daysUntilDue: daysUntil(a.due_at),
        })
      }
    }

    return Response.json({ prioritized: merged, insight: parsed.insight ?? '' })
  } catch {
    return Response.json(buildFallback(upcoming))
  }
}
