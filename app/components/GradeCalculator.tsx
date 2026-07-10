'use client'

import { useMemo, useState } from 'react'

// ── Types ─────────────────────────────────────────────────────────────────────

type Assignment = {
  id: unknown
  name?: string | null
  points_possible?: number | null
  due_at?: string | null
  submission?: {
    score?: number | null
    workflow_state?: string | null
    submitted_at?: string | null
  } | null
}

type Props = {
  context: {
    assignments: unknown
    enrollment: unknown
  }
  isCompletedCourse?: boolean
  termName?: string
}

// ── Constants ─────────────────────────────────────────────────────────────────

const TARGET_GRADES = [
  { label: 'A',  pct: 93 },
  { label: 'A-', pct: 90 },
  { label: 'B+', pct: 87 },
  { label: 'B',  pct: 83 },
  { label: 'B-', pct: 80 },
  { label: 'C',  pct: 70 },
]

// ── Helpers ───────────────────────────────────────────────────────────────────

function gradeColor(pct: number): string {
  if (pct >= 83) return 'var(--color-success)'
  if (pct >= 70) return '#3b82f6'
  if (pct >= 60) return 'var(--color-warning)'
  return 'var(--color-error)'
}

function fmt(n: number, decimals = 1): string {
  return n.toFixed(decimals)
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatBox({
  label,
  value,
  sub,
  color,
}: {
  label: string
  value: string
  sub?: string
  color?: string
}) {
  return (
    <div>
      <p className="text-content-muted" style={{ fontSize: 11, marginBottom: 3 }}>{label}</p>
      <p className="font-semibold" style={{ fontSize: 16, color: color ?? 'var(--text-primary)' }}>{value}</p>
      {sub && <p className="text-content-muted" style={{ fontSize: 11, marginTop: 1 }}>{sub}</p>}
    </div>
  )
}

function ProgressBar({ currentPct, targetPct }: { currentPct: number; targetPct: number }) {
  const clampedFill = Math.min(100, Math.max(0, currentPct))
  const clampedTarget = Math.min(99, Math.max(1, targetPct))
  return (
    <div style={{ paddingTop: 22, position: 'relative' }}>
      {/* Target label */}
      <span
        style={{
          position: 'absolute',
          left: `${clampedTarget}%`,
          top: 0,
          transform: 'translateX(-50%)',
          fontSize: 10,
          fontWeight: 600,
          color: 'var(--text-muted)',
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
        }}
      >
        target {targetPct}%
      </span>
      {/* Track */}
      <div
        style={{
          height: 8,
          borderRadius: 4,
          backgroundColor: 'var(--bg-tertiary)',
          position: 'relative',
          overflow: 'visible',
        }}
      >
        {/* Fill */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: `${clampedFill}%`,
            backgroundColor: 'var(--accent-primary)',
            borderRadius: 4,
            transition: 'width 0.3s ease',
          }}
        />
        {/* Target marker */}
        <div
          style={{
            position: 'absolute',
            left: `${clampedTarget}%`,
            top: -4,
            height: 16,
            width: 2,
            backgroundColor: 'var(--text-secondary)',
            borderRadius: 1,
            transform: 'translateX(-1px)',
          }}
        />
      </div>
    </div>
  )
}

function BreakdownRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-content-muted" style={{ fontSize: 12 }}>{label}</span>
      <span className="text-content-secondary font-medium" style={{ fontSize: 12, flexShrink: 0 }}>{value}</span>
    </div>
  )
}

// ── GradeCalculator ───────────────────────────────────────────────────────────

export default function GradeCalculator({ context, isCompletedCourse, termName }: Props) {
  // ── Parse assignments ───────────────────────────────────────────────────────
  const allAssignments: Assignment[] = useMemo(
    () => (Array.isArray(context.assignments) ? (context.assignments as Assignment[]) : []),
    [context.assignments]
  )

  // An assignment "counts" only if it has a positive point value
  const scoredAssignments = useMemo(
    () => allAssignments.filter(
      (a) => typeof a.points_possible === 'number' && a.points_possible > 0 && typeof a.submission?.score === 'number'
    ),
    [allAssignments]
  )

  const remainingAssignments = useMemo(
    () => allAssignments.filter(
      (a) => typeof a.points_possible === 'number' && a.points_possible > 0 && a.submission?.score == null
    ),
    [allAssignments]
  )

  // ── Totals ──────────────────────────────────────────────────────────────────
  const totalEarned = useMemo(
    () => scoredAssignments.reduce((s, a) => s + (a.submission!.score as number), 0),
    [scoredAssignments]
  )
  const gradedPossible = useMemo(
    () => scoredAssignments.reduce((s, a) => s + a.points_possible!, 0),
    [scoredAssignments]
  )
  const remainingPossible = useMemo(
    () => remainingAssignments.reduce((s, a) => s + a.points_possible!, 0),
    [remainingAssignments]
  )
  const totalInCourse = gradedPossible + remainingPossible
  const currentPct = gradedPossible > 0 ? (totalEarned / gradedPossible) * 100 : 0

  // ── Enrollment grade — read exactly what Canvas provides, never compute ──────
  const enrollmentGrade = useMemo(() => {
    if (!Array.isArray(context.enrollment) || context.enrollment.length === 0) return { score: null, letter: null }
    const e = (context.enrollment as Record<string, unknown>[])[0]
    const grades = e?.grades as Record<string, unknown> | undefined
    const score = typeof grades?.current_score === 'number' ? grades.current_score : null
    const letter = typeof grades?.current_grade === 'string' ? grades.current_grade : null
    return { score, letter }
  }, [context.enrollment])

  // For display: Canvas letter grade > Canvas score > calculated score from assignment points
  const displayGradeText: string | null =
    enrollmentGrade.letter
      ? enrollmentGrade.letter
      : enrollmentGrade.score !== null
        ? `${fmt(enrollmentGrade.score)}%`
        : gradedPossible > 0
          ? `${fmt(currentPct)}%`
          : null

  // For color: prefer score (precise) over falling back
  const displayGradeScore: number | null =
    enrollmentGrade.score ?? (gradedPossible > 0 ? currentPct : null)

  // ── Calculator 1: "What do I need?" ────────────────────────────────────────
  const [targetIdx, setTargetIdx] = useState(0)
  const target = TARGET_GRADES[targetIdx]

  const pointsNeededForTarget = (target.pct / 100) * totalInCourse
  const pointsStillNeeded = pointsNeededForTarget - totalEarned
  const requiredPct =
    remainingPossible > 0 ? (pointsStillNeeded / remainingPossible) * 100 : null

  // ── Calculator 2: "What's my grade if…" ───────────────────────────────────
  const [hyp, setHyp] = useState<Record<string, string>>(() =>
    Object.fromEntries(remainingAssignments.map((a) => [String(a.id), '100']))
  )

  const projectedEarned =
    totalEarned +
    remainingAssignments.reduce((s, a) => {
      const v = parseFloat(hyp[String(a.id)] ?? '100')
      const pct = isNaN(v) ? 100 : Math.max(0, v)
      return s + (pct / 100) * a.points_possible!
    }, 0)

  const projectedGrade = totalInCourse > 0 ? (projectedEarned / totalInCourse) * 100 : null

  // ── Empty state ─────────────────────────────────────────────────────────────
  if (totalInCourse === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center p-8">
        <p className="font-semibold text-content-primary" style={{ fontSize: 16 }}>
          No grade data available
        </p>
        <p className="text-content-muted" style={{ fontSize: 13 }}>
          No point-based assignments found for this course yet.
        </p>
      </div>
    )
  }

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto" style={{ maxWidth: 800, padding: '20px 16px 48px' }}>

        {/* ── Info panel ──────────────────────────────────────────────────── */}
        <div
          className="rounded-2xl border border-surface-primary mb-5"
          style={{ padding: '16px 20px', backgroundColor: 'var(--bg-secondary)' }}
        >
          <p
            className="font-semibold text-content-muted mb-3"
            style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.07em' }}
          >
            {isCompletedCourse ? (termName ? `Final Grades · ${termName}` : 'Final Grades') : 'Grade Summary'}
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: '12px 20px',
            }}
          >
            <StatBox
              label="Current Grade"
              value={displayGradeText ?? '—'}
              sub={displayGradeText ? undefined : 'No data yet'}
              color={displayGradeScore !== null ? gradeColor(displayGradeScore) : undefined}
            />
            <StatBox
              label="Graded"
              value={`${scoredAssignments.length} of ${allAssignments.length}`}
              sub="assignments"
            />
            <StatBox
              label="Points Earned"
              value={`${fmt(totalEarned, 0)} / ${fmt(gradedPossible, 0)}`}
              sub="points so far"
            />
            <StatBox
              label="Remaining"
              value={String(remainingAssignments.length)}
              sub={`${fmt(remainingPossible, 0)} pts total`}
            />
          </div>
        </div>

        {/* ── Completed course note ───────────────────────────────────────── */}
        {isCompletedCourse && (
          <div
            className="rounded-2xl border border-surface-primary mb-5"
            style={{ padding: '12px 16px', backgroundColor: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center', gap: 10 }}
          >
            <span style={{ fontSize: 16 }}>🎓</span>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              This course is complete. Grade breakdown is read-only — the calculators below are hidden.
            </p>
          </div>
        )}

        {/* ── Two calculators ─────────────────────────────────────────────── */}
        {!isCompletedCourse && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: 16,
            alignItems: 'start',
          }}
        >

          {/* ── Calculator 1: What do I need? ───────────────────────────── */}
          <div
            className="rounded-2xl border border-surface-primary"
            style={{ padding: 20, backgroundColor: 'var(--bg-card)' }}
          >
            <h3 className="font-semibold text-content-primary" style={{ fontSize: 15 }}>
              What do I need?
            </h3>
            <p className="text-content-muted mt-0.5 mb-4" style={{ fontSize: 12 }}>
              Score needed on remaining work to reach your target
            </p>

            {/* Target grade selector */}
            <div className="mb-5">
              <label className="block text-content-secondary mb-1.5" style={{ fontSize: 12 }}>
                Target grade
              </label>
              <div className="relative">
                <select
                  value={targetIdx}
                  onChange={(e) => setTargetIdx(Number(e.target.value))}
                  className="w-full rounded-xl text-content-primary outline-none"
                  style={{
                    fontSize: 14,
                    fontWeight: 500,
                    padding: '9px 36px 9px 12px',
                    backgroundColor: 'var(--bg-tertiary)',
                    border: 'none',
                    cursor: 'pointer',
                    appearance: 'none',
                  }}
                >
                  {TARGET_GRADES.map((g, i) => (
                    <option key={g.label} value={i}>
                      {g.label} — {g.pct}%
                    </option>
                  ))}
                </select>
                <svg
                  className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-content-muted"
                  width="13"
                  height="13"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </div>
            </div>

            {/* Result */}
            {remainingAssignments.length === 0 ? (
              <div
                className="rounded-xl p-4 text-center"
                style={{
                  backgroundColor: 'var(--color-success-bg)',
                  border: '1px solid var(--color-success-border)',
                }}
              >
                <p className="font-semibold" style={{ fontSize: 14, color: 'var(--color-success)' }}>
                  All assignments graded!
                </p>
                <p className="mt-1" style={{ fontSize: 12, color: 'var(--color-success)' }}>
                  No remaining work to calculate.
                </p>
              </div>
            ) : requiredPct !== null && requiredPct < 0 ? (
              <div
                className="rounded-xl p-4"
                style={{
                  backgroundColor: 'var(--color-success-bg)',
                  border: '1px solid var(--color-success-border)',
                }}
              >
                <p className="font-bold" style={{ fontSize: 36, lineHeight: 1, color: 'var(--color-success)' }}>
                  Already secured!
                </p>
                <p className="mt-2" style={{ fontSize: 13, color: 'var(--color-success)' }}>
                  You've already earned enough points to achieve {target.label}. Remaining work will only help.
                </p>
              </div>
            ) : requiredPct !== null && requiredPct > 100 ? (
              <div
                className="rounded-xl p-4"
                style={{
                  backgroundColor: 'var(--color-error-bg)',
                  border: '1px solid var(--color-error-border)',
                }}
              >
                <p className="font-bold" style={{ fontSize: 36, lineHeight: 1, color: 'var(--color-error)' }}>
                  {fmt(requiredPct)}%
                </p>
                <p className="mt-2" style={{ fontSize: 13, color: 'var(--color-error)' }}>
                  Not mathematically possible with remaining work. Focus on extra credit if available.
                </p>
              </div>
            ) : requiredPct !== null ? (
              <>
                {/* Big result */}
                <div className="mb-4">
                  <span className="font-bold" style={{ fontSize: 48, lineHeight: 1, color: 'var(--accent-primary)' }}>
                    {fmt(requiredPct)}%
                  </span>
                  <p className="text-content-secondary mt-1" style={{ fontSize: 13 }}>
                    needed on your remaining{' '}
                    {remainingAssignments.length === 1
                      ? '1 assignment'
                      : `${remainingAssignments.length} assignments`}
                  </p>
                </div>

                {/* Progress bar */}
                <ProgressBar currentPct={currentPct} targetPct={target.pct} />

                {/* Breakdown */}
                <div className="mt-4 flex flex-col gap-2 pt-4" style={{ borderTop: '1px solid var(--border-primary)' }}>
                  <BreakdownRow
                    label="Current score"
                    value={`${fmt(totalEarned, 0)} / ${fmt(gradedPossible, 0)} pts (${fmt(currentPct)}%)`}
                  />
                  <BreakdownRow
                    label="Points still needed"
                    value={`${fmt(Math.max(0, pointsStillNeeded), 1)} of ${fmt(remainingPossible, 0)} remaining`}
                  />
                  <BreakdownRow
                    label="Target"
                    value={`${target.label} (≥${target.pct}%)`}
                  />
                </div>
              </>
            ) : null}
          </div>

          {/* ── Calculator 2: What's my grade if… ───────────────────────── */}
          <div
            className="rounded-2xl border border-surface-primary"
            style={{ padding: 20, backgroundColor: 'var(--bg-card)' }}
          >
            <h3 className="font-semibold text-content-primary" style={{ fontSize: 15 }}>
              What's my grade if…
            </h3>
            <p className="text-content-muted mt-0.5 mb-4" style={{ fontSize: 12 }}>
              Enter hypothetical scores to project your final grade
            </p>

            {/* Projected grade display */}
            {projectedGrade !== null && (
              <div
                className="rounded-xl p-3 mb-5 text-center"
                style={{ backgroundColor: 'var(--bg-tertiary)' }}
              >
                <p className="text-content-muted" style={{ fontSize: 11 }}>Projected Score</p>
                <p
                  className="font-bold mt-1"
                  style={{ fontSize: 40, lineHeight: 1, color: gradeColor(projectedGrade) }}
                >
                  {fmt(projectedGrade)}%
                </p>
              </div>
            )}

            {remainingAssignments.length === 0 ? (
              <p className="text-content-muted text-center" style={{ fontSize: 13 }}>
                No remaining assignments to project.
              </p>
            ) : (
              <>
                {/* Column headers */}
                <div
                  className="grid mb-2"
                  style={{ gridTemplateColumns: '1fr 52px 76px', gap: '0 8px' }}
                >
                  <span className="text-content-muted" style={{ fontSize: 11 }}>Assignment</span>
                  <span className="text-content-muted text-right" style={{ fontSize: 11 }}>Pts</span>
                  <span className="text-content-muted text-right" style={{ fontSize: 11 }}>Score %</span>
                </div>

                {/* Assignment rows */}
                <div
                  className="overflow-y-auto flex flex-col"
                  style={{ maxHeight: 320, marginRight: -4, paddingRight: 4 }}
                >
                  {remainingAssignments.map((a) => {
                    const id = String(a.id)
                    const val = hyp[id] ?? '100'
                    const parsed = parseFloat(val)
                    const isValid = !isNaN(parsed) && parsed >= 0
                    return (
                      <div
                        key={id}
                        className="grid items-center py-2"
                        style={{
                          gridTemplateColumns: '1fr 52px 76px',
                          gap: '0 8px',
                          borderBottom: '1px solid var(--border-primary)',
                        }}
                      >
                        <span
                          className="text-content-primary truncate"
                          style={{ fontSize: 13 }}
                          title={a.name ?? ''}
                        >
                          {a.name ?? 'Untitled'}
                        </span>
                        <span
                          className="text-content-muted text-right"
                          style={{ fontSize: 12 }}
                        >
                          {a.points_possible}
                        </span>
                        <div className="flex justify-end">
                          <input
                            type="number"
                            min={0}
                            max={150}
                            step={1}
                            value={val}
                            onChange={(e) => setHyp((prev) => ({ ...prev, [id]: e.target.value }))}
                            onWheel={(e) => (e.currentTarget as HTMLInputElement).blur()}
                            className="rounded-lg text-content-primary text-right outline-none"
                            style={{
                              width: 68,
                              fontSize: 13,
                              fontWeight: 500,
                              padding: '4px 8px',
                              backgroundColor: 'var(--bg-tertiary)',
                              border: `1px solid ${!isValid ? 'var(--color-error)' : 'transparent'}`,
                            }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Reset button */}
                <button
                  onClick={() =>
                    setHyp(Object.fromEntries(remainingAssignments.map((a) => [String(a.id), '100'])))
                  }
                  className="mt-3 text-content-muted hover:text-content-secondary transition-colors"
                  style={{ fontSize: 12 }}
                >
                  Reset all to 100%
                </button>
              </>
            )}
          </div>
        </div>
        )} {/* end !isCompletedCourse */}
      </div>
    </div>
  )
}
