export type AnnouncementAttachment = {
  id: number
  display_name: string
  filename: string
  'content-type': string
  url: string
  size: number
}

export type Announcement = {
  id: number
  title: string
  message: string
  posted_at: string
  author: { display_name: string; avatar_image_url: string | null }
  read_state: 'read' | 'unread'
  attachments: AnnouncementAttachment[]
  courseId: number
  courseName: string
  courseCode: string
}

type CourseInput = { id: number; name: string; course_code: string }

export async function POST(request: Request) {
  let canvasUrl: string, token: string, courses: CourseInput[]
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

  try {
    const perCourse = await Promise.all(
      courses.map(async (course) => {
        try {
          const url =
            `${base}/courses/${course.id}/discussion_topics` +
            `?only_announcements=true&per_page=30&include[]=read_state`
          const res = await fetch(url, { headers })
          if (!res.ok) return []
          const raw = (await res.json()) as Record<string, unknown>[]
          return raw.map((a): Announcement => ({
            id: a.id as number,
            title: (a.title as string) ?? '(no title)',
            message: (a.message as string) ?? '',
            posted_at: (a.posted_at as string) ?? '',
            author: (() => {
              const au = a.author as Record<string, unknown> | null | undefined
              return {
                display_name: (au?.display_name as string) ?? 'Unknown',
                avatar_image_url: (au?.avatar_image_url as string | null) ?? null,
              }
            })(),
            read_state: (a.read_state as 'read' | 'unread') ?? 'unread',
            attachments: Array.isArray(a.attachments)
              ? (a.attachments as Record<string, unknown>[]).map((at) => ({
                  id: at.id as number,
                  display_name: (at.display_name as string) ?? '',
                  filename: (at.filename as string) ?? '',
                  'content-type': (at['content-type'] as string) ?? 'application/octet-stream',
                  url: (at.url as string) ?? '',
                  size: (at.size as number) ?? 0,
                }))
              : [],
            courseId: course.id,
            courseName: course.name,
            courseCode: course.course_code,
          }))
        } catch {
          return []
        }
      })
    )

    const all = perCourse.flat().sort((a, b) => {
      if (!a.posted_at) return 1
      if (!b.posted_at) return -1
      return new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime()
    })

    return Response.json({ announcements: all })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal error'
    return Response.json({ error: message }, { status: 500 })
  }
}
