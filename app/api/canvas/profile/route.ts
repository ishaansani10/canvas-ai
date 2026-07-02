export async function POST(request: Request) {
  const { canvasUrl, token } = await request.json()

  let res: Response
  try {
    res = await fetch(`https://${canvasUrl}/api/v1/users/self/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    return Response.json({ error: 'Could not fetch profile.' }, { status: 502 })
  }

  if (!res.ok) {
    return Response.json({ error: 'Could not fetch profile.' }, { status: res.status })
  }

  const data = await res.json()
  return Response.json({
    id: data.id,
    name: data.name,
    email: data.primary_email ?? data.email ?? null,
    avatar_url: data.avatar_url ?? null,
    bio: data.bio ?? null,
  })
}
