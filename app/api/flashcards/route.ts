import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic()

type Card = { front: string; back: string }

function buildCourseContent(context: unknown): string {
  if (!context || typeof context !== 'object') return 'No course content available.'

  const ctx = context as Record<string, unknown>
  const parts: string[] = []

  if (typeof ctx.syllabusText === 'string' && ctx.syllabusText.length > 0) {
    parts.push(`SYLLABUS:\n${ctx.syllabusText.slice(0, 3000)}`)
  } else if (ctx.syllabus && typeof ctx.syllabus === 'object') {
    const s = ctx.syllabus as Record<string, unknown>
    if (typeof s.syllabus_body === 'string') {
      const text = s.syllabus_body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      if (text.length > 0) parts.push(`SYLLABUS:\n${text.slice(0, 2000)}`)
    }
  }

  if (Array.isArray(ctx.modules) && ctx.modules.length > 0) {
    const names = (ctx.modules as Record<string, unknown>[])
      .map(m => (typeof m.name === 'string' ? m.name : null))
      .filter(Boolean)
      .join(', ')
    if (names) parts.push(`MODULES: ${names}`)
  }

  if (Array.isArray(ctx.assignments) && ctx.assignments.length > 0) {
    const items = (ctx.assignments as Record<string, unknown>[]).slice(0, 30).map(a => {
      const name = typeof a.name === 'string' ? a.name : 'Untitled'
      const rawDesc = typeof a.description === 'string' ? a.description : ''
      const desc = rawDesc.length > 0
        ? ` — ${rawDesc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)}`
        : ''
      return `- ${name}${desc}`
    })
    parts.push(`ASSIGNMENTS:\n${items.join('\n')}`)
  }

  return parts.length > 0 ? parts.join('\n\n') : 'No detailed course content available.'
}

export async function POST(request: Request) {
  let body: { courseContext?: unknown; topic?: string; count?: number }

  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const { courseContext, topic = 'full course', count: rawCount = 10 } = body
  const count = Math.min(Math.max(Number(rawCount) || 10, 1), 20)

  if (!courseContext) {
    return Response.json({ error: 'courseContext is required' }, { status: 400 })
  }

  const courseContent = buildCourseContent(courseContext)

  const systemPrompt = `You are a study assistant creating flashcards for a university student.
Generate exactly ${count} flashcards based on the provided course content.

STRICT FORMAT — respond only with valid JSON, no markdown, no explanation:
{
  "cards": [
    {"front": "question or term", "back": "answer or definition"},
    ...
  ],
  "topic": "what these cards cover"
}

Make cards that test real understanding, not just memorization.
Mix question types: definitions, applications, comparisons, cause-and-effect.
Keep fronts concise (under 15 words). Keep backs thorough but under 60 words.`

  const userMessage = `Course content:\n\n${courseContent}\n\nGenerate ${count} flashcards on: ${topic}`

  let text: string
  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMessage }],
    })
    text = response.content[0].type === 'text' ? response.content[0].text : ''
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Generation failed'
    return Response.json({ error: message }, { status: 500 })
  }

  let parsed: { cards: Card[]; topic: string }
  try {
    parsed = JSON.parse(text)
  } catch {
    return Response.json({ error: 'AI returned malformed JSON' }, { status: 500 })
  }

  if (!Array.isArray(parsed.cards) || parsed.cards.length === 0) {
    return Response.json({ error: 'No cards in AI response' }, { status: 500 })
  }

  return Response.json(parsed)
}
