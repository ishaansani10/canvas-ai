import mammoth from 'mammoth'
import { PDFParse } from 'pdf-parse'

const TEXT_CAP = 10_000

type SyllabusData = {
  syllabusSource: 'syllabus_body' | 'page' | 'file' | 'module' | 'not_found'
  syllabusHtml?: string
  syllabusText?: string
  syllabusFileName?: string
  syllabusFileUrl?: string
  syllabusContentType?: string
  syllabusSearched: true
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

async function extractTextFromFile(
  fileUrl: string,
  contentType: string,
  displayName: string,
  headers: HeadersInit
): Promise<string | null> {
  try {
    const res = await fetch(fileUrl, { headers })
    if (!res.ok) return null
    const arrayBuffer = await res.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const name = displayName.toLowerCase()
    const isPdf = contentType.includes('pdf') || name.endsWith('.pdf')
    const isDoc = contentType.includes('openxmlformats') || contentType.includes('msword') ||
                  name.endsWith('.docx') || name.endsWith('.doc')

    if (isPdf) {
      const parser = new PDFParse({ data: buffer })
      const result = await parser.getText()
      return result.text.replace(/\s+/g, ' ').trim().slice(0, TEXT_CAP)
    }
    if (isDoc) {
      const result = await mammoth.extractRawText({ buffer })
      return result.value.replace(/\s+/g, ' ').trim().slice(0, TEXT_CAP)
    }
    return null
  } catch {
    return null
  }
}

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

  const [assignments, syllabusCourse, announcements, modules, enrollment] = await Promise.all([
    safeFetch(`${base}/courses/${courseId}/assignments?per_page=50&include[]=submission&include[]=rubric_assessment&order_by=due_at`),
    safeFetch(`${base}/courses/${courseId}?include[]=syllabus_body`),
    safeFetch(`${base}/courses/${courseId}/discussion_topics?only_announcements=true&per_page=10`),
    safeFetch(`${base}/courses/${courseId}/modules?include[]=items&per_page=50`),
    safeFetch(`${base}/courses/${courseId}/enrollments?user_id=self&include[]=current_points`),
  ])

  // ── Syllabus: search 4 locations in priority order ────────────────────────

  let syllabusData: SyllabusData = { syllabusSource: 'not_found', syllabusSearched: true }
  let syllabusText: string | null = null

  // Location 1 — course.syllabus_body
  const rawBody = (syllabusCourse as Record<string, unknown> | null)?.syllabus_body
  const syllabusBody = typeof rawBody === 'string' ? rawBody : ''
  if (stripHtml(syllabusBody).length > 200) {
    syllabusData = { syllabusSource: 'syllabus_body', syllabusHtml: syllabusBody, syllabusSearched: true }
    syllabusText = stripHtml(syllabusBody).slice(0, TEXT_CAP)
  }

  // Location 2 — course pages named "Syllabus"
  if (syllabusData.syllabusSource === 'not_found') {
    try {
      const pages = await safeFetch(`${base}/courses/${courseId}/pages?per_page=50`)
      if (Array.isArray(pages)) {
        const hits = (pages as Record<string, unknown>[]).filter((p) => {
          const t = ((p.title as string) ?? '').toLowerCase()
          const u = ((p.url as string) ?? '').toLowerCase()
          return t.includes('syllabus') || u.includes('syllabus')
        })
        const page =
          hits.find((p) => ((p.title as string) ?? '').toLowerCase() === 'syllabus') ?? hits[0]
        if (page) {
          const full = await safeFetch(`${base}/courses/${courseId}/pages/${page.url as string}`) as Record<string, unknown> | null
          const body = typeof full?.body === 'string' ? full.body : null
          if (body && stripHtml(body).length > 50) {
            syllabusData = { syllabusSource: 'page', syllabusHtml: body, syllabusSearched: true }
            syllabusText = stripHtml(body).slice(0, TEXT_CAP)
          }
        }
      }
    } catch { /* non-fatal */ }
  }

  // Location 3 — course files named "syllabus"
  if (syllabusData.syllabusSource === 'not_found') {
    try {
      const filesData = await safeFetch(
        `${base}/courses/${courseId}/files?search_term=syllabus&per_page=10&include[]=user`
      )
      if (Array.isArray(filesData) && filesData.length > 0) {
        const hits = (filesData as Record<string, unknown>[]).filter((f) =>
          ((f.display_name as string) ?? '').toLowerCase().includes('syllabus')
        )
        // Prefer PDF, then DOCX, then others
        const sorted = hits.sort((a, b) => {
          const score = (ct: string) =>
            ct.includes('pdf') ? 2 : (ct.includes('openxmlformats') || ct.includes('msword') ? 1 : 0)
          return score((b['content-type'] as string) ?? '') - score((a['content-type'] as string) ?? '')
        })
        const file = sorted[0]
        if (file) {
          const fileUrl = file.url as string
          const contentType = (file['content-type'] as string) ?? ''
          const fileName = file.display_name as string
          const extracted = await extractTextFromFile(fileUrl, contentType, fileName, headers)
          syllabusData = {
            syllabusSource: 'file',
            syllabusText: extracted ?? undefined,
            syllabusFileName: fileName,
            syllabusFileUrl: fileUrl,
            syllabusContentType: contentType,
            syllabusSearched: true,
          }
          syllabusText = extracted
        }
      }
    } catch { /* non-fatal */ }
  }

  // Location 4 — module items named "Syllabus"
  if (syllabusData.syllabusSource === 'not_found' && Array.isArray(modules)) {
    outer: for (const mod of modules as Record<string, unknown>[]) {
      const items = Array.isArray(mod.items) ? (mod.items as Record<string, unknown>[]) : []
      for (const item of items) {
        if (!((item.title as string) ?? '').toLowerCase().includes('syllabus')) continue
        const type = item.type as string

        if (type === 'Page') {
          const pageUrl = item.page_url as string | undefined
          if (pageUrl) {
            const full = await safeFetch(`${base}/courses/${courseId}/pages/${pageUrl}`) as Record<string, unknown> | null
            const body = typeof full?.body === 'string' ? full.body : null
            if (body && stripHtml(body).length > 50) {
              syllabusData = { syllabusSource: 'module', syllabusHtml: body, syllabusSearched: true }
              syllabusText = stripHtml(body).slice(0, TEXT_CAP)
              break outer
            }
          }
        } else if (type === 'File') {
          const contentId = item.content_id as number | undefined
          if (contentId) {
            const fileData = await safeFetch(`${base}/files/${contentId}`) as Record<string, unknown> | null
            if (fileData) {
              const fileUrl = fileData.url as string
              const contentType = (fileData['content-type'] as string) ?? ''
              const fileName = fileData.display_name as string
              const extracted = await extractTextFromFile(fileUrl, contentType, fileName, headers)
              syllabusData = {
                syllabusSource: 'module',
                syllabusText: extracted ?? undefined,
                syllabusFileName: fileName,
                syllabusFileUrl: fileUrl,
                syllabusContentType: contentType,
                syllabusSearched: true,
              }
              syllabusText = extracted
              break outer
            }
          }
        } else if (type === 'ExternalUrl') {
          const externalUrl = item.external_url as string | undefined
          if (externalUrl) {
            syllabusData = {
              syllabusSource: 'module',
              syllabusFileUrl: externalUrl,
              syllabusSearched: true,
            }
            break outer
          }
        }
      }
    }
  }

  return Response.json({
    assignments,
    syllabus: syllabusCourse,
    announcements,
    modules,
    enrollment,
    syllabusText,   // legacy field consumed by chat/route.ts
    syllabusData,   // structured data consumed by FilesTab
  })
}
