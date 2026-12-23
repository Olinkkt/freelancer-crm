'use server'

import { runAction } from '@/lib/run-action'
import {
  connectInvoicer,
  disconnectInvoicer,
  getInvoicerStatus,
  syncAllContactsToInvoicer,
} from '@/lib/invoicer/sync'

export async function getInvoicerStatusAction() {
  return runAction('Failed to load the Invoicer connection', () => getInvoicerStatus())
}

/** Saves the connection, then pushes every client once */
export async function connectInvoicerAction(url: string, token: string) {
  return runAction('Could not connect to the Invoicer', async () => {
    await connectInvoicer(url, token)
    const summary = await syncAllContactsToInvoicer()
    return { status: await getInvoicerStatus(), summary }
  })
}

export async function syncInvoicerNowAction() {
  return runAction('Sync failed', async () => {
    const summary = await syncAllContactsToInvoicer()
    return { status: await getInvoicerStatus(), summary }
  })
}

export async function disconnectInvoicerAction() {
  return runAction('Failed to disconnect the Invoicer', async () => {
    await disconnectInvoicer()
    return getInvoicerStatus()
  })
}
