'use server'

import { assertAuthenticated } from '@/lib/auth/session'
import {
  connectInvoicer,
  disconnectInvoicer,
  getInvoicerStatus,
  syncAllContactsToInvoicer,
  type InvoicerStatus,
  type SyncSummary,
} from '@/lib/invoicer/sync'

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback)

export async function getInvoicerStatusAction(): Promise<InvoicerStatus> {
  await assertAuthenticated()
  return getInvoicerStatus()
}

/** Saves the connection, then pushes every client once */
export async function connectInvoicerAction(
  url: string,
  token: string
): Promise<{ ok: true; status: InvoicerStatus; summary: SyncSummary } | { ok: false; error: string }> {
  await assertAuthenticated()
  try {
    await connectInvoicer(url, token)
    const summary = await syncAllContactsToInvoicer()
    return { ok: true, status: await getInvoicerStatus(), summary }
  } catch (e) {
    return { ok: false, error: message(e, 'Could not connect to the Invoicer') }
  }
}

export async function syncInvoicerNowAction(): Promise<{ ok: true; status: InvoicerStatus; summary: SyncSummary } | { ok: false; error: string; status: InvoicerStatus }> {
  await assertAuthenticated()
  try {
    const summary = await syncAllContactsToInvoicer()
    return { ok: true, status: await getInvoicerStatus(), summary }
  } catch (e) {
    return { ok: false, error: message(e, 'Sync failed'), status: await getInvoicerStatus() }
  }
}

export async function disconnectInvoicerAction(): Promise<InvoicerStatus> {
  await assertAuthenticated()
  await disconnectInvoicer()
  return getInvoicerStatus()
}
