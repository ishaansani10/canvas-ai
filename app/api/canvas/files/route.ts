export async function POST(request: Request) {
  let canvasUrl: string, token: string, courseId: number
  try {
    const body = await request.json()
    canvasUrl = body.canvasUrl
    token = body.token
    courseId = body.courseId
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const base = `https://${canvasUrl}/api/v1`
  const headers = { Authorization: `Bearer ${token}` }

  const safeFetch = async (url: string): Promise<unknown> => {
    try {
      const res = await fetch(url, { headers })
      if (!res.ok) return null
      return await res.json()
    } catch {
      return null
    }
  }

  try {
    const [folders, files] = await Promise.all([
      safeFetch(`${base}/courses/${courseId}/folders?per_page=100`),
      safeFetch(`${base}/courses/${courseId}/files?per_page=100&include[]=user`),
    ])

    return Response.json({ folders: folders ?? [], files: files ?? [] })
  } catch {
    return Response.json({ error: 'Failed to load files' }, { status: 500 })
  }
}
