'use client'

import { useEffect, useRef, useState } from 'react'

// ── Types ─────────────────────────────────────────────────────────────────────

type FolderItem = {
  id: number
  name: string
  full_name: string
  parent_folder_id: number | null
  files_count: number
  folders_count: number
}

type FileItem = {
  id: number
  display_name: string
  filename: string
  'content-type': string
  size: number
  updated_at: string
  url: string
  mime_class: string
}

type BreadcrumbEntry = { id: number; name: string }

type SyllabusData = {
  syllabusSource: 'syllabus_body' | 'page' | 'file' | 'module' | 'not_found'
  syllabusHtml?: string
  syllabusText?: string
  syllabusFileName?: string
  syllabusFileUrl?: string
  syllabusContentType?: string
  syllabusSearched: boolean
}

type Props = {
  canvasUrl: string
  token: string
  courseId: number
  syllabusData?: SyllabusData | null
}

// ── Formatting ────────────────────────────────────────────────────────────────

function formatSize(bytes: number): string {
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`
  if (bytes >= 1_024)     return `${Math.round(bytes / 1_024)} KB`
  return `${bytes} B`
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60_000)
  const hrs  = Math.floor(diff / 3_600_000)
  const days = Math.floor(diff / 86_400_000)
  if (mins < 1)   return 'Just now'
  if (mins < 60)  return `${mins}m ago`
  if (hrs  < 24)  return `${hrs}h ago`
  if (days === 1)  return 'Yesterday'
  if (days < 7)    return `${days} days ago`
  if (days < 30)   return `${Math.floor(days / 7)} weeks ago`
  if (days < 365)  return `${Math.floor(days / 30)} months ago`
  return `${Math.floor(days / 365)} years ago`
}

// ── Icons ─────────────────────────────────────────────────────────────────────

function FolderIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" style={{ flexShrink: 0 }}>
      <path
        d="M2 4.5A1.5 1.5 0 013.5 3h3.75l1.5 1.5H14.5A1.5 1.5 0 0116 6v7a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 012 13V4.5z"
        fill="#fbbf24"
        stroke="#f59e0b"
        strokeWidth="1.1"
      />
    </svg>
  )
}

const FILE_COLORS: Record<string, string> = {
  pdf:          '#ef4444',
  presentation: '#f97316',
  doc:          '#3b82f6',
  image:        '#22c55e',
  video:        '#a855f7',
  audio:        '#06b6d4',
}

function FileIcon({ mimeClass }: { mimeClass: string }) {
  const color = FILE_COLORS[mimeClass] ?? '#9ca3af'
  const bg    = color + '22'

  if (mimeClass === 'image') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
        <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill={bg} stroke={color} strokeWidth="1.2" />
        <circle cx="5.2" cy="5.8" r="1.1" fill={color} />
        <path d="M1.5 11l3.5-3.5 2.5 2.5 2-2 4 4" stroke={color} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  if (mimeClass === 'video') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
        <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill={bg} stroke={color} strokeWidth="1.2" />
        <path d="M6.5 5.5l5 2.5-5 2.5V5.5z" fill={color} />
      </svg>
    )
  }

  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
      <path d="M3 1.5h6.5l3 3V14a.5.5 0 01-.5.5H3a.5.5 0 01-.5-.5V2a.5.5 0 01.5-.5z" fill={bg} stroke={color} strokeWidth="1.2" />
      <path d="M9.5 1.5v3h3" stroke={color} strokeWidth="1.2" />
      <line x1="5" y1="8"   x2="11" y2="8"   stroke={color} strokeWidth="1" strokeLinecap="round" />
      <line x1="5" y1="10.5" x2="9"  y2="10.5" stroke={color} strokeWidth="1" strokeLinecap="round" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )
}

function EyeIcon() {
  return (
    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function SmallSpinner() {
  return (
    <svg className="spinner-pulse" width="14" height="14" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  )
}

function EmptyIcon() {
  return (
    <svg width="52" height="52" fill="none" viewBox="0 0 52 52">
      <rect x="6" y="14" width="40" height="28" rx="3" stroke="var(--text-muted)" strokeWidth="2" />
      <path d="M6 22h40" stroke="var(--text-muted)" strokeWidth="2" />
      <path d="M6 22v-4a3 3 0 013-3h9l4 4" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" />
      <line x1="20" y1="32" x2="32" y2="32" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" />
      <line x1="22" y1="36.5" x2="30" y2="36.5" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

// ── SyllabusCard ──────────────────────────────────────────────────────────────

type SyllabusCardProps = {
  data: SyllabusData
  onDownload: () => void
  onPreview: () => void
}

function SyllabusCard({ data, onDownload, onPreview }: SyllabusCardProps) {
  const ct = (data.syllabusContentType ?? '').toLowerCase()
  const name = (data.syllabusFileName ?? '').toLowerCase()
  const isPdf = ct.includes('pdf') || name.endsWith('.pdf')

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 16px',
        marginBottom: 16,
        backgroundColor: 'var(--accent-soft)',
        border: '1px solid var(--accent-primary)',
        borderLeft: '3px solid var(--accent-primary)',
        borderRadius: 'var(--radius-xl)',
      }}
    >
      <span style={{ fontSize: 20, flexShrink: 0 }}>📄</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          Course Syllabus
        </p>
        <p
          style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {data.syllabusFileName}
        </p>
      </div>
      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
        {isPdf && (
          <button
            onClick={onPreview}
            title="Preview"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              height: 30,
              paddingLeft: 10,
              paddingRight: 10,
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--accent-primary)',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 500,
              color: 'var(--accent-primary)',
              background: 'transparent',
              transition: 'background-color 0.12s ease',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--accent-soft)' }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent' }}
          >
            <EyeIcon />
            Preview
          </button>
        )}
        <button
          onClick={onDownload}
          title="Download"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            height: 30,
            paddingLeft: 10,
            paddingRight: 10,
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--accent-primary)',
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--accent-primary)',
            background: 'transparent',
            transition: 'background-color 0.12s ease',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--accent-soft)' }}
          onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent' }}
        >
          <DownloadIcon />
          Download
        </button>
      </div>
    </div>
  )
}

// ── FileRow ───────────────────────────────────────────────────────────────────

type FileRowProps = {
  file: FileItem
  isDownloading: boolean
  onDownload: (file: FileItem) => void
  onPreview: (file: FileItem) => void
}

function FileRow({ file, isDownloading, onDownload, onPreview }: FileRowProps) {
  const [hovered, setHovered] = useState(false)
  const isPdf = file.mime_class === 'pdf'

  return (
    <tr
      style={{
        borderBottom: '1px solid var(--border-primary)',
        backgroundColor: hovered ? 'var(--bg-tertiary)' : 'transparent',
        transition: 'background-color 0.1s ease',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Name */}
      <td style={{ padding: '10px 16px 10px 0', verticalAlign: 'middle' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <FileIcon mimeClass={file.mime_class} />
          <button
            onClick={() => onDownload(file)}
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: 'var(--text-primary)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              textAlign: 'left',
              maxWidth: 340,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              transition: 'color 0.12s ease',
              padding: 0,
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--accent-primary)' }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-primary)' }}
          >
            {file.display_name}
          </button>
        </div>
      </td>
      {/* Type */}
      <td style={{ padding: '10px 16px 10px 0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
        <span style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {file.mime_class || '—'}
        </span>
      </td>
      {/* Size */}
      <td style={{ padding: '10px 16px 10px 0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
        <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{formatSize(file.size)}</span>
      </td>
      {/* Modified */}
      <td style={{ padding: '10px 16px 10px 0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
        <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{timeAgo(file.updated_at)}</span>
      </td>
      {/* Actions */}
      <td style={{ padding: '10px 0', verticalAlign: 'middle' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, opacity: hovered ? 1 : 0, transition: 'opacity 0.1s ease' }}>
          {isPdf && (
            <button
              onClick={() => onPreview(file)}
              title="Preview"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 28,
                height: 28,
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                color: 'var(--text-muted)',
                background: 'transparent',
                transition: 'color 0.12s ease, background-color 0.12s ease',
              }}
              onMouseEnter={(e) => {
                const el = e.currentTarget
                el.style.color = 'var(--text-primary)'
                el.style.backgroundColor = 'var(--bg-tertiary)'
              }}
              onMouseLeave={(e) => {
                const el = e.currentTarget
                el.style.color = 'var(--text-muted)'
                el.style.backgroundColor = 'transparent'
              }}
            >
              <EyeIcon />
            </button>
          )}
          <button
            onClick={() => onDownload(file)}
            disabled={isDownloading}
            title="Download"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 28,
              height: 28,
              borderRadius: 6,
              border: 'none',
              cursor: isDownloading ? 'default' : 'pointer',
              color: 'var(--text-muted)',
              background: 'transparent',
              opacity: isDownloading ? 0.4 : 1,
              transition: 'color 0.12s ease, background-color 0.12s ease',
            }}
            onMouseEnter={(e) => {
              if (!isDownloading) {
                const el = e.currentTarget
                el.style.color = 'var(--text-primary)'
                el.style.backgroundColor = 'var(--bg-tertiary)'
              }
            }}
            onMouseLeave={(e) => {
              const el = e.currentTarget
              el.style.color = 'var(--text-muted)'
              el.style.backgroundColor = 'transparent'
            }}
          >
            {isDownloading ? <SmallSpinner /> : <DownloadIcon />}
          </button>
        </div>
      </td>
    </tr>
  )
}

// ── Skeleton rows ─────────────────────────────────────────────────────────────

function SkeletonRows() {
  const nameWidths = [160, 220, 120, 190, 145, 210]
  return (
    <>
      {nameWidths.map((w, i) => (
        <tr key={i} style={{ borderBottom: '1px solid var(--border-primary)' }}>
          <td style={{ padding: '10px 16px 10px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 16, height: 16, borderRadius: 3, background: 'var(--bg-tertiary)', flexShrink: 0 }} />
              <div style={{ width: w, height: 13, borderRadius: 4, background: 'var(--bg-tertiary)' }} />
            </div>
          </td>
          <td style={{ padding: '10px 16px 10px 0' }}>
            <div style={{ width: 30, height: 11, borderRadius: 3, background: 'var(--bg-tertiary)' }} />
          </td>
          <td style={{ padding: '10px 16px 10px 0' }}>
            <div style={{ width: 44, height: 11, borderRadius: 3, background: 'var(--bg-tertiary)' }} />
          </td>
          <td style={{ padding: '10px 16px 10px 0' }}>
            <div style={{ width: 60, height: 11, borderRadius: 3, background: 'var(--bg-tertiary)' }} />
          </td>
          <td style={{ padding: '10px 0' }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: 'var(--bg-tertiary)' }} />
          </td>
        </tr>
      ))}
    </>
  )
}

// ── FilesTab ──────────────────────────────────────────────────────────────────

export default function FilesTab({ canvasUrl, token, courseId, syllabusData }: Props) {
  const [allFolders, setAllFolders]         = useState<FolderItem[]>([])
  const [files, setFiles]                   = useState<FileItem[]>([])
  const [loading, setLoading]               = useState(true)
  const [error, setError]                   = useState<string | null>(null)
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null)
  const [breadcrumb, setBreadcrumb]         = useState<BreadcrumbEntry[]>([])
  const [search, setSearch]                 = useState('')
  const [downloadingId, setDownloadingId]   = useState<number | null>(null)
  const [previewFile, setPreviewFile]       = useState<FileItem | null>(null)
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  const fileCacheRef  = useRef<Record<number, FileItem[]>>({})
  const blobUrlRef    = useRef<string | null>(null)

  // ── Initial load ────────────────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    fetch('/api/canvas/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ canvasUrl, token, courseId }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (cancelled) return
        const folders: FolderItem[] = data.folders ?? []
        const rootFiles: FileItem[] = data.files ?? []
        const root = folders.find((f) => f.parent_folder_id === null)

        setAllFolders(folders)
        setFiles(rootFiles)

        if (root) {
          fileCacheRef.current[root.id] = rootFiles
          setCurrentFolderId(root.id)
          setBreadcrumb([{ id: root.id, name: 'All Files' }])
        }
      })
      .catch(() => { if (!cancelled) setError('Failed to load course files.') })
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId])

  // ── Blob URL cleanup ────────────────────────────────────────────────────────

  useEffect(() => () => {
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
  }, [])

  // ── Folder navigation ───────────────────────────────────────────────────────

  async function loadFolder(folderId: number) {
    if (fileCacheRef.current[folderId] !== undefined) {
      setFiles(fileCacheRef.current[folderId])
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/canvas/folder-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canvasUrl, token, folderId }),
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      const result: FileItem[] = data.files ?? []
      fileCacheRef.current[folderId] = result
      setFiles(result)
    } catch {
      setError('Failed to load folder contents.')
    } finally {
      setLoading(false)
    }
  }

  function handleFolderClick(folder: FolderItem) {
    setBreadcrumb((prev) => [...prev, { id: folder.id, name: folder.name }])
    setCurrentFolderId(folder.id)
    setSearch('')
    loadFolder(folder.id)
  }

  function handleBreadcrumbClick(index: number) {
    if (index === breadcrumb.length - 1) return
    const entry = breadcrumb[index]
    setBreadcrumb((prev) => prev.slice(0, index + 1))
    setCurrentFolderId(entry.id)
    setSearch('')
    loadFolder(entry.id)
  }

  // ── Download ────────────────────────────────────────────────────────────────

  async function handleDownload(file: FileItem) {
    if (downloadingId !== null) return
    setDownloadingId(file.id)
    try {
      const res = await fetch('/api/canvas/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileUrl: file.url, token, fileName: file.display_name }),
      })
      if (!res.ok) throw new Error()
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = file.display_name
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      // silent — file URL may have expired
    } finally {
      setDownloadingId(null)
    }
  }

  // ── PDF preview ─────────────────────────────────────────────────────────────

  async function handlePreview(file: FileItem) {
    setPreviewFile(file)
    setPreviewBlobUrl(null)
    setPreviewLoading(true)
    try {
      const res = await fetch('/api/canvas/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileUrl: file.url, token, fileName: file.display_name }),
      })
      if (!res.ok) throw new Error()
      const blob = await res.blob()
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
      const url = URL.createObjectURL(blob)
      blobUrlRef.current = url
      setPreviewBlobUrl(url)
    } catch {
      setPreviewFile(null)
    } finally {
      setPreviewLoading(false)
    }
  }

  function closePreview() {
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
    blobUrlRef.current = null
    setPreviewFile(null)
    setPreviewBlobUrl(null)
    setPreviewLoading(false)
  }

  // ── Syllabus download / preview ──────────────────────────────────────────────

  function makeSyllabusFileItem(): FileItem | null {
    if (!syllabusData?.syllabusFileUrl || !syllabusData.syllabusFileName) return null
    const ct = syllabusData.syllabusContentType ?? ''
    const name = syllabusData.syllabusFileName.toLowerCase()
    const mimeClass = (ct.includes('pdf') || name.endsWith('.pdf')) ? 'pdf' : 'doc'
    return {
      id: -1,
      display_name: syllabusData.syllabusFileName,
      filename: syllabusData.syllabusFileName,
      'content-type': ct,
      size: 0,
      updated_at: new Date().toISOString(),
      url: syllabusData.syllabusFileUrl,
      mime_class: mimeClass,
    }
  }

  function handleSyllabusDownload() {
    const item = makeSyllabusFileItem()
    if (item) handleDownload(item)
  }

  function handleSyllabusPreview() {
    const item = makeSyllabusFileItem()
    if (item) handlePreview(item)
  }

  // ── Derived ─────────────────────────────────────────────────────────────────

  const q = search.toLowerCase()
  const visibleFolders = allFolders.filter(
    (f) => f.parent_folder_id === currentFolderId && (!q || f.name.toLowerCase().includes(q))
  )
  const visibleFiles = files.filter(
    (f) => !q || f.display_name.toLowerCase().includes(q)
  )
  const isEmpty = !loading && !error && visibleFolders.length === 0 && visibleFiles.length === 0

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div
        className="shrink-0 px-6 py-4"
        style={{ borderBottom: '1px solid var(--border-primary)' }}
      >
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h2 className="font-semibold text-content-primary" style={{ fontSize: 18 }}>Course Files</h2>
          <div style={{ position: 'relative' }}>
            <svg
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }}
              width="13" height="13" fill="none" viewBox="0 0 24 24"
              stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files..."
              style={{
                height: 34,
                fontSize: 13,
                width: 220,
                paddingLeft: 32,
                paddingRight: 12,
                backgroundColor: 'var(--bg-tertiary)',
                color: 'var(--text-primary)',
                border: 'none',
                borderRadius: 'var(--radius-md)',
                outline: 'none',
              }}
            />
          </div>
        </div>

        {/* Breadcrumb */}
        {breadcrumb.length > 0 && (
          <div className="flex items-center flex-wrap mt-2.5" style={{ gap: '2px 0' }}>
            {breadcrumb.map((entry, i) => {
              const isLast = i === breadcrumb.length - 1
              return (
                <span key={entry.id} className="flex items-center">
                  {i > 0 && (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)', padding: '0 4px' }}>›</span>
                  )}
                  <button
                    onClick={() => handleBreadcrumbClick(i)}
                    disabled={isLast}
                    style={{
                      fontSize: 12,
                      fontWeight: isLast ? 500 : 400,
                      color: isLast ? 'var(--text-primary)' : 'var(--accent-primary)',
                      cursor: isLast ? 'default' : 'pointer',
                      background: 'none',
                      border: 'none',
                      padding: '1px 3px',
                      borderRadius: 4,
                      transition: 'opacity 0.12s ease',
                    }}
                    onMouseEnter={(e) => { if (!isLast) e.currentTarget.style.opacity = '0.7' }}
                    onMouseLeave={(e) => { e.currentTarget.style.opacity = '1' }}
                  >
                    {entry.name}
                  </button>
                </span>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Content ────────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-6 py-5">

        {/* Pinned syllabus card */}
        {syllabusData?.syllabusSource === 'file' && syllabusData.syllabusFileName && syllabusData.syllabusFileUrl && (
          <SyllabusCard
            data={syllabusData}
            onDownload={handleSyllabusDownload}
            onPreview={handleSyllabusPreview}
          />
        )}

        {/* Error banner */}
        {error && !loading && (
          <div
            className="rounded-xl px-4 py-3 mb-4"
            style={{ border: '1px solid var(--color-error-border)', backgroundColor: 'var(--color-error-bg)' }}
          >
            <p style={{ fontSize: 13, color: 'var(--color-error)' }}>{error}</p>
          </div>
        )}

        {/* Folders grid */}
        {visibleFolders.length > 0 && (
          <div
            className="mb-5"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(176px, 1fr))', gap: 12 }}
          >
            {visibleFolders.map((folder) => (
              <div
                key={folder.id}
                onClick={() => handleFolderClick(folder)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '11px 13px',
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-primary)',
                  borderRadius: 'var(--radius-xl)',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  const el = e.currentTarget as HTMLElement
                  el.style.borderColor = 'var(--accent-primary)'
                  el.style.boxShadow = 'var(--shadow-accent)'
                }}
                onMouseLeave={(e) => {
                  const el = e.currentTarget as HTMLElement
                  el.style.borderColor = 'var(--border-primary)'
                  el.style.boxShadow = ''
                }}
              >
                <FolderIcon />
                <div style={{ minWidth: 0 }}>
                  <p
                    className="font-medium text-content-primary"
                    style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {folder.name}
                  </p>
                  {folder.files_count > 0 && (
                    <p className="text-content-muted" style={{ fontSize: 11, marginTop: 2 }}>
                      {folder.files_count} file{folder.files_count !== 1 ? 's' : ''}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Files table */}
        {(loading || visibleFiles.length > 0) && (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-primary)' }}>
                {[
                  { label: 'Name',     minWidth: 200 },
                  { label: 'Type',     minWidth: 56  },
                  { label: 'Size',     minWidth: 64  },
                  { label: 'Modified', minWidth: 90  },
                  { label: '',         minWidth: 64  },
                ].map(({ label, minWidth }) => (
                  <th
                    key={label}
                    style={{
                      textAlign: 'left',
                      fontSize: 11,
                      fontWeight: 500,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: 'var(--text-muted)',
                      paddingBottom: 8,
                      paddingRight: label ? 16 : 0,
                      minWidth,
                    }}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows />
              ) : (
                visibleFiles.map((file) => (
                  <FileRow
                    key={file.id}
                    file={file}
                    isDownloading={downloadingId === file.id}
                    onDownload={handleDownload}
                    onPreview={handlePreview}
                  />
                ))
              )}
            </tbody>
          </table>
        )}

        {/* Empty state */}
        {isEmpty && (
          <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
            <EmptyIcon />
            <div>
              <p className="font-medium" style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
                {search ? 'No files match your search' : 'No files in this folder'}
              </p>
              {!search && (
                <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                  No files have been uploaded here yet
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── PDF Preview Modal ───────────────────────────────────────────────── */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.75)' }}
          onClick={(e) => { if (e.target === e.currentTarget) closePreview() }}
        >
          <div
            className="flex flex-col w-full shadow-xl"
            style={{
              maxWidth: 960,
              height: '85vh',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-primary)',
              borderRadius: 'var(--radius-xl)',
            }}
          >
            {/* Modal header */}
            <div
              className="shrink-0 flex items-center justify-between px-5 py-3"
              style={{ borderBottom: '1px solid var(--border-primary)' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FileIcon mimeClass="pdf" />
                <span
                  className="font-medium text-content-primary"
                  style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {previewFile.display_name}
                </span>
              </div>
              <div className="flex items-center gap-1 ml-4 shrink-0">
                <button
                  onClick={() => handleDownload(previewFile)}
                  title="Download"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--text-muted)',
                    background: 'transparent',
                    transition: 'color 0.12s ease, background-color 0.12s ease',
                  }}
                  onMouseEnter={(e) => { const el = e.currentTarget; el.style.color = 'var(--text-primary)'; el.style.backgroundColor = 'var(--bg-tertiary)' }}
                  onMouseLeave={(e) => { const el = e.currentTarget; el.style.color = 'var(--text-muted)'; el.style.backgroundColor = 'transparent' }}
                >
                  <DownloadIcon />
                </button>
                <button
                  onClick={closePreview}
                  title="Close"
                  aria-label="Close preview"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 16,
                    color: 'var(--text-muted)',
                    background: 'transparent',
                    transition: 'color 0.12s ease, background-color 0.12s ease',
                  }}
                  onMouseEnter={(e) => { const el = e.currentTarget; el.style.color = 'var(--text-primary)'; el.style.backgroundColor = 'var(--bg-tertiary)' }}
                  onMouseLeave={(e) => { const el = e.currentTarget; el.style.color = 'var(--text-muted)'; el.style.backgroundColor = 'transparent' }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal body */}
            <div className="flex-1 min-h-0 rounded-b-xl overflow-hidden">
              {previewLoading ? (
                <div className="flex items-center justify-center h-full gap-2.5">
                  <SmallSpinner />
                  <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading preview…</span>
                </div>
              ) : previewBlobUrl ? (
                <iframe
                  src={previewBlobUrl}
                  title={previewFile.display_name}
                  style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                />
              ) : (
                <div className="flex items-center justify-center h-full">
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Preview unavailable</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
