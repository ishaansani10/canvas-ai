'use client'

import { useState } from 'react'
import type { Conversation } from '../lib/conversationStore'

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  const wks = Math.floor(days / 7)
  if (wks < 5) return `${wks}w ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

type Props = {
  conversations: Conversation[]
  activeConvId: string | null
  isLocked: boolean
  onSelect: (id: string) => void
  onNew: () => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string) => void
}

export default function ConversationPanel({
  conversations,
  activeConvId,
  isLocked,
  onSelect,
  onNew,
  onRename,
  onDelete,
}: Props) {
  const [search, setSearch] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const filtered = conversations.filter((c) =>
    c.title.toLowerCase().includes(search.toLowerCase()),
  )

  function startRename(conv: Conversation) {
    setMenuOpenId(null)
    setDeletingId(null)
    setRenamingId(conv.id)
    setRenameValue(conv.title)
  }

  function commitRename() {
    if (renamingId && renameValue.trim()) {
      onRename(renamingId, renameValue.trim())
    }
    setRenamingId(null)
  }

  function startDelete(id: string) {
    setMenuOpenId(null)
    setDeletingId(id)
  }

  return (
    <div
      className="flex flex-col h-full shrink-0"
      style={{
        width: 220,
        borderRight: '1px solid var(--border-primary)',
        backgroundColor: 'var(--bg-primary)',
      }}
      onClick={() => setMenuOpenId(null)}
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between px-3 pt-3 pb-2">
        <span
          style={{
            fontSize: 10,
            fontWeight: 600,
            color: 'var(--text-muted)',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }}
        >
          Conversations
        </span>
        <button
          onClick={onNew}
          disabled={isLocked}
          title="New conversation"
          style={{
            width: 26,
            height: 26,
            borderRadius: 6,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
            cursor: isLocked ? 'default' : 'pointer',
            opacity: isLocked ? 0.4 : 1,
            background: 'none',
            border: 'none',
          }}
          onMouseEnter={(e) => {
            if (!isLocked) (e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)'
          }}
          onMouseLeave={(e) => {
            ;(e.currentTarget as HTMLElement).style.backgroundColor = ''
          }}
        >
          <svg
            width="14"
            height="14"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
          </svg>
        </button>
      </div>

      {/* Search */}
      <div className="shrink-0 px-3 pb-2">
        <div className="relative">
          <svg
            className="absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
            width="11"
            height="11"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ color: 'var(--text-muted)' }}
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            style={{
              width: '100%',
              paddingLeft: 26,
              paddingRight: 8,
              height: 28,
              fontSize: 12,
              borderRadius: 6,
              backgroundColor: 'var(--bg-tertiary)',
              color: 'var(--text-primary)',
              border: 'none',
              outline: 'none',
            }}
          />
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
        {conversations.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center h-full px-4 text-center"
            style={{ gap: 8 }}
          >
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No conversations yet</p>
            <button
              onClick={onNew}
              style={{
                fontSize: 12,
                color: 'var(--accent-primary)',
                cursor: 'pointer',
                background: 'none',
                border: 'none',
              }}
            >
              Start a new chat →
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-3 py-3" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            No conversations matching &ldquo;{search}&rdquo;
          </p>
        ) : (
          filtered.map((conv) => {
            const isActive = conv.id === activeConvId
            const isRenaming = renamingId === conv.id
            const isDeleting = deletingId === conv.id
            const isMenuOpen = menuOpenId === conv.id
            const isHovered = hoveredId === conv.id
            const isStale =
              Date.now() - new Date(conv.updatedAt).getTime() > THREE_DAYS_MS

            return (
              <div
                key={conv.id}
                className="relative"
                style={{
                  backgroundColor: isActive ? 'var(--accent-soft)' : '',
                  borderLeft: isActive
                    ? '2px solid var(--accent-primary)'
                    : '2px solid transparent',
                }}
                onMouseEnter={() => setHoveredId(conv.id)}
                onMouseLeave={() => {
                  setHoveredId(null)
                  if (!isActive) {
                    const el = document.getElementById(`conv-row-${conv.id}`)
                    if (el) el.style.backgroundColor = ''
                  }
                }}
              >
                <div
                  id={`conv-row-${conv.id}`}
                  className="flex items-start px-3 py-2 cursor-pointer"
                  style={{
                    paddingLeft: isActive ? 10 : 11,
                    backgroundColor: isHovered && !isActive ? 'var(--bg-tertiary)' : '',
                  }}
                  onClick={() => {
                    if (!isRenaming && !isDeleting && !isLocked) onSelect(conv.id)
                  }}
                >
                  {/* Title / rename input */}
                  <div className="flex-1 min-w-0 pr-1">
                    {isRenaming ? (
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            commitRename()
                          }
                          if (e.key === 'Escape') setRenamingId(null)
                        }}
                        onBlur={commitRename}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          width: '100%',
                          fontSize: 12,
                          fontWeight: 500,
                          borderRadius: 4,
                          padding: '2px 4px',
                          border: '1px solid var(--accent-primary)',
                          backgroundColor: 'var(--bg-primary)',
                          color: 'var(--text-primary)',
                          outline: 'none',
                        }}
                      />
                    ) : (
                      <p
                        style={{
                          fontSize: 12,
                          fontWeight: 500,
                          color: isActive ? 'var(--accent-primary)' : 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {conv.title}
                      </p>
                    )}
                    <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>
                      {relativeTime(conv.updatedAt)}
                    </p>
                    {isStale && !isRenaming && (
                      <p
                        style={{
                          fontSize: 9,
                          color: 'var(--text-muted)',
                          marginTop: 1,
                          lineHeight: 1.3,
                          opacity: 0.65,
                        }}
                      >
                        Canvas data refreshed — some details may have changed
                      </p>
                    )}

                    {/* Inline delete confirm */}
                    {isDeleting && (
                      <div
                        className="flex items-center gap-2 mt-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span style={{ fontSize: 10, color: 'var(--color-error)' }}>Delete?</span>
                        <button
                          onClick={() => {
                            onDelete(conv.id)
                            setDeletingId(null)
                          }}
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            color: 'var(--color-error)',
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          Yes
                        </button>
                        <button
                          onClick={() => setDeletingId(null)}
                          style={{
                            fontSize: 10,
                            color: 'var(--text-muted)',
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  {/* ··· button */}
                  {!isRenaming && !isDeleting && (
                    <button
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 4,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-muted)',
                        marginTop: 1,
                        flexShrink: 0,
                        visibility: isHovered || isMenuOpen ? 'visible' : 'hidden',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                      }}
                      onClick={(e) => {
                        e.stopPropagation()
                        setMenuOpenId(isMenuOpen ? null : conv.id)
                        setDeletingId(null)
                      }}
                    >
                      <svg
                        width="12"
                        height="12"
                        fill="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <circle cx="12" cy="5" r="1.5" />
                        <circle cx="12" cy="12" r="1.5" />
                        <circle cx="12" cy="19" r="1.5" />
                      </svg>
                    </button>
                  )}
                </div>

                {/* Context menu */}
                {isMenuOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      right: 4,
                      top: 30,
                      zIndex: 20,
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-primary)',
                      borderRadius: 8,
                      boxShadow: 'var(--shadow-md)',
                      minWidth: 110,
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => startRename(conv)}
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        padding: '8px 12px',
                        fontSize: 12,
                        color: 'var(--text-primary)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        borderRadius: '8px 8px 0 0',
                      }}
                      onMouseEnter={(e) => {
                        ;(e.currentTarget as HTMLElement).style.backgroundColor =
                          'var(--bg-tertiary)'
                      }}
                      onMouseLeave={(e) => {
                        ;(e.currentTarget as HTMLElement).style.backgroundColor = ''
                      }}
                    >
                      Rename
                    </button>
                    <button
                      onClick={() => startDelete(conv.id)}
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        padding: '8px 12px',
                        fontSize: 12,
                        color: 'var(--color-error)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        borderRadius: '0 0 8px 8px',
                      }}
                      onMouseEnter={(e) => {
                        ;(e.currentTarget as HTMLElement).style.backgroundColor =
                          'var(--color-error-bg)'
                      }}
                      onMouseLeave={(e) => {
                        ;(e.currentTarget as HTMLElement).style.backgroundColor = ''
                      }}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
