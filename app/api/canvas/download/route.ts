export async function POST(request: Request) {
  let fileUrl: string, token: string, fileName: string
  try {
    const body = await request.json()
    fileUrl = body.fileUrl
    token = body.token
    fileName = body.fileName ?? 'file'
  } catch {
    return new Response('Invalid request body', { status: 400 })
  }

  if (!fileUrl || !token) {
    return new Response('fileUrl and token are required', { status: 400 })
  }

  try {
    const upstream = await fetch(fileUrl, {
      headers: { Authorization: `Bearer ${token}` },
    })

    if (!upstream.ok || !upstream.body) {
      return new Response('Failed to fetch file', { status: upstream.status || 502 })
    }

    const contentType = upstream.headers.get('content-type') ?? 'application/octet-stream'
    const safeName = fileName.replace(/"/g, "'")

    return new Response(upstream.body, {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return new Response('Failed to download file', { status: 502 })
  }
}
