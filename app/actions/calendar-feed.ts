'use server'

import { actionOrigin } from '@/lib/public-origin'
import { runAction } from '@/lib/run-action'
import { getOrCreateCalendarFeedToken, regenerateCalendarFeedToken } from '@/lib/db/repository'

export interface CalendarFeedInfo {
  token: string
  feedUrl: string
  webcalUrl: string
  googleCalendarUrl: string
}

async function feedInfo(token: string): Promise<CalendarFeedInfo> {
  const feedUrl = `${await actionOrigin()}/api/calendar/feed/${token}`
  return {
    token,
    feedUrl,
    webcalUrl: feedUrl.replace(/^https?:\/\//i, 'webcal://'),
    googleCalendarUrl: `https://calendar.google.com/calendar/r/settings/addbyurl?url=${encodeURIComponent(feedUrl)}`,
  }
}

export async function getCalendarFeedInfoAction() {
  return runAction('Failed to retrieve calendar feed URL', async () => feedInfo(await getOrCreateCalendarFeedToken()))
}

export async function regenerateCalendarFeedTokenAction() {
  return runAction('Failed to regenerate calendar feed token', async () => feedInfo(await regenerateCalendarFeedToken()))
}
