'use client'

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useEffect, useState } from 'react'
import type { CourseAnalytics } from '../api/canvas/analytics/route'

// ── Types ─────────────────────────────────────────────────────────────────────

type Course = { id: number; name: string; course_code: string }
type CourseContext = {
  assignments: unknown | null
  syllabus: unknown | null
  announcements: unknown | null
  modules: unknown | null
  enrollment: unknown | null
}

type Props = {
  courses: Course[]
  courseContext: Record<number, CourseContext>
  canvasUrl: string
  token: string
  onNavigateToCourse: (courseId: number) => void
}

type ChartColors = {
  grid: string
  text: string
  tooltipBg: string
  tooltipBorder: string
  accent: string
}

// ── Constants ─────────────────────────────────────────────────────────────────

const COURSE_COLORS = [
  '#7c3aed', '#2563eb', '#059669', '#d97706',
  '#dc2626', '#0891b2', '#db2777', '#ea580c',
]

function courseColor(index: number): string {
  return COURSE_COLORS[index % COURSE_COLORS.length]
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function letterGrade(pct: number): string {
  if (pct >= 93) return 'A'
  if (pct >= 90) return 'A-'
  if (pct >= 87) return 'B+'
  if (pct >= 83) return 'B'
  if (pct >= 80) return 'B-'
  if (pct >= 77) return 'C+'
  if (pct >= 73) return 'C'
  if (pct >= 70) return 'C-'
  if (pct >= 67) return 'D+'
  if (pct >= 63) return 'D'
  if (pct >= 60) return 'D-'
  return 'F'
}

function gradeColor(pct: number | null): string {
  if (pct === null) return 'var(--text-muted)'
  if (pct >= 80) return 'var(--color-success)'
  if (pct >= 70) return 'var(--color-warning)'
  return 'var(--color-error)'
}

function gradeBgColor(pct: number | null): string {
  if (pct === null) return 'transparent'
  if (pct >= 80) return 'var(--color-success-bg)'
  if (pct >= 70) return 'var(--color-warning-bg)'
  return 'var(--color-error-bg)'
}

function formatTrendDate(isoDate: string): string {
  const d = new Date(isoDate)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// ── Chart colors hook ─────────────────────────────────────────────────────────

function useChartColors(): ChartColors {
  const [colors, setColors] = useState<ChartColors>({
    grid: '#e5e5e5',
    text: '#8e8ea0',
    tooltipBg: '#ffffff',
    tooltipBorder: '#e5e5e5',
    accent: '#7c3aed',
  })

  useEffect(() => {
    const update = () => {
      const s = getComputedStyle(document.documentElement)
      setColors({
        grid: s.getPropertyValue('--border-primary').trim() || '#e5e5e5',
        text: s.getPropertyValue('--text-muted').trim() || '#8e8ea0',
        tooltipBg: s.getPropertyValue('--bg-card').trim() || '#ffffff',
        tooltipBorder: s.getPropertyValue('--border-primary').trim() || '#e5e5e5',
        accent: s.getPropertyValue('--accent-primary').trim() || '#7c3aed',
      })
    }
    update()
    const obs = new MutationObserver(update)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])

  return colors
}

// ── Section card ──────────────────────────────────────────────────────────────

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-primary)',
        borderRadius: 'var(--radius-lg)',
        padding: 20,
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 16 }}>
        {title}
      </h3>
      {children}
    </div>
  )
}

// ── Summary card ──────────────────────────────────────────────────────────────

function SummaryCard({
  label,
  value,
  sub,
  valueColor,
}: {
  label: string
  value: string
  sub: string
  valueColor: string
}) {
  return (
    <div
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-primary)',
        borderRadius: 'var(--radius-lg)',
        padding: 20,
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <p
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--text-muted)',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          marginBottom: 10,
        }}
      >
        {label}
      </p>
      <p style={{ fontSize: 34, fontWeight: 700, color: valueColor, lineHeight: 1 }}>{value}</p>
      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>{sub}</p>
    </div>
  )
}

// ── Course table row ──────────────────────────────────────────────────────────

function CourseTableRow({
  course,
  color,
  onClick,
}: {
  course: CourseAnalytics
  color: string
  onClick: () => void
}) {
  const hasGrade = course.currentGradePercent !== null
  const sparkData = course.gradeTrend.map((p, i) => ({ i, grade: p.grade }))

  return (
    <tr
      onClick={onClick}
      style={{
        borderBottom: '1px solid var(--border-primary)',
        cursor: 'pointer',
        transition: 'background-color 0.12s',
      }}
      onMouseEnter={(e) => {
        ;(e.currentTarget as HTMLElement).style.backgroundColor = 'var(--bg-tertiary)'
      }}
      onMouseLeave={(e) => {
        ;(e.currentTarget as HTMLElement).style.backgroundColor = ''
      }}
    >
      {/* Course */}
      <td style={{ padding: '12px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: color,
              flexShrink: 0,
            }}
          />
          <div>
            <p style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 13 }}>
              {course.courseCode}
            </p>
            <p
              style={{
                fontSize: 11,
                color: 'var(--text-muted)',
                marginTop: 1,
                maxWidth: 200,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {course.courseName}
            </p>
          </div>
        </div>
      </td>

      {/* Grade */}
      <td style={{ padding: '12px 12px' }}>
        {hasGrade ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                fontWeight: 700,
                color: gradeColor(course.currentGradePercent),
                fontSize: 15,
              }}
            >
              {Math.round(course.currentGradePercent! * 10) / 10}%
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                backgroundColor: gradeBgColor(course.currentGradePercent),
                color: gradeColor(course.currentGradePercent),
                padding: '2px 6px',
                borderRadius: 4,
              }}
            >
              {letterGrade(course.currentGradePercent!)}
            </span>
          </div>
        ) : (
          <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>—</span>
        )}
      </td>

      {/* Sparkline */}
      <td style={{ padding: '12px 12px' }}>
        {sparkData.length >= 2 ? (
          <LineChart width={80} height={28} data={sparkData}>
            <Line
              type="monotone"
              dataKey="grade"
              stroke={color}
              strokeWidth={1.5}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        ) : (
          <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>
        )}
      </td>

      {/* Assignments graded/total */}
      <td style={{ padding: '12px 12px', color: 'var(--text-secondary)', fontSize: 13 }}>
        {course.gradedCount}/{course.assignmentCount}
      </td>

      {/* Missing */}
      <td style={{ padding: '12px 12px' }}>
        <span
          style={{
            fontWeight: 600,
            color: course.missingCount > 0 ? 'var(--color-error)' : 'var(--color-success)',
            fontSize: 13,
          }}
        >
          {course.missingCount}
        </span>
      </td>
    </tr>
  )
}

// ── Loading skeleton ──────────────────────────────────────────────────────────

function LoadingSkeleton() {
  const block = (h: number, w: number | string = '100%') => (
    <div
      className="animate-pulse"
      style={{
        height: h,
        width: w,
        borderRadius: 12,
        backgroundColor: 'var(--bg-tertiary)',
      }}
    />
  )
  return (
    <div
      style={{
        flex: 1,
        overflowY: 'auto',
        padding: 24,
        backgroundColor: 'var(--bg-secondary)',
      }}
    >
      <div
        style={{
          maxWidth: 960,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        {block(28, 180)}
        <div className="grid grid-cols-2 lg:grid-cols-4" style={{ gap: 16 }}>
          {[0, 1, 2, 3].map((i) => block(100))}
        </div>
        {block(220)}
        {block(300)}
        <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 20 }}>
          {block(260)}
          {block(260)}
        </div>
        {block(200)}
      </div>
    </div>
  )
}

// ── Error state ───────────────────────────────────────────────────────────────

function ErrorState({ message }: { message: string }) {
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--color-error-border)',
          borderRadius: 'var(--radius-lg)',
          padding: 28,
          textAlign: 'center',
          maxWidth: 420,
        }}
      >
        <p style={{ color: 'var(--color-error)', fontWeight: 600, marginBottom: 8 }}>
          Failed to load analytics
        </p>
        <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>{message}</p>
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function AnalyticsView({
  courses,
  courseContext,
  canvasUrl: _canvasUrl,
  token: _token,
  onNavigateToCourse,
}: Props) {
  const [analytics, setAnalytics] = useState<CourseAnalytics[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const chart = useChartColors()

  useEffect(() => {
    const run = async () => {
      setLoading(true)
      setError(null)
      try {
        const courseContexts: Record<string, unknown> = {}
        for (const [id, ctx] of Object.entries(courseContext)) {
          courseContexts[id] = ctx
        }
        const res = await fetch('/api/canvas/analytics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ courses, courseContexts }),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        setAnalytics((await res.json()) as CourseAnalytics[])
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Unknown error')
      } finally {
        setLoading(false)
      }
    }
    run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (loading) return <LoadingSkeleton />
  if (error) return <ErrorState message={error} />
  if (!analytics) return null

  // ── Derived summary totals ────────────────────────────────────────────────

  const coursesWithGrade = analytics.filter((c) => c.currentGradePercent !== null)
  const overallGpa =
    coursesWithGrade.length > 0
      ? coursesWithGrade.reduce((s, c) => s + c.currentGradePercent!, 0) / coursesWithGrade.length
      : null

  const totalDueThisWeek = analytics.reduce((s, c) => s + c.dueThisWeek, 0)
  const totalMissing = analytics.reduce((s, c) => s + c.missingCount, 0)
  const totalSubmitted = analytics.reduce((s, c) => s + c.submittedCount, 0)
  const totalPastDue = analytics.reduce((s, c) => s + c.submittedCount + c.missingCount, 0)
  const submittedPct = totalPastDue > 0 ? Math.round((totalSubmitted / totalPastDue) * 100) : null

  // ── Section 2: grade per course ───────────────────────────────────────────

  const gradeBarData = analytics
    .filter((c) => c.currentGradePercent !== null)
    .map((c, idx) => ({
      code: c.courseCode.length > 14 ? c.courseCode.slice(0, 14) : c.courseCode,
      grade: Math.round(c.currentGradePercent! * 10) / 10,
      letter: letterGrade(c.currentGradePercent!),
      color: courseColor(courses.findIndex((x) => x.id === c.courseId)),
    }))

  // ── Section 3: grade trend ────────────────────────────────────────────────

  const allTrendDates = [
    ...new Set(analytics.flatMap((c) => c.gradeTrend.map((p) => p.date))),
  ].sort()

  const trendChartData = allTrendDates.map((date) => {
    const point: Record<string, string | number> = { date: formatTrendDate(date) }
    for (const course of analytics) {
      const match = course.gradeTrend.find((p) => p.date === date)
      if (match) point[course.courseCode] = match.grade
    }
    return point
  })
  const hasTrendData = analytics.some((c) => c.gradeTrend.length > 0)

  // ── Section 4: pie chart ──────────────────────────────────────────────────

  const totalAssignments = analytics.reduce((s, c) => s + c.assignmentCount, 0)
  const upcomingCount = Math.max(0, totalAssignments - totalSubmitted - totalMissing)
  const pieData = [
    { name: 'Submitted', value: totalSubmitted, color: '#22c55e' },
    { name: 'Missing/Late', value: totalMissing, color: '#ef4444' },
    { name: 'Upcoming', value: upcomingCount, color: '#a1a1aa' },
  ].filter((d) => d.value > 0)

  // ── Section 4: assignment groups bar chart ────────────────────────────────

  const groupAccum: Record<string, { total: number; count: number }> = {}
  for (const course of analytics) {
    for (const g of course.assignmentGroups) {
      if (!groupAccum[g.name]) groupAccum[g.name] = { total: 0, count: 0 }
      groupAccum[g.name].total += g.averageScore * g.count
      groupAccum[g.name].count += g.count
    }
  }
  const groupsData = Object.entries(groupAccum)
    .map(([name, { total, count }]) => ({
      name,
      score: Math.round((total / count) * 10) / 10,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)

  const tooltipStyle: React.CSSProperties = {
    backgroundColor: chart.tooltipBg,
    border: `1px solid ${chart.tooltipBorder}`,
    borderRadius: 8,
    fontSize: 12,
    color: 'var(--text-primary)',
    boxShadow: 'var(--shadow-md)',
  }

  const noData = analytics.every((c) => c.assignmentCount === 0)

  return (
    <div
      style={{
        flex: 1,
        overflowY: 'auto',
        padding: 24,
        backgroundColor: 'var(--bg-secondary)',
      }}
    >
      <div
        style={{
          maxWidth: 960,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        {/* Header */}
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>
            Analytics
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
            Performance overview across {courses.length} course{courses.length !== 1 ? 's' : ''}
            {noData && ' — open courses from the sidebar to load data'}
          </p>
        </div>

        {/* ── Section 1: Summary cards ─────────────────────────────────────── */}
        <div className="grid grid-cols-2 lg:grid-cols-4" style={{ gap: 16 }}>
          <SummaryCard
            label="Overall GPA"
            value={overallGpa !== null ? `${Math.round(overallGpa * 10) / 10}%` : '—'}
            sub={overallGpa !== null ? letterGrade(overallGpa) : 'No grade data'}
            valueColor={gradeColor(overallGpa)}
          />
          <SummaryCard
            label="Due This Week"
            value={String(totalDueThisWeek)}
            sub="assignments"
            valueColor={
              totalDueThisWeek > 3 ? 'var(--accent-primary)' : 'var(--text-primary)'
            }
          />
          <SummaryCard
            label="Missing / Overdue"
            value={String(totalMissing)}
            sub="assignments"
            valueColor={totalMissing > 0 ? 'var(--color-error)' : 'var(--color-success)'}
          />
          <SummaryCard
            label="Submitted on Time"
            value={submittedPct !== null ? `${submittedPct}%` : '—'}
            sub="of past-due work"
            valueColor={
              submittedPct === null
                ? 'var(--text-primary)'
                : submittedPct >= 80
                  ? 'var(--color-success)'
                  : 'var(--text-primary)'
            }
          />
        </div>

        {/* ── Section 2: Grade overview bar chart ──────────────────────────── */}
        {gradeBarData.length > 0 && (
          <SectionCard title="Grade by Course">
            <ResponsiveContainer
              width="100%"
              height={Math.max(120, gradeBarData.length * 48 + 24)}
            >
              <BarChart
                layout="vertical"
                data={gradeBarData}
                margin={{ top: 4, right: 56, bottom: 4, left: 4 }}
              >
                <CartesianGrid horizontal={false} stroke={chart.grid} strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: chart.text }}
                  tickFormatter={(v: number) => `${v}%`}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="code"
                  tick={{ fontSize: 12, fill: 'var(--text-primary)' }}
                  axisLine={false}
                  tickLine={false}
                  width={84}
                />
                <ReferenceLine
                  x={70}
                  stroke={chart.grid}
                  strokeDasharray="4 4"
                  label={{ value: '70', position: 'insideTopLeft', fontSize: 10, fill: chart.text }}
                />
                <ReferenceLine
                  x={80}
                  stroke={chart.grid}
                  strokeDasharray="4 4"
                  label={{ value: '80', position: 'insideTopLeft', fontSize: 10, fill: chart.text }}
                />
                <ReferenceLine
                  x={90}
                  stroke={chart.grid}
                  strokeDasharray="4 4"
                  label={{ value: '90', position: 'insideTopLeft', fontSize: 10, fill: chart.text }}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown) => [
                    `${Number(value).toFixed(1)}%`,
                    'Grade',
                  ]}
                  cursor={{ fill: 'transparent' }}
                />
                <Bar dataKey="grade" radius={[0, 4, 4, 0]} maxBarSize={30}>
                  {gradeBarData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                  <LabelList
                    dataKey="letter"
                    position="right"
                    style={{ fontSize: 12, fontWeight: 600, fill: chart.text }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </SectionCard>
        )}

        {/* ── Section 3: Grade trend line chart ────────────────────────────── */}
        {hasTrendData && trendChartData.length > 0 && (
          <SectionCard title="Grade Trend Over Time">
            <ResponsiveContainer width="100%" height={280}>
              <LineChart
                data={trendChartData}
                margin={{ top: 4, right: 12, bottom: 4, left: 0 }}
              >
                <CartesianGrid stroke={chart.grid} strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: chart.text }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: chart.text }}
                  tickFormatter={(v: number) => `${v}%`}
                  axisLine={false}
                  tickLine={false}
                  width={38}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown) => [`${Number(value).toFixed(1)}%`]}
                />
                <Legend
                  wrapperStyle={{ fontSize: 12, paddingTop: 16 }}
                  iconType="circle"
                  iconSize={8}
                />
                {analytics.map((course, i) =>
                  course.gradeTrend.length > 0 ? (
                    <Line
                      key={course.courseId}
                      type="monotone"
                      dataKey={course.courseCode}
                      stroke={courseColor(i)}
                      strokeWidth={2}
                      dot={{ r: 3, fill: courseColor(i), strokeWidth: 0 }}
                      activeDot={{ r: 5 }}
                      connectNulls
                    />
                  ) : null,
                )}
              </LineChart>
            </ResponsiveContainer>
          </SectionCard>
        )}

        {/* ── Section 4: Two-column breakdown ──────────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 20 }}>

          {/* Donut: assignment status */}
          <SectionCard title="Assignment Status">
            {totalAssignments > 0 ? (
              <>
                <div style={{ position: 'relative' }}>
                  <ResponsiveContainer width="100%" height={200}>
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={84}
                        dataKey="value"
                        paddingAngle={3}
                        startAngle={90}
                        endAngle={-270}
                      >
                        {pieData.map((entry, i) => (
                          <Cell key={i} fill={entry.color} stroke="transparent" />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(v: unknown) => [Number(v), '']}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  {/* Center text overlay */}
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      pointerEvents: 'none',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 30,
                        fontWeight: 700,
                        color: 'var(--text-primary)',
                        lineHeight: 1,
                      }}
                    >
                      {totalAssignments}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                      total
                    </span>
                  </div>
                </div>
                {/* Custom legend */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'center',
                    flexWrap: 'wrap',
                    gap: 14,
                    marginTop: 8,
                  }}
                >
                  {pieData.map((d) => (
                    <div
                      key={d.name}
                      style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: d.color,
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {d.name} ({d.value})
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <EmptyChartState />
            )}
          </SectionCard>

          {/* Bar: average score by type */}
          <SectionCard title="Average Score by Type">
            {groupsData.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart
                  data={groupsData}
                  margin={{ top: 16, right: 4, bottom: 28, left: 0 }}
                >
                  <CartesianGrid vertical={false} stroke={chart.grid} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: chart.text }}
                    axisLine={false}
                    tickLine={false}
                    angle={-18}
                    textAnchor="end"
                    dy={4}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 10, fill: chart.text }}
                    tickFormatter={(v: number) => `${v}%`}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: unknown) => [
                      `${Number(v).toFixed(1)}%`,
                      'Avg score',
                    ]}
                  />
                  <Bar
                    dataKey="score"
                    fill={chart.accent}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                  >
                    <LabelList
                      dataKey="score"
                      position="top"
                      style={{ fontSize: 10, fill: chart.text }}
                      formatter={(v: unknown) => `${Number(v).toFixed(0)}%`}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChartState />
            )}
          </SectionCard>
        </div>

        {/* ── Section 5: Course detail table ───────────────────────────────── */}
        <SectionCard title="Course Details">
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-primary)' }}>
                  {['Course', 'Grade', 'Trend', 'Graded / Total', 'Missing'].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: '8px 12px',
                        textAlign: 'left',
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--text-muted)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {analytics.map((course, i) => (
                  <CourseTableRow
                    key={course.courseId}
                    course={course}
                    color={courseColor(i)}
                    onClick={() => onNavigateToCourse(course.courseId)}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 12 }}>
            Click a row to open that course's chat.
          </p>
        </SectionCard>
      </div>
    </div>
  )
}

function EmptyChartState() {
  return (
    <div
      style={{
        height: 200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
        fontSize: 13,
      }}
    >
      No data yet — open your courses to load assignment data
    </div>
  )
}
