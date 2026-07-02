export async function POST(request: Request) {
  const { canvasUrl, token } = await request.json()

  let res: Response
  try {
    res = await fetch(
      `https://${canvasUrl}/api/v1/courses?enrollment_state=active&per_page=50&include[]=total_scores&include[]=current_grading_period_scores`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
  } catch {
    return Response.json(
      { error: 'Could not connect to Canvas. Check your Canvas URL.' },
      { status: 502 }
    )
  }

  if (res.status === 401) {
    return Response.json(
      { error: 'Invalid token. Please check your Canvas Personal Access Token.' },
      { status: 401 }
    )
  }

  if (!res.ok) {
    return Response.json(
      { error: 'Could not connect to Canvas. Check your Canvas URL.' },
      { status: res.status }
    )
  }

  const courses = await res.json()
  return Response.json(courses)
}
