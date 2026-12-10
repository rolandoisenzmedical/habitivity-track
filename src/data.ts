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
type PendingChange = Change & { attempted?: true }
type RejectedChange = Change & { reason: string }
export type Store = { zone: string; habits: Habit[]; logs: Log[]; conflicts: Conflict[]; queue: PendingChange[]; rejected?: RejectedChange[] }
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
export async function removeAccountCache(account: string) {
  await access('readwrite', store => store.delete(account))
}
class RequestError extends Error {
  constructor(message: string, readonly code: string) { super(message) }
}
export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!remote) throw new Error('Cloud sync is unavailable.')
  const { data, error } = await remote.rpc(name, args).abortSignal(AbortSignal.timeout(12_000))
  if (error) throw new RequestError(error.message, error.code)
  return data as T
}
export function withLog(logs: Log[], log: Log) {
  return [...logs.filter(old => old.habit !== log.habit || old.day !== log.day), log]
}
export function displayedLogs(state: Store) {
  return state.queue.reduce((logs, change) => withLog(logs, { ...change, revision: change.base }), state.logs)
}
function sameEntry(first: Change, second: Change) {
  return first.habit === second.habit && first.day === second.day
}
export function queueChange(queue: PendingChange[], change: Change) {
  return [...queue.filter(item => item.attempted || !sameEntry(item, change)), change]
}
export async function sync(account: string) {
  let local = await load(account)
  while (local.queue.length) {
    const [pending] = local.queue
    // Keep the original operation ID until the server acknowledges it, even after a dropped response.
    if (!pending.attempted) {
      local = { ...local, queue: [{ ...pending, attempted: true }, ...local.queue.slice(1)] }
      await persist(account, local)
    }
    const { id, habit, day, value, base } = pending
    const change = { id, habit, day, value, base }
    let result: { log?: Log; conflict?: Conflict }
    try {
      result = await rpc('daymark_write_log', { change })
    } catch (error) {
      // Authentication, connectivity, and unknown failures keep their operation IDs for retry.
      if (!(error instanceof RequestError) || !(
        /^22[0-9A-Z]{3}$/.test(error.code) ||
        (error.code === 'P0001' && ['Invalid check-in.', 'Habit is unavailable.'].includes(error.message))
      )) throw error
      const latest = await load(account)
      local = {
        ...latest,
        queue: latest.queue.filter(item => item.id !== change.id),
        rejected: [...(latest.rejected ?? []), {
          ...change,
          reason: error.message === 'Habit is unavailable.' ? error.message : 'The server rejected this check-in value.',
        }],
      }
      await persist(account, local)
      continue
    }
    const latest = await load(account)
    const accepted = result.log
    const conflict = result.conflict
    local = {
      ...latest,
      queue: latest.queue.filter(item => item.id !== change.id).map(item =>
        accepted && !item.attempted && sameEntry(item, change) && item.base === base
          ? { ...item, base: accepted.revision }
          : item,
      ),
      logs: accepted ? withLog(latest.logs, accepted) : latest.logs,
      conflicts: conflict ? [...latest.conflicts.filter(item => item.id !== conflict.id), conflict] : latest.conflicts,
    }
    await persist(account, local)
  }
  const cloud = await rpc<Omit<Store, 'queue' | 'rejected'>>('daymark_snapshot', { zone: local.zone })
  const latest = await load(account)
  const next = { ...cloud, queue: latest.queue, rejected: latest.rejected }
  await persist(account, next)
  if ((await remote?.auth.getSession())?.data.session?.user.id === account) rememberOwner(account)
  return next
}

export function exportActivity(state: Store) {
  const payload = {
    format: 'habitivity-activity-v1',
    exportedAt: new Date().toISOString(),
    timeZone: state.zone,
    habits: state.habits,
    checkIns: displayedLogs(state).filter(log => log.value !== null).map(({ habit, day, value }) => ({ habit, day, value })),
    rejectedCheckIns: state.rejected ?? [],
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'habitivity-activity.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
