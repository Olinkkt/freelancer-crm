'use server'

import { actionOrigin } from '@/lib/public-origin'
import { assertAuthenticated } from '@/lib/auth/session'
import {
  getOrCreateCalendarFeedToken,
  regenerateCalendarFeedToken,
} from '@/lib/db/repository'
import { sanitizeErrorMessage } from '@/lib/errors'

function buildFeedUrls(baseOrigin: string, token: string) {
  const feedUrl = `${baseOrigin}/api/calendar/feed/${token}`
  const webcalUrl = feedUrl.replace(/^https?:\/\//i, 'webcal://')
  const googleCalendarUrl = `https://calendar.google.com/calendar/r/settings/addbyurl?url=${encodeURIComponent(
    feedUrl
  )}`

  return {
    token,
    feedUrl,
    webcalUrl,
    googleCalendarUrl,
  }
}

export interface CalendarFeedInfo {
  success: boolean
  token: string
  feedUrl: string
  webcalUrl: string
  googleCalendarUrl: string
}

export async function getCalendarFeedInfoAction(): Promise<CalendarFeedInfo> {
  await assertAuthenticated()
  try {
    const token = await getOrCreateCalendarFeedToken()
    const origin = await actionOrigin()
    return {
      success: true,
      ...buildFeedUrls(origin, token),
    }
  } catch (err: any) {
    throw new Error(sanitizeErrorMessage(err, 'Failed to retrieve calendar feed URL'))
  }
}

export async function regenerateCalendarFeedTokenAction(): Promise<CalendarFeedInfo> {
  await assertAuthenticated()
  try {
    const token = await regenerateCalendarFeedToken()
    const origin = await actionOrigin()
    return {
      success: true,
      ...buildFeedUrls(origin, token),
    }
  } catch (err: any) {
    throw new Error(sanitizeErrorMessage(err, 'Failed to regenerate calendar feed token'))
  }
}
