import { PDFParse } from 'pdf-parse'

const PDF_TEXT_CAP = 10_000

export async function POST(request: Request) {
  const { canvasUrl, token, courseId } = await request.json()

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

  const [assignments, syllabus, announcements, modules, enrollment] = await Promise.all([
    safeFetch(`${base}/courses/${courseId}/assignments?per_page=50&include[]=submission&include[]=rubric_assessment&order_by=due_at`),
    safeFetch(`${base}/courses/${courseId}?include[]=syllabus_body`),
    safeFetch(`${base}/courses/${courseId}/discussion_topics?only_announcements=true&per_page=10`),
    safeFetch(`${base}/courses/${courseId}/modules?include[]=items&per_page=50`),
    safeFetch(`${base}/courses/${courseId}/enrollments?user_id=self&include[]=current_points`),
  ])

  // ── PDF syllabus fallback ─────────────────────────────────────────────────
  let syllabusText: string | null = null

  const syllabusBody: string =
    typeof (syllabus as Record<string, unknown> | null)?.syllabus_body === 'string'
      ? ((syllabus as Record<string, unknown>).syllabus_body as string)
      : ''

  if (syllabusBody.length < 100) {
    try {
      const filesData = await safeFetch(
        `${base}/courses/${courseId}/files?content_types[]=application/pdf&search_term=syllabus&per_page=5`
      )

      if (Array.isArray(filesData) && filesData.length > 0) {
        const file = filesData[0] as Record<string, unknown>
        const fileUrl = typeof file.url === 'string' ? file.url : null

        if (fileUrl) {
          const pdfRes = await fetch(fileUrl, { headers })
          if (pdfRes.ok) {
            const arrayBuffer = await pdfRes.arrayBuffer()
            const buffer = Buffer.from(arrayBuffer)
            const parser = new PDFParse({ data: buffer })
            const result = await parser.getText()
            const raw = result.text.replace(/\s+/g, ' ').trim()
            syllabusText = raw.slice(0, PDF_TEXT_CAP)
          }
        }
      }
    } catch {
      // PDF parsing failure is non-fatal; syllabusText stays null
    }
  }

  return Response.json({ assignments, syllabus, announcements, modules, enrollment, syllabusText })
}
