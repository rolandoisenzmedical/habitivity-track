import { createClient } from '@supabase/supabase-js'
import type { Change, Conflict, Habit, Log } from './domain'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const remote = url && key ? createClient(url, key, { auth: { flowType: 'pkce' } }) : null
export const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const offlineKey = 'daymark.offline-owner'
export function offlineOwner() { return localStorage.getItem(offlineKey) }
export function rememberOwner(owner: string | null) {
  if (owner) localStorage.setItem(offlineKey, owner)
  else localStorage.removeItem(offlineKey)
}
export type Store = { zone: string; habits: Habit[]; logs: Log[]; conflicts: Conflict[]; queue: Change[] }
export const emptyStore = (): Store => ({ zone: deviceZone, habits: [], logs: [], conflicts: [], queue: [] })

function access<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('daymark', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('accounts')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const transaction = db.transaction('accounts', mode)
      const request = action(transaction.objectStore('accounts'))
      transaction.oncomplete = () => { db.close(); resolve(request.result) }
      transaction.onabort = () => { db.close(); reject(transaction.error ?? request.error) }
    }
  })
}
export async function load(account: string): Promise<Store> {
  return await access('readonly', store => store.get(account)) ?? emptyStore()
}
export async function persist(account: string, state: Store) {
  await access('readwrite', store => store.put(state, account))
}
export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!remote) throw new Error('Cloud sync is unavailable.')
  const { data, error } = await remote.rpc(name, args)
  if (error) throw new Error(error.message)
  return data as T
}
export function withLog(logs: Log[], log: Log) {
  return [...logs.filter(old => old.habit !== log.habit || old.day !== log.day), log]
}
export function displayedLogs(state: Store) {
  return state.queue.reduce((logs, change) => withLog(logs, { ...change, revision: change.base }), state.logs)
}
export async function sync(account: string) {
  let local = await load(account)
  for (const change of local.queue) {
    const result = await rpc<{ log?: Log; conflict?: Conflict }>('daymark_write_log', { change })
    const latest = await load(account)
    local = {
      ...latest,
      queue: latest.queue.filter(item => item.id !== change.id),
      logs: result.log ? withLog(latest.logs, result.log) : latest.logs,
      conflicts: result.conflict ? [...latest.conflicts.filter(item => item.id !== result.conflict!.id), result.conflict] : latest.conflicts,
    }
    await persist(account, local)
  }
  const cloud = await rpc<Omit<Store, 'queue'>>('daymark_snapshot', { zone: local.zone })
  const latest = await load(account)
  const next = { ...cloud, queue: latest.queue }
  await persist(account, next)
  if ((await remote?.auth.getSession())?.data.session?.user.id === account) rememberOwner(account)
  return next
}
