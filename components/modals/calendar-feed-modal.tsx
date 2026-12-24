'use client'

import { useEffect, useState } from 'react'
import { Calendar, CalendarPlus, ExternalLink, RefreshCw, Rss } from 'lucide-react'
import {
  getCalendarFeedInfoAction,
  regenerateCalendarFeedTokenAction,
  type CalendarFeedInfo,
} from '@/app/actions/calendar-feed'
import { CopyButton } from '@/components/ui/copy-button'
import { Field, FormError, INPUT } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { errorMessage, unwrap } from '@/lib/action-result'

/** The private .ics address: copy it, subscribe to it, or replace it */
export function CalendarFeedModal({ onClose }: { onClose: () => void }) {
  const [feed, setFeed] = useState<CalendarFeedInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    unwrap(getCalendarFeedInfoAction())
      .then(setFeed)
      .catch((err) => setError(errorMessage(err, 'Failed to load the calendar feed')))
  }, [])

  const replaceLink = async () => {
    if (!window.confirm('Replace the feed link? Calendars subscribed to the old one stop updating.')) return
    setBusy(true)
    setError(null)
    try {
      setFeed(await unwrap(regenerateCalendarFeedTokenAction()))
    } catch (err) {
      setError(errorMessage(err, 'Failed to replace the feed link'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Calendar feed (.ics)"
      subtitle="A read-only feed of your deals’ next actions"
      icon={<Rss size={17} className="text-[#266df0] shrink-0" />}
      size="lg"
      onClose={onClose}
    >
      <div className="p-6 space-y-4 overflow-y-auto">
        <FormError>{error}</FormError>
        <Field
          label="Private link"
          htmlFor="feed-url"
          hint="Subscribe once; calendar apps refresh it every few hours. Anyone with the link, and your calendar service, can read the next actions, deal titles, stages and client names. Notes and values are never included."
        >
          <div className="flex items-center gap-2">
            <input
              id="feed-url"
              data-autofocus
              readOnly
              value={feed?.feedUrl ?? 'Loading…'}
              onFocus={(e) => e.target.select()}
              className={`${INPUT} font-mono text-[12px]`}
            />
            <CopyButton text={feed?.feedUrl ?? ''} />
          </div>
        </Field>

        {feed && (
          <div className="flex flex-wrap gap-2">
            <a href={feed.googleCalendarUrl} target="_blank" rel="noopener noreferrer" className="select-button">
              <Calendar size={14} /> Google Calendar <ExternalLink size={12} />
            </a>
            <a href={feed.webcalUrl} className="select-button">
              <CalendarPlus size={14} /> Apple or desktop calendar
            </a>
          </div>
        )}

        <button
          type="button"
          onClick={replaceLink}
          disabled={busy || !feed}
          className="flex items-center gap-1 text-[12px] text-slate-600 hover:text-[#d92d20] transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> Replace the link
        </button>
      </div>
    </Modal>
  )
}
