'use client'

import { useState } from 'react'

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

// ─── Component ────────────────────────────────────────────────────────────────

type Props = ParsedQuiz & { onRetry: (msg: string) => void }

const LETTERS = ['A', 'B', 'C', 'D'] as const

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
    const pct = Math.round((correctCount / total) * 100)
    const praise = pct >= 80 ? 'Great work!' : pct >= 60 ? 'Good effort!' : 'Keep studying!'

    return (
      <div className="flex flex-col gap-3 w-full">
        {preamble && <p className="text-zinc-300 text-sm">{preamble}</p>}

        <div className="bg-zinc-800 border border-zinc-700 rounded-2xl overflow-hidden">
          {/* Score */}
          <div className="px-4 py-4 md:px-5 md:py-5 border-b border-zinc-700 text-center">
            <p className="text-white font-semibold text-xl">
              You scored {correctCount}/{total} ({pct}%)
            </p>
            <p className="text-zinc-400 text-sm mt-1">{praise}</p>
          </div>

          {/* Per-question review */}
          <ul className="divide-y divide-zinc-700/50">
            {questions.map((q, i) => {
              const isCorrect = userAnswers[i] === q.correct
              return (
                <li key={i} className="px-4 py-3 md:px-5 md:py-3.5 flex items-start gap-3">
                  <span className={`mt-0.5 shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ${
                    isCorrect ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                  }`}>
                    {isCorrect ? '✓' : '✗'}
                  </span>
                  <div className="min-w-0">
                    <p className="text-zinc-300 text-sm leading-snug">{q.question}</p>
                    {!isCorrect && (
                      <p className="text-zinc-500 text-xs mt-1">
                        Your answer: <span className="text-red-400 font-medium">{userAnswers[i]})</span>
                        {' · '}
                        Correct: <span className="text-green-400 font-medium">{q.correct}) {q.options[q.correct]}</span>
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          {/* Retry */}
          <div className="px-4 py-3 md:px-5 md:py-4 border-t border-zinc-700">
            <button
              onClick={() => onRetry('Create another quiz on the same topic')}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-2.5 rounded-lg transition-colors"
            >
              Try Another Quiz
            </button>
          </div>
        </div>

        {postamble && <p className="text-zinc-300 text-sm">{postamble}</p>}
      </div>
    )
  }

  // ── Question screen ─────────────────────────────────────────────────────────
  const q = questions[currentIndex]
  const isAnswered = currentIndex in userAnswers
  const selected = userAnswers[currentIndex]
  const isLast = currentIndex === total - 1
  const progressPct = (currentIndex / total) * 100

  function optionClasses(letter: 'A' | 'B' | 'C' | 'D'): string {
    const base = 'w-full text-left flex items-start gap-3 px-4 py-3 rounded-xl border text-sm transition-colors'
    if (!isAnswered) {
      return `${base} border-zinc-700 bg-zinc-900/50 hover:border-zinc-500 hover:bg-zinc-700/40 cursor-pointer text-zinc-200`
    }
    if (letter === q.correct) {
      return `${base} border-green-600 bg-green-900/30 text-green-200 cursor-default`
    }
    if (letter === selected) {
      return `${base} border-red-600 bg-red-900/30 text-red-200 cursor-default`
    }
    return `${base} border-zinc-700/40 bg-transparent text-zinc-600 cursor-default`
  }

  function badgeClasses(letter: 'A' | 'B' | 'C' | 'D'): string {
    const base = 'shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold border'
    if (!isAnswered)      return `${base} border-zinc-600 text-zinc-400`
    if (letter === q.correct) return `${base} border-green-500 text-green-400`
    if (letter === selected)  return `${base} border-red-500 text-red-400`
    return `${base} border-zinc-700/40 text-zinc-600`
  }

  return (
    <div className="flex flex-col gap-3 w-full">
      {preamble && <p className="text-zinc-300 text-sm">{preamble}</p>}

      <div className="bg-zinc-800 border border-zinc-700 rounded-2xl overflow-hidden">
        {/* Progress header */}
        <div className="px-4 pt-3 pb-2.5 md:px-5 md:pt-4 md:pb-3 border-b border-zinc-700/60">
          <div className="flex items-center justify-between mb-2">
            <span className="text-zinc-400 text-xs font-medium tracking-wide">
              Question {currentIndex + 1} of {total}
            </span>
            <span className="text-zinc-500 text-xs">{Math.round(progressPct)}% complete</span>
          </div>
          <div className="h-1 bg-zinc-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 rounded-full transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Question text */}
        <div className="px-4 py-3 md:px-5 md:py-4">
          <p className="text-white font-semibold text-base leading-snug">{q.question}</p>
        </div>

        {/* Options */}
        <div className="px-4 pb-3 md:px-5 md:pb-4 flex flex-col gap-2">
          {LETTERS.map((letter) => (
            <button
              key={letter}
              onClick={() => selectAnswer(letter)}
              disabled={isAnswered}
              className={optionClasses(letter)}
            >
              <span className={badgeClasses(letter)}>{letter}</span>
              <span className="pt-0.5 leading-snug">{q.options[letter]}</span>
            </button>
          ))}
        </div>

        {/* Explanation + Next */}
        {isAnswered && (
          <div className="px-4 pb-4 pt-3 md:px-5 md:pb-5 md:pt-4 border-t border-zinc-700/60 flex flex-col gap-3">
            <div className={`rounded-lg px-4 py-3 text-sm border leading-relaxed ${
              selected === q.correct
                ? 'bg-green-900/20 border-green-700/50 text-green-200'
                : 'bg-zinc-900/60 border-zinc-700 text-zinc-300'
            }`}>
              <span className="font-semibold">
                {selected === q.correct ? '✓ Correct! ' : '✗ Incorrect. '}
              </span>
              {q.explanation}
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setCurrentIndex((i) => i + 1)}
                className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors"
              >
                {isLast ? 'See Results →' : 'Next Question →'}
              </button>
            </div>
          </div>
        )}
      </div>

      {postamble && <p className="text-zinc-300 text-sm">{postamble}</p>}
    </div>
  )
}
