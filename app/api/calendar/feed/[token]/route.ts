import { getWorkspaceData, getWorkspaceSettings } from '@/lib/db/repository'
import { generateIcsCalendar } from '@/lib/calendar/ical-generator'
import { safeEqual } from '@/lib/safe-equal'

export const dynamic = 'force-dynamic'

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain' } })

export async function GET(_req: Request, props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params
  const settings = await getWorkspaceSettings()

  if (!settings?.calendarFeedToken || !safeEqual(token.trim(), settings.calendarFeedToken)) {
    return text('Unauthorized: Invalid or revoked calendar feed token', 401)
  }

  try {
    const { deals } = await getWorkspaceData()
    const ics = generateIcsCalendar({
      calendarName: `${settings.operatorName} — Freelancer CRM`,
      calendarDescription: `Deal next actions for ${settings.operatorName}`,
      deals,
    })
    return new Response(ics, {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="freelancer-crm.ics"',
        'Cache-Control': 'private, max-age=1800, stale-while-revalidate=3600',
      },
    })
  } catch (err) {
    console.error('[calendar feed]', err)
    return text('Failed to generate calendar feed', 500)
  }
}
