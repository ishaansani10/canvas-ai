import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic()

type EssayMode = 'brainstorm' | 'outline' | 'draft' | 'review' | 'improve'

function buildSystemPrompt(
  mode: EssayMode,
  assignmentPrompt: string,
  userText: string,
  syllabusSummary: string,
): string {
  const assignmentSection = assignmentPrompt.trim()
    ? `ASSIGNMENT PROMPT:\n${assignmentPrompt.trim()}`
    : 'No specific assignment prompt provided.'

  const syllabusSection = syllabusSummary.trim()
    ? `COURSE CONTEXT (from syllabus):\n${syllabusSummary.trim()}\n\n`
    : ''

  const writingSection = userText.trim()
    ? `STUDENT'S CURRENT WRITING:\n${userText.trim()}`
    : 'No writing provided yet.'

  const sharedContext = `${syllabusSection}${assignmentSection}\n\n${writingSection}`

  switch (mode) {
    case 'brainstorm':
      return `You are a writing coach helping a student brainstorm ideas for an essay assignment.

${sharedContext}

Your job is to generate a rich set of interesting, specific ideas and angles the student could take for this essay. Think beyond the obvious. Offer:
- 4–6 distinct thesis directions or angles
- For each angle: a one-sentence thesis statement plus 2–3 supporting points or evidence types to look for
- Any counterarguments worth addressing
- A few thought-provoking questions the student can ask themselves to deepen their thinking

Use clear markdown formatting. Be creative, encourage intellectual risk-taking, and match the academic level implied by the assignment.`

    case 'outline':
      return `You are a writing coach helping a student build a structured outline for an essay assignment.

${sharedContext}

Create a complete, well-structured essay outline. Include:
- A working thesis statement
- Introduction section (hook idea + background + thesis)
- Body paragraphs (typically 3–5), each with:
  - A clear topic sentence
  - 2–3 supporting points or evidence types
  - A transition note
- Conclusion section (restatement of thesis + synthesis + closing thought)

If the student already has writing, incorporate their existing ideas and structure into the outline. Use numbered and bulleted markdown lists. Be specific — replace generic placeholders with actual argument content where possible.`

    case 'draft':
      return `You are a writing assistant helping a student write a full essay draft.

${sharedContext}

Write a complete, well-structured essay draft. Start your response with the marker [DRAFT] on its own line, then immediately begin the essay (do not include any preamble or explanation before the essay text itself).

Requirements:
- Match the tone and academic level appropriate to the assignment
- Include a strong introduction with a clear thesis, developed body paragraphs with evidence and analysis, and a compelling conclusion
- Use the student's existing writing as a foundation if provided; otherwise draft fresh
- Write in a clear, scholarly voice — not overly casual, not stiff
- After the essay, add a brief note (2–3 sentences) about what to strengthen or expand in revision

Do NOT include headers like "Introduction" or "Conclusion" unless the assignment format requires them.`

    case 'review':
      return `You are a writing coach giving detailed feedback on a student's essay draft.

${sharedContext}

Provide thorough, honest, constructive feedback. Structure your response as:

**Thesis & Argument** — Is the thesis clear, arguable, and specific? Does the argument flow logically?

**Evidence & Support** — Are claims supported with concrete evidence? Are sources integrated smoothly?

**Structure & Organization** — Does the essay follow a logical order? Are transitions effective?

**Style & Clarity** — Is the writing clear and concise? Any awkward phrasing or wordiness?

**Grammar & Mechanics** — Flag any recurring grammatical errors, punctuation issues, or citation problems.

**Top 3 Priorities** — Ranked list of the most impactful things to fix before submission.

Be specific: quote or paraphrase sentences from the writing when identifying issues. Be encouraging but honest — students need real feedback, not empty praise.`

    case 'improve':
      return `You are a writing editor improving a student's essay.

${sharedContext}

Rewrite the student's essay to be significantly stronger while preserving their voice and core ideas. Start your response with the marker [IMPROVED VERSION] on its own line, then immediately begin the improved essay (no preamble or explanation before the essay text).

Focus on:
- Sharpening the thesis to be more specific and arguable
- Strengthening topic sentences so each paragraph's purpose is immediately clear
- Improving transitions between paragraphs and ideas
- Cutting filler words and tightening sentences for clarity and impact
- Elevating word choice where the writing is vague or repetitive
- Fixing any grammatical errors

After the improved essay, add a brief "What changed" section (4–6 bullet points) explaining the main improvements made.`
  }
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    mode: EssayMode
    assignmentPrompt: string
    userText: string
    courseContext?: unknown
    messages: { role: 'user' | 'assistant'; content: string }[]
  }

  const { mode, assignmentPrompt, userText, courseContext, messages } = body

  // Extract syllabus text from course context if present
  let syllabusSummary = ''
  if (courseContext && typeof courseContext === 'object' && courseContext !== null) {
    const ctx = courseContext as Record<string, unknown>
    if (typeof ctx.syllabusText === 'string' && ctx.syllabusText.trim()) {
      syllabusSummary = ctx.syllabusText.trim()
    }
  }

  const systemPrompt = buildSystemPrompt(mode, assignmentPrompt, userText, syllabusSummary)

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const anthropicStream = client.messages.stream({
          model: 'claude-sonnet-4-6',
          max_tokens: 4096,
          system: [
            {
              type: 'text',
              text: systemPrompt,
              cache_control: { type: 'ephemeral' },
            },
          ],
          messages,
        })

        for await (const event of anthropicStream) {
          if (
            event.type === 'content_block_delta' &&
            event.delta.type === 'text_delta'
          ) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`))
          }
        }

        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      } catch (err) {
        controller.error(err)
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
