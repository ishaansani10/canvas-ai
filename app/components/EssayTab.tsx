'use client'

import { marked } from 'marked'
import { useCallback, useEffect, useRef, useState } from 'react'

type EssayMode = 'brainstorm' | 'outline' | 'draft' | 'review' | 'improve'

type EssayMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
}

type Assignment = {
  id: number
  name: string
  due_at?: string | null
  points_possible?: number | null
  description?: string | null
}

type Props = {
  course: { id: number; name: string; course_code: string }
  context: {
    assignments: unknown
    syllabus: unknown
    announcements: unknown
    modules: unknown
    enrollment: unknown
    [key: string]: unknown
  }
  canvasUrl: string
  token: string
}

const MODES: { id: EssayMode; emoji: string; label: string }[] = [
  { id: 'brainstorm', emoji: '🧠', label: 'Brainstorm' },
  { id: 'outline',    emoji: '📋', label: 'Outline' },
  { id: 'draft',      emoji: '✍️', label: 'Draft' },
  { id: 'review',     emoji: '🔍', label: 'Review my writing' },
  { id: 'improve',    emoji: '✨', label: 'Improve' },
]

const MODE_PROMPTS: Record<EssayMode, string> = {
  brainstorm: '🧠 Help me brainstorm ideas for this assignment',
  outline:    '📋 Help me build an outline for this essay',
  draft:      '✍️ Write a full draft for this assignment',
  review:     '🔍 Review my writing and give feedback',
  improve:    '✨ Improve my writing',
}

function getAssignments(context: Props['context']): Assignment[] {
  if (!Array.isArray(context.assignments)) return []
  return context.assignments as Assignment[]
}

function formatDue(dueAt: string | null | undefined): string {
  if (!dueAt) return ''
  const d = new Date(dueAt)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function EssayTab({ course, context, canvasUrl, token }: Props) {
  const assignments = getAssignments(context)

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('')
  const [assignmentPrompt, setAssignmentPrompt] = useState('')
  const [mode, setMode] = useState<EssayMode>('brainstorm')
  const [workspaceText, setWorkspaceText] = useState('')
  const [messages, setMessages] = useState<EssayMessage[]>([])
  const [isResponding, setIsResponding] = useState(false)
  const [streamingContent, setStreamingContent] = useState('')
  const [undoText, setUndoText] = useState<string | null>(null)
  const [undoSecondsLeft, setUndoSecondsLeft] = useState(0)
  const [leftOpen, setLeftOpen] = useState(true)
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [copySuccess, setCopySuccess] = useState(false)

  const bufferRef = useRef('')
  const rafRef = useRef<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const lineNumbersRef = useRef<HTMLDivElement>(null)
  const chatBottomRef = useRef<HTMLDivElement>(null)
  const undoTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Sync line numbers scroll with textarea scroll
  const handleTextareaScroll = useCallback(() => {
    if (lineNumbersRef.current && textareaRef.current) {
      lineNumbersRef.current.scrollTop = textareaRef.current.scrollTop
    }
  }, [])

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamingContent])

  // Clear undo timer on unmount
  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearInterval(undoTimerRef.current)
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  // When assignment is selected from dropdown, populate prompt from description
  const handleAssignmentSelect = useCallback((id: string) => {
    setSelectedAssignmentId(id)
    if (!id) {
      setAssignmentPrompt('')
      return
    }
    const found = assignments.find((a) => String(a.id) === id)
    if (found?.description) {
      // Strip HTML tags from description
      const stripped = found.description.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
      setAssignmentPrompt(stripped.slice(0, 2000))
    } else if (found?.name) {
      setAssignmentPrompt(found.name)
    }
  }, [assignments])

  const sendMessage = useCallback(async () => {
    if (isResponding) return

    const userContent = MODE_PROMPTS[mode]
    const newUserMsg: EssayMessage = { id: Date.now().toString(), role: 'user', content: userContent }
    const nextMessages = [...messages, newUserMsg]
    setMessages(nextMessages)
    setIsResponding(true)
    setStreamingContent('')
    bufferRef.current = ''

    const apiMessages = nextMessages.map((m) => ({ role: m.role, content: m.content }))

    try {
      const res = await fetch('/api/essay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          assignmentPrompt,
          userText: workspaceText,
          courseContext: context,
          messages: apiMessages,
        }),
      })

      if (!res.ok || !res.body) throw new Error(`Request failed: ${res.status}`)

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let sseBuffer = ''

      const flush = () => {
        setStreamingContent(bufferRef.current)
        rafRef.current = null
      }

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        sseBuffer += decoder.decode(value, { stream: true })
        const lines = sseBuffer.split('\n')
        sseBuffer = lines.pop() ?? ''

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const payload = line.slice(6)
          if (payload === '[DONE]') continue
          try {
            const parsed = JSON.parse(payload) as { text: string }
            bufferRef.current += parsed.text
            if (!rafRef.current) {
              rafRef.current = requestAnimationFrame(flush)
            }
          } catch { /* ignore malformed chunk */ }
        }
      }

      // Flush remaining
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      const finalContent = bufferRef.current

      const assistantMsg: EssayMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: finalContent,
      }
      setMessages((prev) => [...prev, assistantMsg])
      setStreamingContent('')
      bufferRef.current = ''
    } catch (err) {
      const errMsg: EssayMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `Something went wrong: ${err instanceof Error ? err.message : 'Unknown error'}`,
      }
      setMessages((prev) => [...prev, errMsg])
      setStreamingContent('')
      bufferRef.current = ''
    } finally {
      setIsResponding(false)
    }
  }, [isResponding, mode, messages, assignmentPrompt, workspaceText, context])

  const handlePasteToWorkspace = useCallback((content: string) => {
    // Strip the [DRAFT] marker
    const text = content.replace(/^\[DRAFT\]\n?/, '').trim()
    setWorkspaceText(text)
  }, [])

  const handleReplaceWithUndo = useCallback((content: string, previousText: string) => {
    const text = content.replace(/^\[IMPROVED VERSION\]\n?/, '').trim()
    setUndoText(previousText)
    setWorkspaceText(text)
    setUndoSecondsLeft(10)

    if (undoTimerRef.current) clearInterval(undoTimerRef.current)
    undoTimerRef.current = setInterval(() => {
      setUndoSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(undoTimerRef.current!)
          undoTimerRef.current = null
          setUndoText(null)
          return 0
        }
        return prev - 1
      })
    }, 1000)
  }, [])

  const handleUndo = useCallback(() => {
    if (undoText !== null) {
      setWorkspaceText(undoText)
      setUndoText(null)
      setUndoSecondsLeft(0)
      if (undoTimerRef.current) {
        clearInterval(undoTimerRef.current)
        undoTimerRef.current = null
      }
    }
  }, [undoText])

  const handleCopy = useCallback(() => {
    if (!workspaceText) return
    navigator.clipboard.writeText(workspaceText).then(() => {
      setCopySuccess(true)
      setTimeout(() => setCopySuccess(false), 2000)
    })
  }, [workspaceText])

  const handleClearConfirm = useCallback(() => {
    setWorkspaceText('')
    setConfirmingClear(false)
    setUndoText(null)
    if (undoTimerRef.current) clearInterval(undoTimerRef.current)
  }, [])

  const wordCount = workspaceText.trim() ? workspaceText.trim().split(/\s+/).length : 0
  const charCount = workspaceText.length

  const lineCount = workspaceText.split('\n').length || 1

  const renderMessageContent = (content: string) => {
    return { __html: marked(content, { breaks: true }) as string }
  }

  const isDraft = (content: string) => content.trimStart().startsWith('[DRAFT]')
  const isImproved = (content: string) => content.trimStart().startsWith('[IMPROVED VERSION]')

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'hidden',
        position: 'relative',
        backgroundColor: 'var(--bg-primary)',
      }}
    >
      {/* Mobile top toggle */}
      <div
        className="flex md:hidden items-center px-4 py-2 border-b"
        style={{ borderColor: 'var(--border-primary)', backgroundColor: 'var(--bg-secondary)' }}
      >
        <button
          onClick={() => setLeftOpen((v) => !v)}
          style={{
            fontSize: 13,
            color: 'var(--accent-primary)',
            fontWeight: 600,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 0,
          }}
        >
          {leftOpen ? '▲ Hide context' : '▼ Show context & tools'}
        </button>
      </div>

      {/* Main split layout */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

        {/* ── Left Panel ── */}
        <div
          style={{
            width: leftOpen ? '40%' : '0',
            minWidth: leftOpen ? 280 : 0,
            maxWidth: leftOpen ? 420 : 0,
            flexShrink: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            borderRight: '1px solid var(--border-primary)',
            backgroundColor: 'var(--bg-secondary)',
            transition: 'width 0.2s ease, min-width 0.2s ease',
          }}
          className="hidden md:flex"
        >
          <LeftPanel
            assignments={assignments}
            selectedAssignmentId={selectedAssignmentId}
            onAssignmentSelect={handleAssignmentSelect}
            assignmentPrompt={assignmentPrompt}
            onAssignmentPromptChange={setAssignmentPrompt}
            mode={mode}
            onModeChange={setMode}
            messages={messages}
            streamingContent={streamingContent}
            isResponding={isResponding}
            onAsk={sendMessage}
            onPasteToWorkspace={handlePasteToWorkspace}
            onReplaceWithUndo={handleReplaceWithUndo}
            workspaceText={workspaceText}
            renderMessageContent={renderMessageContent}
            isDraft={isDraft}
            isImproved={isImproved}
            chatBottomRef={chatBottomRef}
          />
        </div>

        {/* Mobile left panel (shown when leftOpen) */}
        {leftOpen && (
          <div
            className="flex md:hidden"
            style={{
              position: 'absolute',
              top: 40,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 10,
              backgroundColor: 'var(--bg-secondary)',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <LeftPanel
              assignments={assignments}
              selectedAssignmentId={selectedAssignmentId}
              onAssignmentSelect={handleAssignmentSelect}
              assignmentPrompt={assignmentPrompt}
              onAssignmentPromptChange={setAssignmentPrompt}
              mode={mode}
              onModeChange={setMode}
              messages={messages}
              streamingContent={streamingContent}
              isResponding={isResponding}
              onAsk={sendMessage}
              onPasteToWorkspace={handlePasteToWorkspace}
              onReplaceWithUndo={handleReplaceWithUndo}
              workspaceText={workspaceText}
              renderMessageContent={renderMessageContent}
              isDraft={isDraft}
              isImproved={isImproved}
              chatBottomRef={chatBottomRef}
            />
          </div>
        )}

        {/* ── Right Panel: Workspace ── */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            backgroundColor: 'var(--bg-primary)',
          }}
        >
          {/* Workspace toolbar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 16px',
              borderBottom: '1px solid var(--border-primary)',
              backgroundColor: 'var(--bg-secondary)',
              flexShrink: 0,
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
              Writing Workspace
            </span>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {/* Undo banner */}
              {undoText !== null && (
                <button
                  onClick={handleUndo}
                  style={{
                    fontSize: 12,
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--color-warning-border)',
                    backgroundColor: 'var(--color-warning-bg)',
                    color: 'var(--color-warning)',
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  Undo ({undoSecondsLeft}s)
                </button>
              )}

              {/* Copy button */}
              <button
                onClick={handleCopy}
                disabled={!workspaceText}
                style={{
                  fontSize: 12,
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid var(--border-primary)',
                  backgroundColor: copySuccess ? 'var(--color-success-bg)' : 'var(--bg-card)',
                  color: copySuccess ? 'var(--color-success)' : 'var(--text-secondary)',
                  cursor: workspaceText ? 'pointer' : 'not-allowed',
                  opacity: workspaceText ? 1 : 0.4,
                  transition: 'background-color 0.2s',
                }}
              >
                {copySuccess ? 'Copied!' : 'Copy'}
              </button>

              {/* Clear button with inline confirmation */}
              {confirmingClear ? (
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Clear all?</span>
                  <button
                    onClick={handleClearConfirm}
                    style={{
                      fontSize: 12,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: '1px solid var(--color-error-border)',
                      backgroundColor: 'var(--color-error-bg)',
                      color: 'var(--color-error)',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    Yes, clear
                  </button>
                  <button
                    onClick={() => setConfirmingClear(false)}
                    style={{
                      fontSize: 12,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: '1px solid var(--border-primary)',
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  onClick={() => setConfirmingClear(true)}
                  disabled={!workspaceText}
                  style={{
                    fontSize: 12,
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border-primary)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-secondary)',
                    cursor: workspaceText ? 'pointer' : 'not-allowed',
                    opacity: workspaceText ? 1 : 0.4,
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Editor area */}
          <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
            {/* Line numbers */}
            <div
              ref={lineNumbersRef}
              style={{
                width: 40,
                flexShrink: 0,
                overflowY: 'hidden',
                backgroundColor: 'var(--bg-secondary)',
                borderRight: '1px solid var(--border-primary)',
                padding: '16px 0',
                userSelect: 'none',
                fontFamily: 'var(--font-mono, monospace)',
                fontSize: 12,
                lineHeight: '1.6',
                color: 'var(--text-muted)',
                textAlign: 'right',
                paddingRight: 8,
              }}
            >
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i} style={{ height: '1.6em' }}>{i + 1}</div>
              ))}
            </div>

            {/* Textarea */}
            <textarea
              ref={textareaRef}
              value={workspaceText}
              onChange={(e) => setWorkspaceText(e.target.value)}
              onScroll={handleTextareaScroll}
              placeholder="Start writing here, or ask the AI on the left to draft something for you…"
              spellCheck
              style={{
                flex: 1,
                resize: 'none',
                border: 'none',
                outline: 'none',
                padding: '16px',
                fontFamily: 'var(--font-mono, monospace)',
                fontSize: 14,
                lineHeight: '1.6',
                backgroundColor: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                overflowY: 'auto',
              }}
            />
          </div>

          {/* Word/char count */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              padding: '6px 16px',
              borderTop: '1px solid var(--border-primary)',
              backgroundColor: 'var(--bg-secondary)',
              flexShrink: 0,
            }}
          >
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {wordCount} word{wordCount !== 1 ? 's' : ''} · {charCount} char{charCount !== 1 ? 's' : ''}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ── Left Panel sub-component ── */

type LeftPanelProps = {
  assignments: Assignment[]
  selectedAssignmentId: string
  onAssignmentSelect: (id: string) => void
  assignmentPrompt: string
  onAssignmentPromptChange: (v: string) => void
  mode: EssayMode
  onModeChange: (m: EssayMode) => void
  messages: EssayMessage[]
  streamingContent: string
  isResponding: boolean
  onAsk: () => void
  onPasteToWorkspace: (content: string) => void
  onReplaceWithUndo: (content: string, previousText: string) => void
  workspaceText: string
  renderMessageContent: (content: string) => { __html: string }
  isDraft: (content: string) => boolean
  isImproved: (content: string) => boolean
  chatBottomRef: React.RefObject<HTMLDivElement | null>
}

function LeftPanel({
  assignments,
  selectedAssignmentId,
  onAssignmentSelect,
  assignmentPrompt,
  onAssignmentPromptChange,
  mode,
  onModeChange,
  messages,
  streamingContent,
  isResponding,
  onAsk,
  onPasteToWorkspace,
  onReplaceWithUndo,
  workspaceText,
  renderMessageContent,
  isDraft,
  isImproved,
  chatBottomRef,
}: LeftPanelProps) {
  const selectedAssignment = assignments.find((a) => String(a.id) === selectedAssignmentId)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Scrollable top section */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Assignment selector */}
        <div>
          <label
            style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}
          >
            Assignment
          </label>

          {assignments.length > 0 && (
            <select
              value={selectedAssignmentId}
              onChange={(e) => onAssignmentSelect(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--border-primary)',
                backgroundColor: 'var(--bg-input)',
                color: 'var(--text-primary)',
                fontSize: 13,
                marginBottom: 8,
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              <option value="">— Select an assignment —</option>
              {assignments.map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name}
                  {a.due_at ? ` (due ${formatDue(a.due_at)})` : ''}
                </option>
              ))}
            </select>
          )}

          {selectedAssignment && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6 }}>
              {selectedAssignment.points_possible != null && (
                <span>{selectedAssignment.points_possible} pts</span>
              )}
              {selectedAssignment.points_possible != null && selectedAssignment.due_at && ' · '}
              {selectedAssignment.due_at && (
                <span>Due {formatDue(selectedAssignment.due_at)}</span>
              )}
            </div>
          )}

          <textarea
            value={assignmentPrompt}
            onChange={(e) => onAssignmentPromptChange(e.target.value)}
            placeholder={
              assignments.length > 0
                ? 'Assignment details will appear here — or type your own prompt…'
                : 'Paste or type your assignment prompt here…'
            }
            rows={4}
            style={{
              width: '100%',
              resize: 'vertical',
              padding: '8px 10px',
              borderRadius: 8,
              border: '1px solid var(--border-primary)',
              backgroundColor: 'var(--bg-input)',
              color: 'var(--text-primary)',
              fontSize: 13,
              lineHeight: '1.5',
              outline: 'none',
              boxSizing: 'border-box',
              fontFamily: 'inherit',
            }}
          />
        </div>

        {/* Mode selector */}
        <div>
          <label
            style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}
          >
            Mode
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {MODES.map((m) => {
              const isActive = mode === m.id
              return (
                <button
                  key={m.id}
                  onClick={() => onModeChange(m.id)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 20,
                    fontSize: 12,
                    fontWeight: isActive ? 600 : 400,
                    border: isActive
                      ? '1.5px solid var(--accent-primary)'
                      : '1.5px solid var(--border-primary)',
                    backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-card)',
                    color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {m.emoji} {m.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Chat history */}
        {messages.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div
                    key={msg.id}
                    style={{
                      fontSize: 12,
                      color: 'var(--text-muted)',
                      fontStyle: 'italic',
                    }}
                  >
                    {msg.content}
                  </div>
                )
              }

              const hasDraft = isDraft(msg.content)
              const hasImproved = isImproved(msg.content)

              return (
                <div
                  key={msg.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border-primary)',
                    fontSize: 13,
                    lineHeight: '1.6',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div
                    className="prose-essay"
                    dangerouslySetInnerHTML={renderMessageContent(
                      msg.content
                        .replace(/^\[DRAFT\]\n?/, '')
                        .replace(/^\[IMPROVED VERSION\]\n?/, ''),
                    )}
                  />

                  {hasDraft && (
                    <button
                      onClick={() => onPasteToWorkspace(msg.content)}
                      style={{
                        marginTop: 10,
                        fontSize: 12,
                        padding: '5px 12px',
                        borderRadius: 6,
                        border: '1px solid var(--accent-primary)',
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-primary)',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      Paste to workspace →
                    </button>
                  )}

                  {hasImproved && (
                    <button
                      onClick={() => onReplaceWithUndo(msg.content, workspaceText)}
                      style={{
                        marginTop: 10,
                        fontSize: 12,
                        padding: '5px 12px',
                        borderRadius: 6,
                        border: '1px solid var(--accent-primary)',
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-primary)',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      Replace my text →
                    </button>
                  )}
                </div>
              )
            })}

            {/* Streaming response */}
            {streamingContent && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-primary)',
                  fontSize: 13,
                  lineHeight: '1.6',
                  color: 'var(--text-primary)',
                }}
              >
                <div
                  className="prose-essay"
                  dangerouslySetInnerHTML={renderMessageContent(
                    streamingContent
                      .replace(/^\[DRAFT\]\n?/, '')
                      .replace(/^\[IMPROVED VERSION\]\n?/, ''),
                  )}
                />
                <span
                  style={{
                    display: 'inline-block',
                    width: 6,
                    height: 14,
                    backgroundColor: 'var(--accent-primary)',
                    marginLeft: 2,
                    animation: 'blink 1s step-end infinite',
                    verticalAlign: 'middle',
                  }}
                />
              </div>
            )}

            <div ref={chatBottomRef} />
          </div>
        )}

        {/* Empty state */}
        {messages.length === 0 && !isResponding && (
          <div
            style={{
              padding: '20px 0',
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontSize: 13,
            }}
          >
            Select a mode and click <strong style={{ color: 'var(--text-secondary)' }}>Ask the AI</strong> to get started.
          </div>
        )}
      </div>

      {/* Ask button — pinned to bottom */}
      <div
        style={{
          padding: '12px 16px',
          borderTop: '1px solid var(--border-primary)',
          backgroundColor: 'var(--bg-secondary)',
          flexShrink: 0,
        }}
      >
        <button
          onClick={onAsk}
          disabled={isResponding}
          style={{
            width: '100%',
            padding: '10px 16px',
            borderRadius: 10,
            border: 'none',
            backgroundColor: isResponding ? 'var(--text-muted)' : 'var(--accent-primary)',
            color: '#fff',
            fontSize: 14,
            fontWeight: 600,
            cursor: isResponding ? 'not-allowed' : 'pointer',
            transition: 'background-color 0.15s ease',
          }}
        >
          {isResponding ? 'Thinking…' : '✦ Ask the AI'}
        </button>
      </div>
    </div>
  )
}
