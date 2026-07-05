import { Resend } from 'resend'

// NOTE: For the free Resend tier, onboarding@resend.dev only delivers to the
// email address that owns the Resend account. To send to any address, verify
// a custom domain at resend.com/domains and set RESEND_FROM_EMAIL accordingly.
const FROM = process.env.RESEND_FROM_EMAIL ?? 'Canvas AI <onboarding@resend.dev>'

type AssignmentRow = {
  name: string
  courseName: string
  due_at: string
  points_possible: number | null
  daysUntil: number
}

function dueLabel(days: number): string {
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

function rowBg(days: number): string {
  if (days <= 1) return '#fef2f2'
  if (days <= 3) return '#fff7ed'
  return '#ffffff'
}

function assignmentTableRows(assignments: AssignmentRow[]): string {
  if (assignments.length === 0) {
    return '<tr><td colspan="4" style="padding:16px;text-align:center;color:#9ca3af;font-size:13px;">No upcoming assignments in the next 7 days</td></tr>'
  }
  return assignments
    .map(
      (a) => `
    <tr style="background:${rowBg(a.daysUntil)};border-bottom:1px solid #f3f4f6;">
      <td style="padding:10px 12px;font-size:13px;color:#6b7280;white-space:nowrap;">${a.courseName}</td>
      <td style="padding:10px 12px;font-size:13px;color:#111827;font-weight:500;">${a.name}</td>
      <td style="padding:10px 12px;font-size:13px;color:${a.daysUntil <= 1 ? '#ef4444' : a.daysUntil <= 3 ? '#f97316' : '#374151'};font-weight:${a.daysUntil <= 3 ? '600' : '400'};white-space:nowrap;">${dueLabel(a.daysUntil)}</td>
      <td style="padding:10px 12px;font-size:12px;text-align:right;">
        ${a.points_possible != null ? `<span style="background:#f3f4f6;color:#6b7280;padding:2px 7px;border-radius:4px;">${a.points_possible} pts</span>` : ''}
      </td>
    </tr>`,
    )
    .join('\n')
}

function buildTestEmail(to: string, assignments: AssignmentRow[]): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Canvas AI — Reminders set up</title></head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:600px;margin:32px auto;padding:0 16px;">

    <!-- Header -->
    <div style="background:linear-gradient(135deg,#7c3aed,#6d28d9);padding:28px 32px;border-radius:12px 12px 0 0;text-align:center;">
      <div style="display:inline-flex;align-items:center;gap:10px;">
        <span style="font-size:22px;font-weight:700;color:#fff;letter-spacing:-0.5px;">Canvas AI</span>
      </div>
    </div>

    <!-- Body -->
    <div style="background:#ffffff;padding:28px 32px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 12px 12px;">
      <h2 style="color:#7c3aed;font-size:20px;font-weight:700;margin:0 0 8px;">You're all set! ✓</h2>
      <p style="color:#374151;font-size:15px;line-height:1.6;margin:0 0 20px;">
        Canvas AI will send deadline reminders to <strong>${to}</strong>.
      </p>

      <!-- Upcoming assignments -->
      <h3 style="color:#111827;font-size:15px;font-weight:600;margin:0 0 10px;">Upcoming assignments (next 7 days)</h3>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#f9fafb;border-bottom:1px solid #e5e7eb;">
            <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Course</th>
            <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Assignment</th>
            <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Due</th>
            <th style="padding:10px 12px;text-align:right;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Points</th>
          </tr>
        </thead>
        <tbody>${assignmentTableRows(assignments)}</tbody>
      </table>

      <!-- Callout -->
      <div style="margin-top:20px;padding:14px 16px;background:#f5f3ff;border-left:3px solid #7c3aed;border-radius:0 8px 8px 0;">
        <p style="color:#6b7280;font-size:13px;margin:0;line-height:1.5;">
          You'll receive reminders based on your configured timing preferences — such as 1 day or 3 hours before each deadline.
        </p>
      </div>
    </div>

    <!-- Footer -->
    <p style="text-align:center;color:#9ca3af;font-size:12px;margin-top:20px;line-height:1.5;">
      To stop receiving these emails, open Canvas AI and disable email reminders in the bell menu.
    </p>
  </div>
</body>
</html>`
}

function buildReminderEmail(assignments: AssignmentRow[]): string {
  const urgent = assignments.filter((a) => a.daysUntil <= 1)
  const subject =
    urgent.length > 0
      ? `🚨 ${urgent.length} assignment${urgent.length > 1 ? 's' : ''} due today or tomorrow — Canvas AI`
      : `📚 ${assignments.length} assignment${assignments.length > 1 ? 's' : ''} due soon — Canvas AI`

  void subject // used externally

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Canvas AI — Deadline Reminder</title></head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:600px;margin:32px auto;padding:0 16px;">

    <!-- Header -->
    <div style="background:linear-gradient(135deg,#7c3aed,#6d28d9);padding:28px 32px;border-radius:12px 12px 0 0;text-align:center;">
      <span style="font-size:22px;font-weight:700;color:#fff;letter-spacing:-0.5px;">Canvas AI</span>
      <p style="color:#c4b5fd;font-size:14px;margin:6px 0 0;">Deadline Reminder</p>
    </div>

    <!-- Body -->
    <div style="background:#ffffff;padding:28px 32px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 12px 12px;">
      <h2 style="color:#111827;font-size:18px;font-weight:700;margin:0 0 16px;">Here's what's coming up:</h2>

      <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#f9fafb;border-bottom:1px solid #e5e7eb;">
            <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Course</th>
            <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Assignment</th>
            <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Due</th>
            <th style="padding:10px 12px;text-align:right;font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Points</th>
          </tr>
        </thead>
        <tbody>${assignmentTableRows(assignments)}</tbody>
      </table>

      <div style="margin-top:20px;padding:14px 16px;background:#f5f3ff;border-left:3px solid #7c3aed;border-radius:0 8px 8px 0;">
        <p style="color:#6b7280;font-size:13px;margin:0;line-height:1.5;">
          Open Canvas AI to see your full to-do list, chat about assignments, and get AI-powered study advice.
        </p>
      </div>
    </div>

    <!-- Footer -->
    <p style="text-align:center;color:#9ca3af;font-size:12px;margin-top:20px;line-height:1.5;">
      To unsubscribe, open Canvas AI and disable email reminders in the bell icon menu.
    </p>
  </div>
</body>
</html>`
}

export async function POST(request: Request) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 })
  }

  const body = (await request.json()) as {
    to: string
    reminderType: 'test' | 'reminder'
    assignments?: AssignmentRow[]
  }

  const { to, reminderType, assignments = [] } = body

  if (!to || !to.includes('@')) {
    return Response.json({ error: 'Invalid email address' }, { status: 400 })
  }

  const resend = new Resend(apiKey)

  const sevenDayAssignments = assignments
    .filter((a) => a.daysUntil >= 0 && a.daysUntil <= 7)
    .sort((a, b) => a.daysUntil - b.daysUntil)

  try {
    if (reminderType === 'test') {
      await resend.emails.send({
        from: FROM,
        to,
        subject: 'Canvas AI — Reminders are set up! ✓',
        html: buildTestEmail(to, sevenDayAssignments),
      })
    } else {
      const urgentCount = assignments.filter((a) => a.daysUntil <= 1).length
      const subject =
        urgentCount > 0
          ? `🚨 ${urgentCount} assignment${urgentCount > 1 ? 's' : ''} due today or tomorrow — Canvas AI`
          : `📚 ${assignments.length} assignment${assignments.length > 1 ? 's' : ''} due soon — Canvas AI`

      await resend.emails.send({
        from: FROM,
        to,
        subject,
        html: buildReminderEmail(sevenDayAssignments),
      })
    }

    return Response.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to send email'
    return Response.json({ error: message }, { status: 500 })
  }
}
