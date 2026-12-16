import type { Operation } from '../registry'
import { getWorkspace, getToday, getProjectsOverview, search, listDeals, getDeal, listClients, getClient, listFollowUps } from './read'
import { createDeal, updateDeal, deleteDeal, advanceDealStage, setNextAction, setWaiting, addNote } from './deals'
import { addTask, updateTask, deleteTask } from './tasks'
import { addInvoice, updateInvoice } from './invoices'
import { createClient, updateClient, deleteClient } from './clients'
import { createFollowUp, toggleFollowUp } from './follow-ups'

/** Every operation, in the order docs and tool lists show them */
export const OPERATIONS: Operation[] = [
  getWorkspace,
  getToday,
  getProjectsOverview,
  search,
  listDeals,
  getDeal,
  listClients,
  getClient,
  listFollowUps,
  createDeal,
  updateDeal,
  advanceDealStage,
  setNextAction,
  setWaiting,
  addNote,
  addTask,
  updateTask,
  deleteTask,
  addInvoice,
  updateInvoice,
  deleteDeal,
  createClient,
  updateClient,
  deleteClient,
  createFollowUp,
  toggleFollowUp,
] as unknown as Operation[]

export const OPERATIONS_BY_NAME = new Map(OPERATIONS.map((op) => [op.name, op]))
