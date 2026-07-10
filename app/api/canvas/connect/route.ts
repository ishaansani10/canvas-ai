export async function POST(request: Request) {
  const { canvasUrl, token } = await request.json()

  const base = `https://${canvasUrl}/api/v1/courses`
  const headers = { Authorization: `Bearer ${token}` }

  // Active courses — errors here are fatal
  let activeRes: Response
  try {
    activeRes = await fetch(
      `${base}?enrollment_state=active&per_page=50&include[]=term&include[]=total_scores&include[]=current_grading_period_scores`,
      { headers }
    )
  } catch {
    return Response.json(
      { error: 'Could not connect to Canvas. Check your Canvas URL.' },
      { status: 502 }
    )
  }

  if (activeRes.status === 401) {
    return Response.json(
      { error: 'Invalid token. Please check your Canvas Personal Access Token.' },
      { status: 401 }
    )
  }

  if (!activeRes.ok) {
    return Response.json(
      { error: 'Could not connect to Canvas. Check your Canvas URL.' },
      { status: activeRes.status }
    )
  }

  const activeCourses = (await activeRes.json()) as Record<string, unknown>[]
  for (const c of activeCourses) {
    c.enrollment_state = 'active'
    if (!c.course_code) c.course_code = c.name ?? 'Unknown'
  }
  const activeIds = new Set(activeCourses.map((c) => c.id))

  // Past/completed courses — non-fatal
  let pastCourses: Record<string, unknown>[] = []
  try {
    const pastRes = await fetch(
      `${base}?enrollment_state=completed&per_page=100&include[]=term&include[]=total_scores`,
      { headers }
    )
    if (pastRes.ok) {
      const completed = (await pastRes.json()) as Record<string, unknown>[]
      pastCourses = completed
        .filter((c) => !activeIds.has(c.id))
        .map((c) => ({ ...c, enrollment_state: 'completed', course_code: c.course_code ?? c.name ?? 'Unknown' }))
    }
  } catch { /* non-fatal */ }

  // Deduplicate terms, sorted newest-first by start_at
  type Term = { id: number; name: string; start_at: string | null; end_at: string | null }
  const termMap = new Map<number, Term>()
  for (const c of [...activeCourses, ...pastCourses]) {
    const t = c.term as Term | undefined
    if (t?.id) termMap.set(t.id, t)
  }
  const terms = Array.from(termMap.values()).sort((a, b) => {
    const aMs = a.start_at ? new Date(a.start_at).getTime() : 0
    const bMs = b.start_at ? new Date(b.start_at).getTime() : 0
    return bMs - aMs
  })

  return Response.json({ activeCourses, pastCourses, terms })
}
