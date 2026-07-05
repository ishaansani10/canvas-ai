'use client'

import { useCallback, useEffect, useState } from 'react'

type Card = { front: string; back: string }
type CardResult = 'known' | 'unknown'
type Count = 5 | 10 | 15 | 20

type Props = {
  context: {
    assignments: unknown
    syllabus: unknown
    announcements: unknown
    modules: unknown
    enrollment: unknown
    [key: string]: unknown
  }
  courseId: number
}

type SavedDeck = {
  cards: Card[]
  topic: string
  savedAt: string
}

type View = 'idle' | 'loading' | 'deck' | 'results'

const COUNTS: Count[] = [5, 10, 15, 20]

export default function FlashcardsTab({ context, courseId }: Props) {
  const [inputTopic, setInputTopic] = useState('')
  const [count, setCount] = useState<Count>(10)

  const [cards, setCards] = useState<Card[]>([])
  const [topic, setTopic] = useState('')
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isFlipped, setIsFlipped] = useState(false)
  const [hasFlippedOnce, setHasFlippedOnce] = useState(false)
  const [results, setResults] = useState<(CardResult | null)[]>([])
  const [missedCards, setMissedCards] = useState<Card[]>([])
  const [finalScore, setFinalScore] = useState({ known: 0, total: 0 })

  const [view, setView] = useState<View>('idle')
  const [error, setError] = useState<string | null>(null)
  const [savedDeck, setSavedDeck] = useState<SavedDeck | null>(null)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`flashcards_${courseId}`)
      if (raw) setSavedDeck(JSON.parse(raw) as SavedDeck)
    } catch { /* ignore */ }
  }, [courseId])

  const startSession = useCallback((deckCards: Card[], deckTopic: string) => {
    setCards(deckCards)
    setTopic(deckTopic)
    setCurrentIndex(0)
    setIsFlipped(false)
    setHasFlippedOnce(false)
    setResults(new Array(deckCards.length).fill(null))
    setFinalScore({ known: 0, total: 0 })
    setMissedCards([])
    setView('deck')
    setError(null)
  }, [])

  const generate = useCallback(async () => {
    setView('loading')
    setError(null)

    try {
      const res = await fetch('/api/flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseContext: context,
          topic: inputTopic.trim() || 'full course',
          count,
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({})) as { error?: string }
        throw new Error(data.error ?? 'Generation failed')
      }

      const { cards: newCards, topic: newTopic } = await res.json() as { cards: Card[]; topic: string }

      const deck: SavedDeck = { cards: newCards, topic: newTopic, savedAt: new Date().toISOString() }
      localStorage.setItem(`flashcards_${courseId}`, JSON.stringify(deck))
      setSavedDeck(deck)

      startSession(newCards, newTopic)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setView('idle')
    }
  }, [context, courseId, count, inputTopic, startSession])

  const flip = useCallback(() => {
    setIsFlipped(f => !f)
    setHasFlippedOnce(true)
  }, [])

  const advance = useCallback((result: CardResult) => {
    const newResults = [...results]
    newResults[currentIndex] = result
    setResults(newResults)

    if (currentIndex < cards.length - 1) {
      setCurrentIndex(i => i + 1)
      setIsFlipped(false)
    } else {
      const known = newResults.filter(r => r === 'known').length
      const missed = cards.filter((_, i) => newResults[i] === 'unknown')
      setMissedCards(missed)
      setFinalScore({ known, total: cards.length })
      setView('results')
    }
  }, [currentIndex, cards, results])

  useEffect(() => {
    if (view !== 'deck') return
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === ' ') { e.preventDefault(); flip() }
      else if (e.key === 'ArrowLeft') advance('unknown')
      else if (e.key === 'ArrowRight') advance('known')
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [view, flip, advance])

  const resetToIdle = () => {
    setCards([])
    setTopic('')
    setView('idle')
  }

  const inSession = view === 'deck' || view === 'results'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

      {/* Top bar */}
      <div style={{
        padding: '12px 16px',
        borderBottom: '1px solid var(--bg-tertiary)',
        flexShrink: 0,
        backgroundColor: 'var(--bg-primary)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', flexShrink: 0 }}>
            Flashcards
          </span>

          {!inSession && (
            <>
              <input
                type="text"
                value={inputTopic}
                onChange={e => setInputTopic(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && view !== 'loading') generate() }}
                placeholder="e.g. Week 3 topics, database normalization, all chapters"
                style={{
                  flex: 1,
                  minWidth: 180,
                  padding: '6px 11px',
                  borderRadius: 8,
                  border: '1px solid var(--bg-tertiary)',
                  backgroundColor: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: 13,
                  outline: 'none',
                }}
              />

              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                {COUNTS.map(n => (
                  <button
                    key={n}
                    onClick={() => setCount(n)}
                    style={{
                      padding: '5px 9px',
                      borderRadius: 20,
                      border: '1px solid',
                      borderColor: count === n ? 'var(--accent-primary)' : 'var(--bg-tertiary)',
                      backgroundColor: count === n ? 'var(--accent-primary)' : 'transparent',
                      color: count === n ? 'white' : 'var(--text-secondary)',
                      fontSize: 12,
                      fontWeight: count === n ? 600 : 400,
                      cursor: 'pointer',
                      lineHeight: 1,
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>

              <button
                onClick={generate}
                disabled={view === 'loading'}
                style={{
                  padding: '6px 14px',
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: 'var(--accent-primary)',
                  color: 'white',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: view === 'loading' ? 'not-allowed' : 'pointer',
                  opacity: view === 'loading' ? 0.6 : 1,
                  flexShrink: 0,
                }}
              >
                {savedDeck ? 'Regenerate' : 'Generate'}
              </button>
            </>
          )}

          {inSession && (
            <button
              onClick={resetToIdle}
              style={{
                marginLeft: 'auto',
                padding: '5px 12px',
                borderRadius: 8,
                border: '1px solid var(--bg-tertiary)',
                backgroundColor: 'transparent',
                color: 'var(--text-secondary)',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              New deck
            </button>
          )}
        </div>
      </div>

      {/* Main content */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>

        {/* Idle */}
        {view === 'idle' && (
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 32,
            gap: 16,
          }}>
            {savedDeck && (
              <div style={{
                width: '100%',
                maxWidth: 480,
                padding: '12px 16px',
                borderRadius: 12,
                backgroundColor: 'var(--accent-soft)',
                border: '1px solid var(--accent-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent-primary)', margin: 0 }}>
                    Saved deck available
                  </p>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0' }}>
                    {savedDeck.topic} · {savedDeck.cards.length} cards · {new Date(savedDeck.savedAt).toLocaleDateString()}
                  </p>
                </div>
                <button
                  onClick={() => startSession(savedDeck.cards, savedDeck.topic)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 8,
                    border: '1px solid var(--accent-primary)',
                    backgroundColor: 'transparent',
                    color: 'var(--accent-primary)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  Load saved deck
                </button>
              </div>
            )}

            {error && (
              <p style={{ fontSize: 13, color: 'var(--color-error)', maxWidth: 480, textAlign: 'center' }}>
                {error}
              </p>
            )}

            {!savedDeck && !error && (
              <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', maxWidth: 360 }}>
                Enter a topic above and click Generate to create flashcards from your course content.
              </p>
            )}
          </div>
        )}

        {/* Loading */}
        {view === 'loading' && (
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            padding: 32,
          }}>
            <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Generating your flashcards...
            </p>
            {[280, 56, 40].map((h, i) => (
              <div
                key={i}
                className="animate-pulse"
                style={{
                  width: '100%',
                  maxWidth: 480,
                  height: h,
                  borderRadius: i === 0 ? 16 : 10,
                  backgroundColor: 'var(--bg-tertiary)',
                  opacity: 1 - i * 0.25,
                }}
              />
            ))}
          </div>
        )}

        {/* Deck */}
        {view === 'deck' && cards.length > 0 && (
          <div style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '28px 20px 32px',
            gap: 20,
          }}>
            {/* Progress */}
            <div style={{ width: '100%', maxWidth: 480 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Card {currentIndex + 1} of {cards.length}
                </span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {topic}
                </span>
              </div>
              <div style={{ height: 3, borderRadius: 2, backgroundColor: 'var(--bg-tertiary)', overflow: 'hidden' }}>
                <div style={{
                  height: '100%',
                  borderRadius: 2,
                  backgroundColor: 'var(--accent-primary)',
                  width: `${((currentIndex + 1) / cards.length) * 100}%`,
                  transition: 'width 0.3s ease',
                }} />
              </div>
            </div>

            {/* 3D Card */}
            <div style={{ perspective: '1000px', width: '100%', maxWidth: 480, height: 280 }}>
              <div
                onClick={flip}
                style={{
                  width: '100%',
                  height: '100%',
                  position: 'relative',
                  transformStyle: 'preserve-3d',
                  transition: 'transform 0.4s ease',
                  transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                  cursor: 'pointer',
                }}
              >
                {/* Front */}
                <div style={{
                  position: 'absolute',
                  inset: 0,
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  borderRadius: 16,
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--bg-tertiary)',
                  borderTop: '4px solid var(--accent-soft)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '32px 36px',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.06)',
                  overflow: 'hidden',
                }}>
                  <p style={{
                    fontSize: 20,
                    fontWeight: 600,
                    textAlign: 'center',
                    color: 'var(--text-primary)',
                    margin: 0,
                    lineHeight: 1.4,
                  }}>
                    {cards[currentIndex]?.front}
                  </p>
                  {!hasFlippedOnce && (
                    <p style={{
                      position: 'absolute',
                      bottom: 14,
                      fontSize: 11,
                      color: 'var(--text-muted)',
                      margin: 0,
                    }}>
                      Click to flip
                    </p>
                  )}
                </div>

                {/* Back */}
                <div style={{
                  position: 'absolute',
                  inset: 0,
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  borderRadius: 16,
                  background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-hover))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '32px 36px',
                  transform: 'rotateY(180deg)',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.1)',
                  overflowY: 'auto',
                }}>
                  <p style={{
                    fontSize: 16,
                    textAlign: 'center',
                    color: 'white',
                    margin: 0,
                    lineHeight: 1.65,
                  }}>
                    {cards[currentIndex]?.back}
                  </p>
                </div>
              </div>
            </div>

            {/* Controls */}
            <div style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 480 }}>
              <button
                onClick={() => advance('unknown')}
                style={{
                  flex: 1,
                  padding: '10px 0',
                  borderRadius: 10,
                  border: '1px solid var(--color-error)',
                  backgroundColor: 'transparent',
                  color: 'var(--color-error)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                ✗ Didn&apos;t know
              </button>
              <button
                onClick={flip}
                style={{
                  flex: 1,
                  padding: '10px 0',
                  borderRadius: 10,
                  border: '1px solid var(--bg-tertiary)',
                  backgroundColor: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                ↩ Flip
              </button>
              <button
                onClick={() => advance('known')}
                style={{
                  flex: 1,
                  padding: '10px 0',
                  borderRadius: 10,
                  border: '1px solid var(--color-success)',
                  backgroundColor: 'transparent',
                  color: 'var(--color-success)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                ✓ Got it
              </button>
            </div>

            <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>
              Space to flip · ← Didn&apos;t know · → Got it
            </p>
          </div>
        )}

        {/* Results */}
        {view === 'results' && (
          <div style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '36px 20px 40px',
            gap: 20,
          }}>
            <div style={{ textAlign: 'center' }}>
              <p style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 6px' }}>
                Session Complete!
              </p>
              <p style={{ fontSize: 15, color: 'var(--text-secondary)', margin: 0 }}>
                You knew <strong>{finalScore.known}</strong> out of <strong>{finalScore.total}</strong> cards
              </p>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              {missedCards.length > 0 && (
                <button
                  onClick={() => startSession(missedCards, topic)}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 10,
                    border: 'none',
                    backgroundColor: 'var(--accent-primary)',
                    color: 'white',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Review missed cards
                </button>
              )}
              <button
                onClick={resetToIdle}
                style={{
                  padding: '10px 20px',
                  borderRadius: 10,
                  border: '1px solid var(--bg-tertiary)',
                  backgroundColor: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                New deck
              </button>
            </div>

            {missedCards.length === 0 ? (
              <p style={{ fontSize: 14, color: 'var(--color-success)', fontWeight: 500 }}>
                Perfect score — you knew every card!
              </p>
            ) : (
              <div style={{ width: '100%', maxWidth: 480 }}>
                <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', margin: '0 0 10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Cards to review ({missedCards.length})
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {missedCards.map((card, i) => (
                    <div
                      key={i}
                      style={{
                        borderRadius: 12,
                        border: '1px solid var(--bg-tertiary)',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{
                        padding: '9px 14px',
                        backgroundColor: 'var(--bg-secondary)',
                        borderBottom: '1px solid var(--bg-tertiary)',
                      }}>
                        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                          {card.front}
                        </p>
                      </div>
                      <div style={{ padding: '9px 14px' }}>
                        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                          {card.back}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
