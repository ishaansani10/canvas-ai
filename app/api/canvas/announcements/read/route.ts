export async function POST(request: Request) {
  let canvasUrl: string, token: string, announcementId: number, courseId: number
  try {
    const body = await request.json()
    canvasUrl = body.canvasUrl
    token = body.token
    announcementId = body.announcementId
    courseId = body.courseId
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  if (!canvasUrl || !token || !announcementId || !courseId) {
    return Response.json({ error: 'Missing required fields' }, { status: 400 })
  }

  try {
    const url = `https://${canvasUrl}/api/v1/courses/${courseId}/discussion_topics/${announcementId}/read`
    const res = await fetch(url, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
    })
    // Canvas returns 204 No Content on success
    if (res.ok || res.status === 204) {
      return Response.json({ success: true })
    }
    return Response.json({ error: `Canvas returned ${res.status}` }, { status: res.status })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal error'
    return Response.json({ error: message }, { status: 500 })
  }
}
