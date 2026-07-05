'use client'

import { useTheme } from 'next-themes'
import { useEffect, useState } from 'react'

export default function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  const [spinCount, setSpinCount] = useState(0)

  useEffect(() => setMounted(true), [])

  if (!mounted) return <div className="w-9 h-9" />

  const isDark = resolvedTheme === 'dark'

  function handleToggle() {
    setSpinCount((n) => n + 1)
    setTheme(isDark ? 'light' : 'dark')
  }

  return (
    <button
      onClick={handleToggle}
      style={{ width: 36, height: 36 }}
      className="flex items-center justify-center rounded-full text-content-secondary hover:text-content-primary hover:bg-surface-tertiary transition-colors"
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      <span
        style={{
          display: 'flex',
          transform: `rotate(${spinCount * 180}deg)`,
          transition: 'transform 0.3s ease',
        }}
      >
        {isDark ? (
          /* Sun */
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="4" />
            <line x1="12" y1="2"  x2="12" y2="5" />
            <line x1="12" y1="19" x2="12" y2="22" />
            <line x1="2"  y1="12" x2="5"  y2="12" />
            <line x1="19" y1="12" x2="22" y2="12" />
            <line x1="4.22"  y1="4.22"  x2="6.34"  y2="6.34" />
            <line x1="17.66" y1="17.66" x2="19.78" y2="19.78" />
            <line x1="4.22"  y1="19.78" x2="6.34"  y2="17.66" />
            <line x1="17.66" y1="6.34"  x2="19.78" y2="4.22" />
          </svg>
        ) : (
          /* Moon */
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        )}
      </span>
    </button>
  )
}
