'use client'

import { useEffect, useState } from 'react'

export type QuizQuestion = {
  question: string
  options: { A: string; B: string; C: string; D: string }
  correct: 'A' | 'B' | 'C' | 'D'
  explanation: string
}

export type ParsedQuiz = {
  preamble: string
  questions: QuizQuestion[]
  postamble: string
}

export function parseQuiz(content: string): ParsedQuiz | null {
  const startIdx = content.indexOf('QUIZ_START')
  const endIdx = content.indexOf('QUIZ_END')
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return null

  const preamble = content.slice(0, startIdx).trim()
  const postamble = content.slice(endIdx + 'QUIZ_END'.length).trim()
  const block = content.slice(startIdx + 'QUIZ_START'.length, endIdx).trim()

  const chunks = block.split(/\n(?=Q\d+:)/).filter(Boolean)
  const questions: QuizQuestion[] = []

  for (const chunk of chunks) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean)
    let question = ''
    const options: Partial<{ A: string; B: string; C: string; D: string }> = {}
    let correct: 'A' | 'B' | 'C' | 'D' | null = null
    let explanation = ''

    for (const line of lines) {
      if (/^Q\d+:\s/.test(line))          question    = line.replace(/^Q\d+:\s*/, '')
      else if (/^A\)/.test(line))          options.A   = line.replace(/^A\)\s*/, '')
      else if (/^B\)/.test(line))          options.B   = line.replace(/^B\)\s*/, '')
      else if (/^C\)/.test(line))          options.C   = line.replace(/^C\)\s*/, '')
      else if (/^D\)/.test(line))          options.D   = line.replace(/^D\)\s*/, '')
      else if (/^CORRECT:\s/.test(line)) {
        const l = line.replace(/^CORRECT:\s*/, '').trim().toUpperCase()
        if (l === 'A' || l === 'B' || l === 'C' || l === 'D') correct = l
      } else if (/^EXPLANATION:\s/.test(line)) {
        explanation = line.replace(/^EXPLANATION:\s*/, '')
      }
    }

    if (question && options.A && options.B && options.C && options.D && correct && explanation) {
      questions.push({
        question,
        options: options as { A: string; B: string; C: string; D: string },
        correct,
        explanation,
      })
    }
  }

  if (questions.length === 0) return null
  return { preamble, questions, postamble }
}

// ── Score circle ──────────────────────────────────────────────────────────────

function ScoreCircle({ score, total }: { score: number; total: number }) {
  const pct = total > 0 ? Math.round((score / total) * 100) : 0
  const r = 30
  const circumference = 2 * Math.PI * r
  const [offset, setOffset] = useState(circumference)

  useEffect(() => {
    const target = circumference * (1 - pct / 100)
    let r1: number, r2: number
    r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setOffset(target))
    })
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div style={{ position: 'relative', width: 80, height: 80, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg width="80" height="80" viewBox="0 0 80 80" style={{ transform: 'rotate(-90deg)', position: 'absolute' }}>
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--bg-tertiary)" strokeWidth="5" />
        <circle
          cx="40" cy="40" r={r}
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 1s ease-out' }}
        />
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1 }}>
        <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>{score}/{total}</span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{pct}%</span>
      </div>
    </div>
  )
}

// ── Component ─────────────────────────────────────────────────────────────────

type Props = ParsedQuiz & { onRetry: (msg: string) => void }

const LETTERS = ['A', 'B', 'C', 'D'] as const

const CARD_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--bg-card)',
  border: '1px solid var(--border-primary)',
  borderRadius: 'var(--radius-xl)',
  padding: 24,
  maxWidth: 600,
  margin: '8px 0',
}

export default function QuizCard({ preamble, questions, postamble, onRetry }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [userAnswers, setUserAnswers] = useState<Record<number, 'A' | 'B' | 'C' | 'D'>>({})

  const total = questions.length
  const showResults = currentIndex >= total

  function selectAnswer(letter: 'A' | 'B' | 'C' | 'D') {
    if (currentIndex in userAnswers) return
    setUserAnswers((prev) => ({ ...prev, [currentIndex]: letter }))
  }

  // ── Results screen ──────────────────────────────────────────────────────────

  if (showResults) {
    const correctCount = questions.filter((q, i) => userAnswers[i] === q.correct).length
    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0
    const praise = pct >= 80 ? 'Great job!' : pct >= 60 ? 'Good effort!' : 'Keep studying!'

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
        {preamble && (
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 4 }}>{preamble}</p>
        )}

        <div style={CARD_STYLE}>
          {/* Score circle */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 24 }}>
            <ScoreCircle score={correctCount} total={total} />
            <p style={{ fontSize: 18, fontWeight: 600, color: 'var(--text-primary)', marginTop: 12 }}>
              {praise}
            </p>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
              {correctCount} of {total} correct
            </p>
          </div>

          {/* Per-question review */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 24 }}>
            {questions.map((q, i) => {
              const isCorrect = userAnswers[i] === q.correct
              return (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-secondary)',
                  }}
                >
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      backgroundColor: isCorrect ? 'var(--color-success-bg)' : 'var(--color-error-bg)',
                      color: isCorrect ? 'var(--color-success)' : 'var(--color-error)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      fontWeight: 700,
                      flexShrink: 0,
                      marginTop: 1,
                    }}
                  >
                    {isCorrect ? '✓' : '✗'}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      {q.question}
                    </p>
                    {!isCorrect && (
                      <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                        Correct:{' '}
                        <span style={{ color: 'var(--color-success)', fontWeight: 500 }}>
                          {q.correct}) {q.options[q.correct]}
                        </span>
                      </p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Try Another Quiz */}
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <button
              onClick={() => onRetry('Create another quiz on the same topic')}
              style={{
                border: '1px solid var(--accent-primary)',
                color: 'var(--accent-primary)',
                backgroundColor: 'transparent',
                borderRadius: 'var(--radius-md)',
                padding: '10px 24px',
                fontSize: 14,
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'background-color 0.15s ease',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--accent-soft)' }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent' }}
            >
              Try Another Quiz
            </button>
          </div>
        </div>

        {postamble && (
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{postamble}</p>
        )}
      </div>
    )
  }

  // ── Question screen ─────────────────────────────────────────────────────────

  const q = questions[currentIndex]
  const isAnswered = currentIndex in userAnswers
  const selected = userAnswers[currentIndex]
  const isLast = currentIndex === total - 1
  const progressPct = (currentIndex / total) * 100

  function getOptionStyle(letter: 'A' | 'B' | 'C' | 'D'): React.CSSProperties {
    if (!isAnswered) {
      return { border: '1px solid var(--border-primary)', backgroundColor: 'var(--bg-primary)', cursor: 'pointer' }
    }
    if (letter === q.correct) {
      return { border: '1px solid var(--color-success-border)', backgroundColor: 'var(--color-success-bg)', cursor: 'default' }
    }
    if (letter === selected) {
      return { border: '1px solid var(--color-error-border)', backgroundColor: 'var(--color-error-bg)', cursor: 'default' }
    }
    return { border: '1px solid var(--border-primary)', backgroundColor: 'var(--bg-primary)', opacity: 0.45, cursor: 'default' }
  }

  function getBadgeStyle(letter: 'A' | 'B' | 'C' | 'D'): React.CSSProperties {
    if (!isAnswered) {
      return { backgroundColor: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }
    }
    if (letter === q.correct) return { backgroundColor: 'var(--color-success)', color: '#ffffff' }
    if (letter === selected)  return { backgroundColor: 'var(--color-error)', color: '#ffffff' }
    return { backgroundColor: 'var(--bg-tertiary)', color: 'var(--text-muted)' }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
      {preamble && (
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 4 }}>{preamble}</p>
      )}

      <div style={CARD_STYLE}>
        {/* Header row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <span style={{
            fontSize: 11,
            fontWeight: 500,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            color: 'var(--text-muted)',
          }}>
            Practice Quiz
          </span>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Q{currentIndex + 1} of {total}
          </span>
        </div>

        {/* Progress bar */}
        <div style={{
          width: '100%',
          height: 3,
          backgroundColor: 'var(--bg-tertiary)',
          borderRadius: 999,
          overflow: 'hidden',
        }}>
          <div style={{
            height: '100%',
            background: 'linear-gradient(90deg, var(--accent-primary), #a78bfa)',
            borderRadius: 999,
            width: `${progressPct}%`,
            transition: 'width 0.3s ease',
          }} />
        </div>

        {/* Question */}
        <p style={{ fontSize: 16, fontWeight: 500, color: 'var(--text-primary)', margin: '20px 0 16px 0' }}>
          {q.question}
        </p>

        {/* Options */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {LETTERS.map((letter) => (
            <button
              key={letter}
              onClick={() => selectAnswer(letter)}
              disabled={isAnswered}
              style={{
                width: '100%',
                padding: '12px 16px',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                textAlign: 'left',
                transition: 'border-color 0.12s ease, background-color 0.12s ease, opacity 0.12s ease',
                ...getOptionStyle(letter),
              }}
              onMouseEnter={(e) => {
                if (!isAnswered) {
                  e.currentTarget.style.borderColor = 'var(--accent-primary)'
                  e.currentTarget.style.backgroundColor = 'var(--accent-soft)'
                }
              }}
              onMouseLeave={(e) => {
                if (!isAnswered) {
                  e.currentTarget.style.borderColor = 'var(--border-primary)'
                  e.currentTarget.style.backgroundColor = 'var(--bg-primary)'
                }
              }}
            >
              <span style={{
                width: 24,
                height: 24,
                borderRadius: '50%',
                fontSize: 12,
                fontWeight: 500,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                transition: 'background-color 0.12s ease, color 0.12s ease',
                ...getBadgeStyle(letter),
              }}>
                {letter}
              </span>
              <span style={{ fontSize: 14, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                {q.options[letter]}
              </span>
            </button>
          ))}
        </div>

        {/* Explanation + Next */}
        {isAnswered && (
          <div style={{
            marginTop: 20,
            paddingTop: 16,
            borderTop: '1px solid var(--border-primary)',
            animation: 'fade-in-down 0.2s ease forwards',
          }}>
            <p style={{
              fontSize: 11,
              fontWeight: 500,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: 'var(--accent-primary)',
              marginBottom: 6,
            }}>
              Explanation
            </p>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 16 }}>
              {q.explanation}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setCurrentIndex((i) => i + 1)}
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: '#ffffff',
                  borderRadius: 'var(--radius-md)',
                  padding: '10px 20px',
                  fontSize: 14,
                  fontWeight: 500,
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--accent-hover)' }}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'var(--accent-primary)' }}
              >
                {isLast ? 'See Results →' : 'Next Question →'}
              </button>
            </div>
          </div>
        )}
      </div>

      {postamble && (
        <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{postamble}</p>
      )}
    </div>
  )
}
