'use client'

import { marked } from 'marked'
import { useEffect, useRef, useState } from 'react'
import QuizCard, { parseQuiz } from './QuizCard'

type Course = { id: number; name: string; course_code: string }

type CourseContext = {
  assignments: unknown | null
  syllabus: unknown | null
  announcements: unknown | null
  modules: unknown | null
  enrollment: unknown | null
}

export type Message = {
  id: string
  role: 'user' | 'assistant'
  content: string
  hidden?: boolean
  type?: 'error' | 'incomplete'
  retryContent?: string
  timestamp?: string
}

type Props = {
  course?: Course
  context?: CourseContext
  onRefresh: () => void
  initialMessages: Message[]
  onHistoryUpdate: (messages: Message[]) => void
  isOverview?: boolean
  allCourses?: Course[]
  allContexts?: Record<number, CourseContext>
}

const SUGGESTIONS = [
  'What assignments are due this week?',
  'What is my current grade?',
  'Create a quiz for my upcoming test',
  'How can I improve my score?',
]

const OVERVIEW_SUGGESTIONS = [
  'What do I have due across all my courses this week?',
  'Which course is bringing my GPA down the most?',
  "What's my busiest week this semester?",
  'Create a cross-course study plan',
]

function formatTime(iso: string | undefined): string | null {
  if (!iso) return null
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

export default function ChatInterface({
  course,
  context,
  onRefresh,
  initialMessages,
  onHistoryUpdate,
  isOverview,
  allCourses,
  allContexts,
}: Props) {
  const isNewCourse = initialMessages.length === 0

  const [messages, setMessages] = useState<Message[]>(initialMessages)
  const [input, setInput] = useState('')
  const [isResponding, setIsResponding] = useState(isNewCourse)
  const [streamingContent, setStreamingContent] = useState<string | null>(isNewCourse ? '' : null)
  const [noticeDismissed, setNoticeDismissed] = useState(false)
  const [userHasSent, setUserHasSent] = useState(
    () => initialMessages.some((m) => m.role === 'user' && !m.hidden)
  )

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const onHistoryUpdateRef = useRef(onHistoryUpdate)
  onHistoryUpdateRef.current = onHistoryUpdate

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamingContent])

  useEffect(() => {
    if (messages.length > 0) {
      onHistoryUpdateRef.current(messages)
    }
  }, [messages])

  useEffect(() => {
    if (isNewCourse) triggerWelcome()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function buildPayload(conversationMessages: Message[]) {
    const mapped = conversationMessages.map(({ role, content }) => ({ role, content }))
    if (isOverview) {
      return {
        messages: mapped,
        isOverview: true,
        allContexts: (allCourses ?? [])
          .filter((c) => allContexts?.[c.id] !== undefined)
          .map((c) => ({ courseId: c.id, courseName: c.name, context: allContexts![c.id] })),
      }
    }
    return {
      messages: mapped,
      courseContext: context,
      courseName: course?.name ?? '',
    }
  }

  // ── Core fetch helper ────────────────────────────────────────────────────

  const fetchResponse = async (conversationMessages: Message[]) => {
    setIsResponding(true)
    setStreamingContent('')

    let full = ''
    let streamHadContent = false

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(conversationMessages)),
      })

      if (!res.ok || !res.body) throw new Error('Request failed')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const chunk = decoder.decode(value, { stream: true })
        full += chunk
        streamHadContent = true
        setStreamingContent(full)
      }

      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: 'assistant', content: full, timestamp: new Date().toISOString() },
      ])
    } catch {
      const lastUserContent = [...conversationMessages].reverse().find((m) => m.role === 'user')?.content ?? ''

      if (streamHadContent) {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: full,
            type: 'incomplete',
            retryContent: lastUserContent,
            timestamp: new Date().toISOString(),
          },
        ])
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: 'Failed to get a response.',
            type: 'error',
            retryContent: lastUserContent,
            timestamp: new Date().toISOString(),
          },
        ])
      }
    } finally {
      setIsResponding(false)
      setStreamingContent(null)
    }
  }

  async function triggerWelcome() {
    const hiddenMsg: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: '__WELCOME__',
      hidden: true,
    }
    setMessages([hiddenMsg])

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload([hiddenMsg])),
      })

      if (!res.ok || !res.body) throw new Error('Welcome fetch failed')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let full = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        full += decoder.decode(value, { stream: true })
        setStreamingContent(full)
      }

      setMessages([
        hiddenMsg,
        { id: crypto.randomUUID(), role: 'assistant', content: full, timestamp: new Date().toISOString() },
      ])
    } catch {
      const fallback = isOverview
        ? `Hi! I have access to all ${allCourses?.length ?? 0} of your enrolled courses. What would you like to know?`
        : `Hi! I've loaded your **${course?.name ?? ''}** data. What would you like to know?`
      setMessages([
        hiddenMsg,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: fallback,
          timestamp: new Date().toISOString(),
        },
      ])
    } finally {
      setIsResponding(false)
      setStreamingContent(null)
    }
  }

  const handleSend = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || isResponding) return

    setUserHasSent(true)
    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'

    await fetchResponse([...messages, userMsg])
  }

  const handleRetry = (errorMsgId: string) => {
    const withoutError = messages.filter((m) => m.id !== errorMsgId)
    setMessages(withoutError)
    fetchResponse(withoutError)
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    e.target.style.height = 'auto'
    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend(input)
    }
  }

  // ── Empty data detection (single-course only) ─────────────────────────────

  const missingData: string[] = []
  if (!isOverview && context) {
    if (context.assignments === null || (Array.isArray(context.assignments) && context.assignments.length === 0)) {
      missingData.push('No assignments found for this course yet')
    }
    if (context.syllabus === null) {
      missingData.push('No syllabus uploaded for this course')
    }
    if (context.announcements === null || (Array.isArray(context.announcements) && context.announcements.length === 0)) {
      missingData.push('No announcements in this course')
    }
  }
  const showNotice = !isOverview && missingData.length > 0 && !noticeDismissed

  // ── Meta text ─────────────────────────────────────────────────────────────

  let metaText: string
  if (isOverview) {
    const totalAssignments = Object.values(allContexts ?? {})
      .flatMap((ctx) => (Array.isArray(ctx.assignments) ? ctx.assignments : []))
      .length
    const courseCount = allCourses?.length ?? 0
    metaText = `${totalAssignments} total assignments across ${courseCount} courses`
  } else {
    const assignmentCount = context && Array.isArray(context.assignments) ? context.assignments.length : null
    const syllabusLoaded = context && context.syllabus !== null
    const metaParts: string[] = []
    if (assignmentCount !== null) metaParts.push(`${assignmentCount} assignment${assignmentCount !== 1 ? 's' : ''}`)
    if (syllabusLoaded) metaParts.push('Syllabus loaded')
    metaText = metaParts.join(' | ')
  }

  const visibleMessages = messages.filter((m) => !m.hidden)
  const showChips = !userHasSent && !isResponding && visibleMessages.some((m) => m.role === 'assistant')
  const chips = isOverview ? OVERVIEW_SUGGESTIONS : SUGGESTIONS

  const displayName = isOverview ? 'All Courses Overview' : (course?.name ?? '')
  const inputPlaceholder = isOverview ? 'Ask anything about your courses...' : 'Ask anything about this course...'

  return (
    <div className="flex flex-col h-full">

      {/* Top bar */}
      <div className="shrink-0 border-b border-zinc-800 px-4 py-3 md:px-6 md:py-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-white font-semibold text-base truncate">{displayName}</h2>
          {metaText && <p className="text-zinc-500 text-xs mt-0.5">{metaText}</p>}
        </div>
        <div className="shrink-0 flex items-center gap-1.5">
          <button
            onClick={() => handleSend('Based on all my upcoming assignments and current grades, create a day-by-day study plan for the next 7 days. Format it as a clear schedule.')}
            disabled={isResponding}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors"
            aria-label="Generate study plan"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <span className="hidden sm:inline">Study Plan</span>
          </button>
          <button
            onClick={onRefresh}
            className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors"
            aria-label="Refresh course data"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>
      </div>

      {/* Message area */}
      <div className="flex-1 overflow-y-auto px-3 py-4 md:px-6 md:py-6">
        <div className="flex flex-col gap-4">

          {/* Missing data notice */}
          {showNotice && (
            <div className="rounded-xl border border-amber-700/40 bg-amber-900/15 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-amber-300 text-xs font-medium mb-1">
                    Some course data may be missing — your professor may not have published everything yet.
                  </p>
                  <ul className="text-amber-400/70 text-xs space-y-0.5">
                    {missingData.map((item) => (
                      <li key={item}>· {item}</li>
                    ))}
                  </ul>
                </div>
                <button
                  onClick={() => setNoticeDismissed(true)}
                  className="shrink-0 text-amber-600 hover:text-amber-400 text-sm leading-none mt-0.5"
                  aria-label="Dismiss"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {visibleMessages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex flex-col items-end gap-0.5 animate-slide-from-right">
                  <div className="bg-blue-600 text-white rounded-2xl rounded-tr-sm px-4 py-2.5 max-w-[85%] md:max-w-[75%] text-sm whitespace-pre-wrap">
                    {msg.content}
                  </div>
                  {formatTime(msg.timestamp) && (
                    <span className="text-zinc-600 text-xs pr-1">{formatTime(msg.timestamp)}</span>
                  )}
                </div>
              )
            }

            if (msg.type === 'error') {
              return (
                <div key={msg.id} className="flex flex-col items-start gap-0.5 max-w-[85%] md:max-w-[75%] animate-slide-from-left">
                  <span className="text-zinc-400 text-xs px-1">Canvas AI</span>
                  <div className="bg-red-950/40 border border-red-800/50 rounded-2xl rounded-tl-sm px-4 py-3 text-sm">
                    <p className="text-red-300">{msg.content}</p>
                    <button
                      onClick={() => handleRetry(msg.id)}
                      className="mt-2 text-xs text-red-400 hover:text-red-200 underline underline-offset-2"
                    >
                      Retry
                    </button>
                  </div>
                  {formatTime(msg.timestamp) && (
                    <span className="text-zinc-600 text-xs pl-1">{formatTime(msg.timestamp)}</span>
                  )}
                </div>
              )
            }

            if (msg.type === 'incomplete') {
              return (
                <div key={msg.id} className="flex flex-col items-start gap-0.5 max-w-[85%] md:max-w-[75%] animate-slide-from-left">
                  <span className="text-zinc-400 text-xs px-1">Canvas AI</span>
                  <div className="bg-zinc-800 text-white rounded-2xl rounded-tl-sm px-4 py-2.5 text-sm">
                    {msg.content && (
                      <div
                        className="markdown"
                        dangerouslySetInnerHTML={{ __html: marked.parse(msg.content) as string }}
                      />
                    )}
                    <div className="mt-2 pt-2 border-t border-zinc-700 flex items-center gap-2">
                      <span className="text-zinc-500 text-xs">Response incomplete</span>
                      <button
                        onClick={() => handleRetry(msg.id)}
                        className="text-xs text-blue-400 hover:text-blue-300 underline underline-offset-2"
                      >
                        Retry
                      </button>
                    </div>
                  </div>
                  {formatTime(msg.timestamp) && (
                    <span className="text-zinc-600 text-xs pl-1">{formatTime(msg.timestamp)}</span>
                  )}
                </div>
              )
            }

            const quiz = parseQuiz(msg.content)
            if (quiz) {
              return (
                <div key={msg.id} className="flex flex-col items-start gap-0.5 w-full max-w-2xl animate-slide-from-left">
                  <span className="text-zinc-400 text-xs px-1">Canvas AI</span>
                  <QuizCard {...quiz} onRetry={handleSend} />
                  {formatTime(msg.timestamp) && (
                    <span className="text-zinc-600 text-xs pl-1">{formatTime(msg.timestamp)}</span>
                  )}
                </div>
              )
            }

            return (
              <div key={msg.id} className="flex flex-col items-start gap-0.5 max-w-[85%] md:max-w-[75%] animate-slide-from-left">
                <span className="text-zinc-400 text-xs px-1">Canvas AI</span>
                <div
                  className="markdown bg-zinc-800 text-white rounded-2xl rounded-tl-sm px-4 py-2.5 text-sm"
                  dangerouslySetInnerHTML={{ __html: marked.parse(msg.content) as string }}
                />
                {formatTime(msg.timestamp) && (
                  <span className="text-zinc-600 text-xs pl-1">{formatTime(msg.timestamp)}</span>
                )}
              </div>
            )
          })}

          {/* Typing indicator */}
          {isResponding && streamingContent === '' && (
            <div className="flex flex-col items-start gap-0.5 animate-slide-from-left">
              <span className="text-zinc-400 text-xs px-1">Canvas AI</span>
              <div className="bg-zinc-800 rounded-2xl rounded-tl-sm px-4 py-3.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}

          {/* Live streaming message */}
          {isResponding && streamingContent !== null && streamingContent !== '' && (
            <div className="flex flex-col items-start gap-0.5 max-w-[85%] md:max-w-[75%]">
              <span className="text-zinc-400 text-xs px-1">Canvas AI</span>
              <div className="bg-zinc-800 text-white rounded-2xl rounded-tl-sm px-4 py-2.5 text-sm">
                <div
                  className="markdown"
                  dangerouslySetInnerHTML={{ __html: marked.parse(streamingContent) as string }}
                />
                <span className="inline-block text-zinc-300 animate-blink select-none">▋</span>
              </div>
            </div>
          )}

          {/* Suggestion chips */}
          {showChips && (
            <div className="flex flex-wrap gap-2 pt-1">
              {chips.map((s) => (
                <button
                  key={s}
                  onClick={() => handleSend(s)}
                  className="border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 rounded-full px-4 py-2 text-sm text-zinc-300 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input bar */}
      <div className="shrink-0 border-t border-zinc-800 px-4 py-4">
        {isResponding && (
          <div className="flex items-center gap-1.5 mb-2 px-1">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
            <span className="text-zinc-500 text-xs">Thinking...</span>
          </div>
        )}
        <div className="flex items-end gap-2 bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-2.5 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent transition">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            disabled={isResponding}
            placeholder={inputPlaceholder}
            rows={1}
            className="flex-1 bg-transparent text-white placeholder-zinc-500 text-sm resize-none focus:outline-none disabled:opacity-50"
            style={{ minHeight: '24px', maxHeight: '160px' }}
          />
          <button
            onClick={() => handleSend(input)}
            disabled={isResponding || !input.trim()}
            className="shrink-0 p-2.5 md:p-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-zinc-700 disabled:cursor-not-allowed text-white rounded-lg transition-colors"
            aria-label="Send message"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
              <path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z" />
            </svg>
          </button>
        </div>
      </div>

    </div>
  )
}
