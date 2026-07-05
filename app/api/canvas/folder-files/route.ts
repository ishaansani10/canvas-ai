export async function POST(request: Request) {
  const { canvasUrl, token, folderId } = await request.json()

  const base = `https://${canvasUrl}/api/v1`
  const headers = { Authorization: `Bearer ${token}` }

  try {
    const res = await fetch(`${base}/folders/${folderId}/files?per_page=100`, { headers })
    if (!res.ok) return Response.json({ files: [] })
    const files = await res.json()
    return Response.json({ files })
  } catch {
    return Response.json({ files: [] })
  }
}
