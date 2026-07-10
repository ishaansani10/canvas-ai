'use client'

import { marked } from 'marked'
import { useEffect, useRef, useState } from 'react'
import {
  createConversation,
  deleteConversation,
  getConversations,
  renameConversation,
  storeMessages,
  type Conversation,
  type StoredMessage,
} from '../lib/conversationStore'
import AnnouncementsTab from './AnnouncementsTab'
import ConversationPanel from './ConversationPanel'
import EssayTab from './EssayTab'
import FilesTab from './FilesTab'
import FlashcardsTab from './FlashcardsTab'
import GradeCalculator from './GradeCalculator'
import QuizCard, { parseQuiz } from './QuizCard'

type Course = {
  id: number
  name: string
  course_code: string
  enrollment_state?: 'active' | 'completed'
  term?: { id: number; name: string; start_at: string | null; end_at: string | null }
}

export type SyllabusData = {
  syllabusSource: 'syllabus_body' | 'page' | 'file' | 'module' | 'not_found'
  syllabusHtml?: string
  syllabusText?: string
  syllabusFileName?: string
  syllabusFileUrl?: string
  syllabusContentType?: string
  syllabusSearched: boolean
}

type CourseContext = {
  assignments: unknown | null
  syllabus: unknown | null
  announcements: unknown | null
  modules: unknown | null
  enrollment: unknown | null
  syllabusData?: unknown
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

export type CourseTab = 'chat' | 'files' | 'flashcards' | 'essay' | 'grade' | 'announcements'

const COURSE_TABS: { id: CourseTab; label: string }[] = [
  { id: 'chat',          label: 'Chat' },
  { id: 'files',         label: 'Files' },
  { id: 'flashcards',    label: 'Flashcards' },
  { id: 'essay',         label: 'Essay Assistant' },
  { id: 'grade',         label: 'Grade Calculator' },
  { id: 'announcements', label: 'Announcements' },
]

type Props = {
  course?: Course
  context?: CourseContext
  onRefresh: () => void
  isOverview?: boolean
  allCourses?: Course[]
  allContexts?: Record<number, CourseContext>
  activeTab?: CourseTab
  onTabChange?: (tab: CourseTab) => void
  canvasUrl?: string
  token?: string
  initialMessage?: string | null
  onInitialMessageConsumed?: () => void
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

function AiAvatar() {
  return (
    <div
      style={{
        width: 24,
        height: 24,
        borderRadius: '50%',
        background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-hover))',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 20 20" fill="white" aria-hidden="true">
        <path d="M10.394 2.08a1 1 0 00-.788 0l-7 3a1 1 0 000 1.84L5.25 8.051a.999.999 0 01.356-.257l4-1.714a1 1 0 11.788 1.838L7.667 9.088l1.94.831a1 1 0 00.787 0l7-3a1 1 0 000-1.838l-7-3zM3.31 9.397L5 10.12v4.102a8.969 8.969 0 00-1.05-.174 1 1 0 01-.89-.89 11.115 11.115 0 01.25-3.762zM9.3 16.573A9.026 9.026 0 007 14.935v-3.957l1.818.78a3 3 0 002.364 0l5.508-2.361a11.026 11.026 0 01.25 3.762 1 1 0 01-.89.89 8.968 8.968 0 00-5.35 2.524 1 1 0 01-1.4 0zM6 18a1 1 0 001-1v-2.065a8.935 8.935 0 00-2-.712V17a1 1 0 001 1z" />
      </svg>
    </div>
  )
}

function TypingDots() {
  return (
    <div className="flex items-start gap-3 msg-enter-ai">
      <AiAvatar />
      <div className="flex items-center gap-1.5 pt-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            style={{
              display: 'inline-block',
              width: 7,
              height: 7,
              borderRadius: '50%',
              backgroundColor: 'var(--accent-primary)',
              animation: 'dot-pulse 1.2s ease-in-out infinite',
              animationDelay: `${i * 150}ms`,
            }}
          />
        ))}
      </div>
    </div>
  )
}

export default function ChatInterface({
  course,
  context,
  onRefresh,
  isOverview,
  allCourses,
  allContexts,
  activeTab,
  onTabChange,
  canvasUrl,
  token,
  initialMessage,
  onInitialMessageConsumed,
}: Props) {
  const courseKey = isOverview ? 'all_courses' : String(course?.id ?? 'unknown')

  // ── Conversation state ───────────────────────────────────────────────────
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConvId, setActiveConvId] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const activeConvIdRef = useRef<string | null>(null)
  const pendingSaveRef = useRef<Message[] | null>(null)
  const hasTitledRef = useRef(false)
  const isFirstMountRef = useRef(true)

  // ── Chat UI state ────────────────────────────────────────────────────────
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [isResponding, setIsResponding] = useState(false)
  const [streamingContent, setStreamingContent] = useState<string | null>(null)
  const [noticeDismissed, setNoticeDismissed] = useState(false)
  const [userHasSent, setUserHasSent] = useState(false)
  const [refreshRotating, setRefreshRotating] = useState(false)
  const [welcomeExiting, setWelcomeExiting] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const bufferRef = useRef('')
  const rafRef = useRef<number | null>(null)

  // ── Persist helper ───────────────────────────────────────────────────────

  function persistMessages(msgs: Message[]) {
    const convId = activeConvIdRef.current
    if (!convId) return
    const toStore: StoredMessage[] = msgs
      .filter((m) => !m.hidden && m.type !== 'error')
      .map((m) => ({ role: m.role, content: m.content, timestamp: m.timestamp ?? new Date().toISOString() }))
    storeMessages(courseKey, convId, toStore)
    if (!hasTitledRef.current) {
      const firstUser = msgs.find((m) => m.role === 'user' && !m.hidden)
      if (firstUser) {
        const title =
          firstUser.content
            .replace(/[^a-zA-Z0-9 '\-]/g, '')
            .trim()
            .slice(0, 40) || 'New conversation'
        renameConversation(courseKey, convId, title)
        hasTitledRef.current = true
      }
    }
    setConversations(getConversations(courseKey))
  }

  // ── Scroll ───────────────────────────────────────────────────────────────

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamingContent])

  // ── Cleanup RAF on unmount ────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  // ── Mount: load conversations from localStorage ───────────────────────────

  useEffect(() => {
    const convs = getConversations(courseKey)

    if (initialMessage) {
      // "View in Chat" from Calendar/Analytics: create a fresh conversation
      const conv = createConversation(courseKey)
      activeConvIdRef.current = conv.id
      hasTitledRef.current = false
      setConversations([conv, ...convs])
      setActiveConvId(conv.id)
      setMessages([])
      setUserHasSent(false)
      setInput(initialMessage)
      onInitialMessageConsumed?.()
      setTimeout(() => textareaRef.current?.focus(), 0)
    } else if (convs.length === 0) {
      const conv = createConversation(courseKey)
      activeConvIdRef.current = conv.id
      hasTitledRef.current = false
      setConversations([conv])
      setActiveConvId(conv.id)
      setMessages([])
      setUserHasSent(false)
      triggerWelcome()
    } else {
      const conv = convs[0]
      activeConvIdRef.current = conv.id
      hasTitledRef.current = conv.title !== 'New conversation'
      setConversations(convs)
      setActiveConvId(conv.id)
      const loaded: Message[] = conv.messages.map((m) => ({
        id: crypto.randomUUID(),
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
      }))
      setMessages(loaded)
      const hasContent = loaded.length > 0
      setUserHasSent(hasContent)
      if (!hasContent) triggerWelcome()
    }

    isFirstMountRef.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Handle initialMessage changing after mount (same course, new "View in Chat") ──

  useEffect(() => {
    if (isFirstMountRef.current || !initialMessage) return
    const conv = createConversation(courseKey)
    activeConvIdRef.current = conv.id
    hasTitledRef.current = false
    setConversations(getConversations(courseKey))
    setActiveConvId(conv.id)
    setMessages([])
    setUserHasSent(false)
    setHistoryOpen(false)
    setInput(initialMessage)
    onInitialMessageConsumed?.()
    setTimeout(() => textareaRef.current?.focus(), 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMessage])

  // ── Conversation switching ────────────────────────────────────────────────

  function selectConversation(id: string) {
    if (isResponding) return
    const conv = conversations.find((c) => c.id === id)
    if (!conv) return
    activeConvIdRef.current = id
    hasTitledRef.current = conv.title !== 'New conversation'
    setActiveConvId(id)
    setHistoryOpen(false)
    const loaded: Message[] = conv.messages.map((m) => ({
      id: crypto.randomUUID(),
      role: m.role,
      content: m.content,
      timestamp: m.timestamp,
    }))
    setMessages(loaded)
    setUserHasSent(loaded.length > 0)
    setNoticeDismissed(false)
  }

  function createNewConversation() {
    if (isResponding) return
    const conv = createConversation(courseKey)
    activeConvIdRef.current = conv.id
    hasTitledRef.current = false
    setConversations(getConversations(courseKey))
    setActiveConvId(conv.id)
    setMessages([])
    setUserHasSent(false)
    setHistoryOpen(false)
    setNoticeDismissed(false)
    triggerWelcome()
  }

  function handleDeleteConversation(id: string) {
    deleteConversation(courseKey, id)
    const updated = getConversations(courseKey)
    if (id === activeConvIdRef.current) {
      // switch to most recent remaining, or create new
      if (updated.length > 0) {
        selectConversation(updated[0].id)
        setConversations(updated)
      } else {
        const conv = createConversation(courseKey)
        activeConvIdRef.current = conv.id
        hasTitledRef.current = false
        setConversations([conv])
        setActiveConvId(conv.id)
        setMessages([])
        setUserHasSent(false)
        triggerWelcome()
      }
    } else {
      setConversations(updated)
    }
  }

  function handleRenameConversation(id: string, title: string) {
    renameConversation(courseKey, id, title)
    if (id === activeConvIdRef.current) hasTitledRef.current = true
    setConversations(getConversations(courseKey))
  }

  // ── Payload builder ───────────────────────────────────────────────────────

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
      isCompletedCourse: course?.enrollment_state === 'completed' || undefined,
      termName: course?.term?.name || undefined,
    }
  }

  // ── Core fetch helper ─────────────────────────────────────────────────────

  const fetchResponse = async (conversationMessages: Message[]) => {
    setIsResponding(true)
    setStreamingContent('')
    bufferRef.current = ''
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }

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
      let sseBuffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        sseBuffer += decoder.decode(value, { stream: true })
        const lines = sseBuffer.split('\n')
        sseBuffer = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const data = line.slice(6)
          if (data === '[DONE]') continue
          try {
            const parsed = JSON.parse(data) as { text?: string }
            if (parsed.text) {
              bufferRef.current += parsed.text
              streamHadContent = true
              if (rafRef.current === null) {
                rafRef.current = requestAnimationFrame(() => {
                  setStreamingContent(bufferRef.current)
                  rafRef.current = null
                })
              }
            }
          } catch {}
        }
      }

      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      setStreamingContent(bufferRef.current)

      const full = bufferRef.current
      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: full,
        timestamp: new Date().toISOString(),
      }
      const updatedMsgs = [...conversationMessages, assistantMsg]
      setMessages(updatedMsgs)
      pendingSaveRef.current = updatedMsgs
    } catch {
      const lastUserContent =
        [...conversationMessages].reverse().find((m) => m.role === 'user')?.content ?? ''

      if (streamHadContent) {
        const full = bufferRef.current
        const incompleteMsg: Message = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: full,
          type: 'incomplete',
          retryContent: lastUserContent,
          timestamp: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, incompleteMsg])
        // Save what we have up to the user message (without the incomplete response)
        pendingSaveRef.current = conversationMessages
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
        pendingSaveRef.current = conversationMessages
      }
    } finally {
      setIsResponding(false)
      setStreamingContent(null)
      if (pendingSaveRef.current) {
        persistMessages(pendingSaveRef.current)
        pendingSaveRef.current = null
      }
    }
  }

  // ── Welcome flow ──────────────────────────────────────────────────────────

  async function triggerWelcome() {
    const hiddenMsg: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: '__WELCOME__',
      hidden: true,
    }
    setMessages([hiddenMsg])
    setIsResponding(true)
    setStreamingContent('')

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload([hiddenMsg])),
      })

      if (!res.ok || !res.body) throw new Error('Welcome fetch failed')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      bufferRef.current = ''
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      let sseBuffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        sseBuffer += decoder.decode(value, { stream: true })
        const lines = sseBuffer.split('\n')
        sseBuffer = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const data = line.slice(6)
          if (data === '[DONE]') continue
          try {
            const parsed = JSON.parse(data) as { text?: string }
            if (parsed.text) {
              bufferRef.current += parsed.text
              if (rafRef.current === null) {
                rafRef.current = requestAnimationFrame(() => {
                  setStreamingContent(bufferRef.current)
                  rafRef.current = null
                })
              }
            }
          } catch {}
        }
      }

      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      setStreamingContent(bufferRef.current)

      const full = bufferRef.current
      const welcomeMsgs: Message[] = [
        hiddenMsg,
        { id: crypto.randomUUID(), role: 'assistant', content: full, timestamp: new Date().toISOString() },
      ]
      setMessages(welcomeMsgs)
      pendingSaveRef.current = welcomeMsgs
    } catch {
      const fallback = isOverview
        ? `Hi! I have access to all ${allCourses?.length ?? 0} of your enrolled courses. What would you like to know?`
        : `Hi! I've loaded your **${course?.name ?? ''}** data. What would you like to know?`
      const fallbackMsg: Message = { id: crypto.randomUUID(), role: 'assistant', content: fallback, timestamp: new Date().toISOString() }
      const fallbackMsgs: Message[] = [hiddenMsg, fallbackMsg]
      setMessages(fallbackMsgs)
      pendingSaveRef.current = fallbackMsgs
    } finally {
      setIsResponding(false)
      setStreamingContent(null)
      if (pendingSaveRef.current) {
        persistMessages(pendingSaveRef.current)
        pendingSaveRef.current = null
      }
    }
  }

  // ── Send / Retry ──────────────────────────────────────────────────────────

  const handleSend = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || isResponding) return

    if (!userHasSent) {
      setWelcomeExiting(true)
      setTimeout(() => {
        setUserHasSent(true)
        setWelcomeExiting(false)
      }, 150)
    }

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
    e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend(input)
    }
  }

  const handleRefresh = () => {
    setRefreshRotating(true)
    setTimeout(() => setRefreshRotating(false), 600)
    onRefresh()
  }

  // ── Derived state ─────────────────────────────────────────────────────────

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

  let metaText: string
  if (isOverview) {
    const totalAssignments = Object.values(allContexts ?? {})
      .flatMap((ctx) => (Array.isArray(ctx.assignments) ? ctx.assignments : []))
      .length
    const courseCount = allCourses?.length ?? 0
    metaText = `${totalAssignments} assignments · ${courseCount} courses`
  } else {
    const assignmentCount = context && Array.isArray(context.assignments) ? context.assignments.length : null
    const syllabusLoaded = context && context.syllabus !== null
    const metaParts: string[] = []
    if (assignmentCount !== null) metaParts.push(`${assignmentCount} assignment${assignmentCount !== 1 ? 's' : ''}`)
    if (syllabusLoaded) metaParts.push('Syllabus loaded')
    metaText = metaParts.join(' · ')
  }

  const visibleMessages = messages.filter((m) => !m.hidden)
  const showWelcome = !userHasSent && visibleMessages.some((m) => m.role === 'assistant')
  const chips = isOverview ? OVERVIEW_SUGGESTIONS : SUGGESTIONS
  const displayName = isOverview ? 'All Courses Overview' : (course?.name ?? '')
  const courseCode = isOverview ? 'All Courses' : (course?.course_code ?? '')

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full">

      {/* Course header bar */}
      <div
        className="shrink-0 border-b border-surface-primary bg-surface-primary flex items-center justify-between px-4 gap-4"
        style={{ height: 48 }}
      >
        {/* Left: history button (mobile) + code + name */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            className="md:hidden shrink-0 flex items-center justify-center rounded-md text-content-muted hover:text-content-secondary hover:bg-surface-tertiary transition-colors"
            style={{ width: 28, height: 28 }}
            onClick={() => setHistoryOpen(true)}
            aria-label="Open conversation history"
          >
            <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="15" y2="18" />
            </svg>
          </button>
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="font-bold text-accent shrink-0" style={{ fontSize: 13 }}>
              {courseCode}
            </span>
            {!isOverview && course && (
              <>
                <span className="text-content-muted shrink-0" style={{ fontSize: 13 }}>—</span>
                <span className="text-content-secondary truncate" style={{ fontSize: 13 }}>
                  {course.name}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: meta + refresh */}
        <div className="shrink-0 flex items-center gap-3">
          {metaText && (
            <>
              <span className="text-content-muted hidden sm:block" style={{ fontSize: 12 }}>
                {metaText}
              </span>
              <div className="hidden sm:block w-px bg-surface-secondary" style={{ height: 14 }} />
            </>
          )}
          <button
            onClick={handleRefresh}
            disabled={isResponding}
            className="flex items-center justify-center rounded-full text-content-muted hover:text-content-secondary hover:bg-surface-tertiary disabled:opacity-40 transition-colors"
            style={{ width: 28, height: 28 }}
            aria-label="Refresh course data"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={refreshRotating ? 'refresh-spin' : ''}
            >
              <path d="M23 4v6h-6" />
              <path d="M1 20v-6h6" />
              <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
            </svg>
          </button>
        </div>
      </div>

      {/* Tab bar */}
      {activeTab !== undefined && !isOverview && (
        <div
          className="shrink-0 flex border-b border-surface-primary overflow-x-auto"
          style={{ scrollbarWidth: 'none' }}
        >
          {COURSE_TABS.map((tab) => {
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange?.(tab.id)}
                style={{
                  fontSize: 13,
                  fontWeight: 500,
                  padding: '10px 16px',
                  border: 'none',
                  borderBottom: isActive ? '2px solid var(--accent-primary)' : '2px solid transparent',
                  color: isActive ? 'var(--accent-primary)' : 'var(--text-muted)',
                  marginBottom: -1,
                  background: 'none',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'color 0.15s ease',
                  outline: 'none',
                }}
                onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.color = 'var(--text-primary)' }}
                onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.color = 'var(--text-muted)' }}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      )}

      {/* Completed course banner */}
      {course?.enrollment_state === 'completed' && !isOverview && (
        <div
          className="shrink-0 flex items-center gap-2 px-4 py-2"
          style={{ backgroundColor: 'var(--bg-tertiary)', borderBottom: '1px solid var(--border-primary)' }}
        >
          <span style={{ fontSize: 13 }}>🎓</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Completed course{course.term?.name ? ` · ${course.term.name}` : ''}
          </span>
        </div>
      )}

      {/* Non-chat tab content */}
      {activeTab !== undefined && activeTab !== 'chat' ? (
        activeTab === 'files' && course ? (
          <FilesTab canvasUrl={canvasUrl ?? ''} token={token ?? ''} courseId={course.id} syllabusData={context?.syllabusData as SyllabusData | undefined} />
        ) : activeTab === 'grade' && context ? (
          <GradeCalculator
            context={context}
            isCompletedCourse={course?.enrollment_state === 'completed'}
            termName={course?.term?.name}
          />
        ) : activeTab === 'flashcards' && context && course ? (
          <FlashcardsTab context={context} courseId={course.id} />
        ) : activeTab === 'essay' && course && context ? (
          <EssayTab course={course} context={context} canvasUrl={canvasUrl ?? ''} token={token ?? ''} />
        ) : activeTab === 'announcements' && course ? (
          <AnnouncementsTab
            courseId={course.id}
            courseName={course.name}
            courseCode={course.course_code}
            canvasUrl={canvasUrl ?? ''}
            token={token ?? ''}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
            <p className="font-semibold text-content-primary" style={{ fontSize: 18 }}>
              {COURSE_TABS.find((t) => t.id === activeTab)?.label}
            </p>
            <p className="text-content-muted" style={{ fontSize: 13 }}>Coming soon</p>
          </div>
        )
      ) : (

        /* ── Chat area: two-column layout ──────────────────────────────── */
        <div className="flex flex-1 overflow-hidden">

          {/* Conversation panel (desktop) */}
          <div className="hidden md:flex h-full">
            <ConversationPanel
              conversations={conversations}
              activeConvId={activeConvId}
              isLocked={isResponding}
              onSelect={selectConversation}
              onNew={createNewConversation}
              onRename={handleRenameConversation}
              onDelete={handleDeleteConversation}
            />
          </div>

          {/* Chat content (messages + input) */}
          <div className="flex-1 flex flex-col overflow-hidden">

            {/* Message area */}
            <div className="flex-1 overflow-y-auto">
              <div
                className="mx-auto flex flex-col py-6"
                style={{ maxWidth: 760, padding: '24px 16px' }}
              >

                {/* Missing data notice */}
                {showNotice && (
                  <div
                    className="rounded-xl px-4 py-3 mb-5"
                    style={{
                      border: '1px solid var(--color-warning-border)',
                      backgroundColor: 'var(--color-warning-bg)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium mb-1" style={{ fontSize: 12, color: 'var(--color-warning)' }}>
                          Some course data may be missing — your professor may not have published everything yet.
                        </p>
                        <ul style={{ fontSize: 12, color: 'var(--color-warning)', opacity: 0.75 }}>
                          {missingData.map((item) => (
                            <li key={item}>· {item}</li>
                          ))}
                        </ul>
                      </div>
                      <button
                        onClick={() => setNoticeDismissed(true)}
                        className="shrink-0 leading-none"
                        style={{ fontSize: 14, color: 'var(--color-warning)', marginTop: 1 }}
                        aria-label="Dismiss"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                )}

                {/* Welcome state */}
                {showWelcome && (
                  <div className={`flex flex-col items-center text-center mb-8 mt-4${welcomeExiting ? ' welcome-exit' : ''}`}>
                    <div
                      className="flex items-center justify-center rounded-full mb-4"
                      style={{
                        width: 48,
                        height: 48,
                        background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-hover))',
                        boxShadow: 'var(--shadow-accent)',
                      }}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 20 20" fill="white" aria-hidden="true">
                        <path d="M10.394 2.08a1 1 0 00-.788 0l-7 3a1 1 0 000 1.84L5.25 8.051a.999.999 0 01.356-.257l4-1.714a1 1 0 11.788 1.838L7.667 9.088l1.94.831a1 1 0 00.787 0l7-3a1 1 0 000-1.838l-7-3zM3.31 9.397L5 10.12v4.102a8.969 8.969 0 00-1.05-.174 1 1 0 01-.89-.89 11.115 11.115 0 01.25-3.762zM9.3 16.573A9.026 9.026 0 007 14.935v-3.957l1.818.78a3 3 0 002.364 0l5.508-2.361a11.026 11.026 0 01.25 3.762 1 1 0 01-.89.89 8.968 8.968 0 00-5.35 2.524 1 1 0 01-1.4 0zM6 18a1 1 0 001-1v-2.065a8.935 8.935 0 00-2-.712V17a1 1 0 001 1z" />
                      </svg>
                    </div>
                    <h2 className="text-content-primary font-semibold" style={{ fontSize: 20 }}>
                      {displayName}
                    </h2>
                    <p className="text-content-secondary mt-1.5" style={{ fontSize: 13 }}>
                      {isOverview ? 'Ask me anything about your courses' : 'Ask me anything about this course'}
                    </p>

                    <div
                      className="grid mt-5 w-full"
                      style={{ gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, maxWidth: 480 }}
                    >
                      {chips.map((s, i) => (
                        <button
                          key={s}
                          onClick={() => handleSend(s)}
                          className="chip-enter text-left text-content-secondary hover:text-content-primary bg-surface-card border border-surface-primary hover:border-[var(--accent-primary)] hover:bg-surface-tertiary transition-all"
                          style={{
                            borderRadius: 'var(--radius-lg)',
                            padding: '10px 16px',
                            fontSize: 14,
                            transitionDuration: '0.15s',
                            animationDelay: `${i * 80}ms`,
                          }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Message list */}
                <div className="flex flex-col" style={{ gap: 20 }}>
                  {visibleMessages.map((msg) => {

                    // ── User message ────────────────────────────────────────
                    if (msg.role === 'user') {
                      return (
                        <div key={msg.id} className="flex flex-col items-end msg-enter-user">
                          <div
                            className="bg-user-bubble text-user-bubble whitespace-pre-wrap"
                            style={{
                              maxWidth: '75%',
                              padding: '10px 16px',
                              borderRadius: '18px 18px 4px 18px',
                              fontSize: 15,
                              lineHeight: 1.55,
                            }}
                          >
                            {msg.content}
                          </div>
                          {formatTime(msg.timestamp) && (
                            <span className="text-content-muted mt-1" style={{ fontSize: 11 }}>
                              {formatTime(msg.timestamp)}
                            </span>
                          )}
                        </div>
                      )
                    }

                    // ── Error message ───────────────────────────────────────
                    if (msg.type === 'error') {
                      return (
                        <div key={msg.id} className="flex items-start gap-3 msg-enter-ai">
                          <AiAvatar />
                          <div className="flex-1 min-w-0">
                            <div
                              className="rounded-xl px-4 py-3"
                              style={{
                                fontSize: 15,
                                border: '1px solid var(--color-error-border)',
                                backgroundColor: 'var(--color-error-bg)',
                              }}
                            >
                              <p style={{ color: 'var(--color-error)' }}>{msg.content}</p>
                              <button
                                onClick={() => handleRetry(msg.id)}
                                className="mt-2 underline underline-offset-2"
                                style={{ fontSize: 13, color: 'var(--color-error)' }}
                              >
                                Retry
                              </button>
                            </div>
                            {formatTime(msg.timestamp) && (
                              <span className="text-content-muted mt-1 block" style={{ fontSize: 11 }}>
                                {formatTime(msg.timestamp)}
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    }

                    // ── Incomplete message ──────────────────────────────────
                    if (msg.type === 'incomplete') {
                      return (
                        <div key={msg.id} className="flex items-start gap-3 msg-enter-ai">
                          <AiAvatar />
                          <div className="flex-1 min-w-0">
                            {msg.content && (
                              <div
                                className="prose-canvas"
                                dangerouslySetInnerHTML={{ __html: marked.parse(msg.content) as string }}
                              />
                            )}
                            <div className="flex items-center gap-2 mt-2 pt-2 border-t border-surface-primary">
                              <span className="text-content-muted" style={{ fontSize: 12 }}>Response incomplete</span>
                              <button
                                onClick={() => handleRetry(msg.id)}
                                className="text-accent hover:text-[var(--accent-hover)] underline underline-offset-2"
                                style={{ fontSize: 12 }}
                              >
                                Retry
                              </button>
                            </div>
                            {formatTime(msg.timestamp) && (
                              <span className="text-content-muted mt-1 block" style={{ fontSize: 11 }}>
                                {formatTime(msg.timestamp)}
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    }

                    // ── Quiz message ────────────────────────────────────────
                    const quiz = parseQuiz(msg.content)
                    if (quiz) {
                      return (
                        <div key={msg.id} className="flex items-start gap-3 msg-enter-ai">
                          <AiAvatar />
                          <div className="flex-1 min-w-0">
                            <QuizCard {...quiz} onRetry={handleSend} />
                            {formatTime(msg.timestamp) && (
                              <span className="text-content-muted mt-1 block" style={{ fontSize: 11 }}>
                                {formatTime(msg.timestamp)}
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    }

                    // ── Normal AI message ───────────────────────────────────
                    return (
                      <div key={msg.id} className="flex items-start gap-3 msg-enter-ai">
                        <AiAvatar />
                        <div className="flex-1 min-w-0">
                          <div
                            className="prose-canvas"
                            dangerouslySetInnerHTML={{ __html: marked.parse(msg.content) as string }}
                          />
                          {formatTime(msg.timestamp) && (
                            <span className="text-content-muted mt-1 block" style={{ fontSize: 11 }}>
                              {formatTime(msg.timestamp)}
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}

                  {/* Typing indicator */}
                  {isResponding && streamingContent === '' && <TypingDots />}

                  {/* Live streaming message */}
                  {isResponding && streamingContent !== null && streamingContent !== '' && (
                    <div className="flex items-start gap-3">
                      <AiAvatar />
                      <div className="flex-1 min-w-0">
                        <div
                          className="prose-canvas"
                          dangerouslySetInnerHTML={{ __html: marked.parse(streamingContent) as string }}
                        />
                        <span className="inline-block text-content-muted animate-blink select-none">▋</span>
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>
              </div>
            </div>

            {/* Input area */}
            <div className="shrink-0 relative" style={{ backgroundColor: 'var(--bg-primary)' }}>
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: -52,
                  left: 0,
                  right: 0,
                  height: 52,
                  background: 'linear-gradient(to bottom, transparent, var(--bg-primary))',
                  pointerEvents: 'none',
                }}
              />
              <div className="mx-auto" style={{ maxWidth: 760, padding: '12px 16px 20px' }}>
                <div className="input-chat">
                  <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                    disabled={isResponding}
                    placeholder="Message Canvas Amigo..."
                    rows={1}
                    className="w-full bg-transparent text-content-primary placeholder:text-content-muted resize-none focus:outline-none disabled:opacity-50 block"
                    style={{
                      minHeight: 48,
                      maxHeight: 200,
                      fontSize: 15,
                      lineHeight: 1.5,
                      padding: '12px 50px 12px 18px',
                    }}
                  />
                  <button
                    onClick={() => handleSend(input)}
                    disabled={isResponding || !input.trim()}
                    className="btn-send absolute flex items-center justify-center"
                    style={{
                      right: 10,
                      bottom: 8,
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      backgroundColor: input.trim() ? 'var(--accent-primary)' : 'var(--bg-tertiary)',
                      color: input.trim() ? '#ffffff' : 'var(--text-muted)',
                      border: 'none',
                      cursor: input.trim() && !isResponding ? 'pointer' : 'default',
                    }}
                    aria-label="Send message"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="12" y1="19" x2="12" y2="5" />
                      <polyline points="5 12 12 5 19 12" />
                    </svg>
                  </button>
                </div>
                <p className="text-center mt-2" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Canvas Amigo can make mistakes. Verify important dates on Canvas.
                </p>
              </div>
            </div>

          </div>

          {/* Mobile conversation drawer */}
          {historyOpen && (
            <div className="md:hidden fixed inset-0 z-50 flex" style={{ top: 0 }}>
              <div
                style={{
                  width: 260,
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: 'var(--bg-primary)',
                  boxShadow: '4px 0 24px rgba(0,0,0,0.2)',
                }}
              >
                <div
                  className="shrink-0 flex items-center justify-between px-4"
                  style={{ height: 48, borderBottom: '1px solid var(--border-primary)' }}
                >
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                    Conversations
                  </span>
                  <button
                    onClick={() => setHistoryOpen(false)}
                    style={{ color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
                <div className="flex-1 overflow-hidden">
                  <ConversationPanel
                    conversations={conversations}
                    activeConvId={activeConvId}
                    isLocked={isResponding}
                    onSelect={selectConversation}
                    onNew={createNewConversation}
                    onRename={handleRenameConversation}
                    onDelete={handleDeleteConversation}
                  />
                </div>
              </div>
              <div
                className="flex-1"
                style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}
                onClick={() => setHistoryOpen(false)}
              />
            </div>
          )}

        </div>
      )}

    </div>
  )
}
