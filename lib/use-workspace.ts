'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAuthStatus, logoutOperator, updateWorkspaceSettingsAction } from '@/app/actions/auth'
import {
  changeInvoiceAction,
  changeTaskAction,
  createContactAction,
  createDealAction,
  deleteContactAction,
  deleteDealAction,
  deleteFollowUpAction,
  fetchWorkspaceData,
  moveDealStageAction,
  toggleFollowUpAction,
  updateContactAction,
  updateDealAction,
  updateDealNotesAction,
  updateFollowUpAction,
} from '@/app/actions/crm'
import { browserTimeZone } from '@/lib/date-utils'
import { errorMessage, unwrap, type ActionResult } from '@/lib/action-result'
import { OPERATOR_CONFIG } from '@/lib/config'
import { Contact, Deal, DealStage, FollowUpItem, WorkspaceSettings, withStage } from '@/lib/crm-types'
import { fixture, readDataMode } from '@/lib/home/worst-case'
import { applyInvoiceChange, type InvoiceChange } from '@/lib/invoices'
import { applyTaskChange, type TaskChange } from '@/lib/tasks'
import { forgetNotes } from '@/lib/use-notes-autosave'
import type { AddToast } from '@/lib/use-toasts'

/** Coming back to the tab reloads the data, but not more often than this */
const REFRESH_AFTER_MS = 10_000

const DEFAULT_SETTINGS: WorkspaceSettings = {
  operatorName: OPERATOR_CONFIG.name,
  operatorEmail: OPERATOR_CONFIG.email,
  operatorRole: OPERATOR_CONFIG.role,
  currency: OPERATOR_CONFIG.currency,
  currencySymbol: OPERATOR_CONFIG.currencySymbol,
  locale: OPERATOR_CONFIG.locale,
  isClaimed: false,
}

type Row = { id: string }

/** A change to a deal that is on screen but not yet confirmed by the server */
interface PendingChange {
  dealId: string
  apply: (deal: Deal) => Deal
}

/** State updaters for a list of rows */
const put = <T extends Row>(row: T) => (list: T[]) => list.map((x) => (x.id === row.id ? row : x))
const patch = <T extends Row>(id: string, fields: Partial<T>) => (list: T[]) =>
  list.map((x) => (x.id === id ? { ...x, ...fields } : x))
/** Undo an optimistic edit, unless a newer one has replaced it */
const undo = <T extends Row>(edited: T, previous: T) => (list: T[]) => list.map((x) => (x === edited ? previous : x))
const drop = <T extends Row>(id: string) => (list: T[]) => list.filter((x) => x.id !== id)
/** Undo an optimistic delete: back to where it was */
const reinsert = <T extends Row>(row: T, index: number) => (list: T[]) =>
  list.some((x) => x.id === row.id) ? list : [...list.slice(0, index), row, ...list.slice(index)]

/**
 * The whole workspace on the client: it is loaded once, changed optimistically,
 * then replaced with what the server action returns (or taken back if it fails).
 */
export function useWorkspace(addToast: AddToast) {
  /** Deals as the server last returned them */
  const [savedDeals, setDeals] = useState<Deal[]>([])
  const [pending, setPending] = useState<PendingChange[]>([])
  // Unconfirmed changes are applied on top, so an answer to one save can't hide another that is still on its way
  const deals = useMemo(
    () =>
      savedDeals.map((deal) => pending.reduce((d, change) => (change.dealId === d.id ? change.apply(d) : d), deal)),
    [savedDeals, pending]
  )

  const [contacts, setContacts] = useState<Contact[]>([])
  const [followUps, setFollowUps] = useState<FollowUpItem[]>([])
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS)

  const [isLoading, setIsLoading] = useState(true)
  /** True once deals and clients have arrived at least once */
  const [hasData, setHasData] = useState(false)
  const [authRequired, setAuthRequired] = useState(false)
  const [openToNetwork, setOpenToNetwork] = useState(false)
  const [isAuthenticated, setIsAuthenticated] = useState(true)
  const [isSetupComplete, setIsSetupComplete] = useState(true)

  /** Saves running now, and saves ever started: a reload that overlaps one would show old data */
  const saves = useRef({ running: 0, started: 0 })
  const loadedAt = useRef(0)

  const save = async <T>(call: () => Promise<ActionResult<T>>): Promise<T> => {
    saves.current.running++
    saves.current.started++
    try {
      return await unwrap(call())
    } finally {
      saves.current.running--
    }
  }

  const fetchData = useCallback(async () => {
    const startedBefore = saves.current.started
    const data = await unwrap(fetchWorkspaceData())
    // Something was saved meanwhile, so this copy may already be out of date
    if (saves.current.started !== startedBefore) return
    setDeals(data.deals)
    setContacts(data.contacts)
    setFollowUps(data.followUps)
    if (data.settings) setSettings(data.settings)
    loadedAt.current = Date.now()
  }, [])

  const loadData = useCallback(async () => {
    try {
      const auth = await getAuthStatus()
      setAuthRequired(auth.required)
      setOpenToNetwork(auth.openToNetwork)
      setIsAuthenticated(auth.authenticated)
      setIsSetupComplete(auth.isSetupComplete)
      if (auth.settings) setSettings(auth.settings)
      // Locked: only the name on the passcode screen is known
      else if (auth.operatorName) setSettings({ ...DEFAULT_SETTINGS, operatorName: auth.operatorName })
      if (!auth.isSetupComplete || !auth.authenticated) return

      // Agents ask the server what is due today, and its clock is often on UTC: tell it where the operator is
      const timeZone = browserTimeZone()
      if (timeZone && auth.settings && auth.settings.timeZone !== timeZone) {
        await updateWorkspaceSettingsAction({ timeZone }).catch(() => {})
      }

      await fetchData()

      // Dev only: ?data=… swaps in stress fixtures (see lib/home/worst-case.ts)
      const mode = readDataMode()
      if (mode) {
        const fake = fixture(mode)
        setDeals(fake.deals)
        setContacts(fake.contacts)
        setFollowUps(fake.followUps)
        const { operatorName } = fake
        if (operatorName) setSettings((s) => ({ ...s, operatorName }))
      }
      setHasData(true)
    } catch (err) {
      console.error('Failed to load workspace data:', err)
      addToast(errorMessage(err, 'Error loading workspace data'), undefined, 'warning')
    } finally {
      setIsLoading(false)
    }
  }, [addToast, fetchData])

  useEffect(() => {
    loadData()
  }, [loadData])

  // An agent may have changed the workspace through the API: catch up when the tab is looked at again
  useEffect(() => {
    if (!hasData || !isAuthenticated || readDataMode()) return
    const refresh = () => {
      if (document.visibilityState !== 'visible' || saves.current.running > 0) return
      if (Date.now() - loadedAt.current < REFRESH_AFTER_MS) return
      loadedAt.current = Date.now()
      // Offline or signed out: what is on screen stays, and the next save says what is wrong
      fetchData().catch(() => {})
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [hasData, isAuthenticated, fetchData])

  /** A save failed: say why (the server already turned the error into plain words) */
  const failed = (err: unknown, fallback: string) => addToast(errorMessage(err, fallback), undefined, 'warning')

  // Saving a deal under a new client name creates that client on the server
  const loadNewClient = (contactId?: string) => {
    if (!contactId || contacts.some((c) => c.id === contactId)) return
    // On failure the deal is still saved; the client list catches up on the next load
    fetchData().catch(() => {})
  }

  /** Adds from a form. Resolves to what went wrong, for the form to show, or null once saved. */
  const addDeal = async (fields: Omit<Deal, 'id'>): Promise<string | null> => {
    try {
      const created = await save(() => createDealAction(fields))
      setDeals((list) => [created, ...list])
      loadNewClient(created.contactId)
      addToast(`Added deal "${created.title}"`)
      return null
    } catch (err) {
      return errorMessage(err, 'Failed to create deal')
    }
  }

  /** Shows a change to a deal at once, saves it, and takes it back if that fails (then it throws) */
  const changeDeal = async (dealId: string, apply: PendingChange['apply'], call: () => Promise<ActionResult<Deal>>) => {
    const change = { dealId, apply }
    setPending((list) => [...list, change])
    try {
      const saved = await save(call)
      setDeals(put(saved))
      return saved
    } catch (err) {
      // It may have failed because the deal changed or went away: show what is really there
      fetchData().catch(() => {})
      throw err
    } finally {
      setPending((list) => list.filter((c) => c !== change))
    }
  }

  /** Saves the changed fields of an edit form; see addDeal for the result */
  const updateDeal = async (id: string, changes: Partial<Deal>, notesBase: string): Promise<string | null> => {
    try {
      const saved = await changeDeal(
        id,
        (deal) => ({ ...withStage(deal, changes.stage ?? deal.stage), ...changes }),
        () => updateDealAction({ id, ...changes }, notesBase)
      )
      loadNewClient(saved.contactId)
      addToast(`Deal "${saved.title}" updated`)
      return null
    } catch (err) {
      return errorMessage(err, 'Failed to update deal')
    }
  }

  const deleteDeal = async (id: string) => {
    const index = deals.findIndex((d) => d.id === id)
    const removed = deals[index]
    setDeals(drop(id))
    try {
      await save(() => deleteDealAction(id))
      forgetNotes(id)
      addToast('Deal deleted')
    } catch (err) {
      if (removed) setDeals(reinsert(removed, index))
      failed(err, 'Failed to delete deal')
    }
  }

  const moveDealStage = async (id: string, stage: DealStage) => {
    try {
      await changeDeal(id, (deal) => withStage(deal, stage), () => moveDealStageAction(id, stage))
      addToast(stage === 'Closed' ? 'Deal closed: contract signed, PM starts' : `Moved deal to ${stage}`)
    } catch (err) {
      failed(err, 'Failed to move deal stage')
    }
  }

  /** Resolves to whether it was saved, so what was typed is thrown away only then */
  const changeTask = async (dealId: string, change: TaskChange): Promise<boolean> => {
    try {
      await changeDeal(
        dealId,
        (deal) => ({ ...deal, deliverables: applyTaskChange(deal.deliverables ?? [], change) }),
        () => changeTaskAction(dealId, change)
      )
      return true
    } catch (err) {
      failed(err, 'Failed to save the task')
      return false
    }
  }

  /** See addDeal for the result */
  const changeInvoice = async (dealId: string, change: InvoiceChange): Promise<string | null> => {
    try {
      await changeDeal(
        dealId,
        (deal) => ({ ...deal, invoices: applyInvoiceChange(deal.invoices ?? [], change, deal, settings) }),
        () => changeInvoiceAction(dealId, change)
      )
      return null
    } catch (err) {
      return errorMessage(err, 'Failed to save the invoice')
    }
  }

  /**
   * Autosave from the notes editor, so no toast when it works. `base` is the text the edit
   * started from. Resolves to the saved text, which includes what an agent added, or null.
   */
  const saveNotes = async (dealId: string, notes: string, base: string): Promise<string | null> => {
    try {
      const saved = await changeDeal(dealId, (deal) => ({ ...deal, notes }), () => updateDealNotesAction(dealId, notes, base))
      return saved.notes ?? ''
    } catch (err) {
      addToast(`Notes not saved. Your text is kept until you reload this page. ${errorMessage(err, '')}`.trim(), undefined, 'warning')
      return null
    }
  }

  /** See addDeal for the result */
  const addClient = async (fields: Omit<Contact, 'id'>): Promise<string | null> => {
    try {
      const created = await save(() => createContactAction(fields))
      setContacts((list) => [created, ...list])
      addToast(`Added client "${created.name}"`)
      return null
    } catch (err) {
      return errorMessage(err, 'Failed to create client')
    }
  }

  /** Saves the changed fields of an edit form; see addDeal for the result */
  const updateClient = async (id: string, changes: Partial<Contact>): Promise<string | null> => {
    try {
      const saved = await save(() => updateContactAction({ id, ...changes }))
      setContacts(put(saved))
      // The server copies the name and email onto the client's deals; mirror that here
      setDeals((list) =>
        list.map((d) => (d.contactId === id ? { ...d, contactName: saved.name, contactEmail: saved.email || undefined } : d))
      )
      addToast(`Client "${saved.name}" updated`)
      return null
    } catch (err) {
      return errorMessage(err, 'Failed to update client')
    }
  }

  // Server first: a client with deals can't be deleted
  const deleteClient = async (id: string, name: string) => {
    const linked = deals.filter((d) => d.contactId === id).length
    if (linked > 0) {
      const count = `${linked} deal${linked === 1 ? '' : 's'}`
      addToast(`"${name}" still has ${count}. Delete or reassign them first.`, undefined, 'warning')
      return
    }
    try {
      await save(() => deleteContactAction(id))
      setContacts(drop(id))
      addToast(`Client "${name}" deleted`)
    } catch (err) {
      failed(err, 'Failed to delete client')
    }
  }

  /** See addDeal for the result */
  const updateFollowUp = async (edited: FollowUpItem): Promise<string | null> => {
    try {
      const saved = await save(() => updateFollowUpAction(edited))
      setFollowUps(put(saved))
      addToast('Follow-up updated')
      return null
    } catch (err) {
      return errorMessage(err, 'Failed to update follow-up')
    }
  }

  const toggleFollowUp = async (id: string) => {
    const previous = followUps.find((f) => f.id === id)
    if (!previous) return
    const toggled: FollowUpItem = { ...previous, completed: !previous.completed }
    setFollowUps(put(toggled))
    try {
      setFollowUps(patch<FollowUpItem>(id, { completed: await save(() => toggleFollowUpAction(id)) }))
    } catch (err) {
      setFollowUps(undo(toggled, previous))
      failed(err, 'Failed to update follow-up')
    }
  }

  const deleteFollowUp = async (id: string) => {
    const index = followUps.findIndex((f) => f.id === id)
    const removed = followUps[index]
    setFollowUps(drop(id))
    try {
      await save(() => deleteFollowUpAction(id))
      addToast('Follow-up removed')
    } catch (err) {
      if (removed) setFollowUps(reinsert(removed, index))
      failed(err, 'Failed to delete follow-up')
    }
  }

  const lock = async () => {
    await logoutOperator()
    setIsAuthenticated(false)
    addToast('Workspace locked')
  }

  /** Setup finished or passcode accepted */
  const unlock = () => {
    setIsSetupComplete(true)
    setIsAuthenticated(true)
    return loadData()
  }

  return {
    deals,
    contacts,
    followUps,
    settings,
    setSettings,
    isLoading,
    hasData,
    authRequired,
    openToNetwork,
    isAuthenticated,
    isSetupComplete,
    loadData,
    lock,
    unlock,
    addDeal,
    updateDeal,
    deleteDeal,
    moveDealStage,
    changeTask,
    changeInvoice,
    saveNotes,
    addClient,
    updateClient,
    deleteClient,
    updateFollowUp,
    toggleFollowUp,
    deleteFollowUp,
  }
}
