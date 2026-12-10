import { Timer } from 'lucide-react'
import { useEffect, useState } from 'react'

type TimerDraft = { mode: 'stopwatch' | 'countdown'; length: string; started: number | null; elapsed: number }
export const timerPrefix = (account: string) => 'habitivity.timer:' + account + ':'
export const timerKey = (account: string, habit: string, day: string) => timerPrefix(account) + habit + ':' + day

function readTimer(key: string): TimerDraft | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}
export function hasSavedTimer(key: string) { return readTimer(key) !== null }

export function HabitTimer({ storageKey, target, onUse }: { storageKey: string; target: number; onUse: (minutes: number) => void }) {
  const [saved] = useState(() => readTimer(storageKey))
  const [mode, setMode] = useState(saved?.mode ?? 'stopwatch')
  const [length, setLength] = useState(saved?.length ?? String(Math.max(1, Math.min(180, Math.ceil(target)))))
  const [started, setStarted] = useState<number | null>(saved?.started ?? null)
  const [elapsed, setElapsed] = useState(saved?.elapsed ?? 0)
  const [now, setNow] = useState(Date.now)
  const [storageFailed, setStorageFailed] = useState(false)
  const limit = mode === 'countdown' ? Number(length) * 60_000 : Infinity
  const validLength = Number.isFinite(Number(length)) && Number(length) >= 1 && Number(length) <= 180
  const actual = Math.min(limit, elapsed + (started === null ? 0 : Math.max(0, now - started)))
  const active = elapsed > 0 || started !== null
  const complete = active && actual >= limit
  const seconds = mode === 'countdown' ? Math.ceil(Math.max(0, limit - actual) / 1000) : Math.floor(actual / 1000)
  const clock = Number.isFinite(seconds) ? String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0') : '00:00'

  useEffect(() => {
    try {
      if (active) localStorage.setItem(storageKey, JSON.stringify({ mode, length, started, elapsed }))
      else localStorage.removeItem(storageKey)
    } catch { setStorageFailed(true) }
  }, [storageKey, mode, length, started, elapsed, active])

  useEffect(() => {
    if (started === null || complete) return
    const tick = () => setNow(Date.now())
    const interval = window.setInterval(tick, 200)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [started, complete])

  function reset() {
    setStarted(null)
    setElapsed(0)
  }

  return <details className="entry-timer" open={active || undefined}>
    <summary><Timer size={17} aria-hidden="true"/> Use a timer</summary>
    <div className="timer-body">
      <div className="actions" role="group" aria-label="Timer mode">
        <button type="button" disabled={active} aria-pressed={mode === 'stopwatch'} onClick={() => setMode('stopwatch')}>Stopwatch</button>
        <button type="button" disabled={active} aria-pressed={mode === 'countdown'} onClick={() => setMode('countdown')}>Countdown</button>
      </div>
      {mode === 'countdown' && <label>Countdown minutes (1–180) <input inputMode="decimal" value={length} disabled={active} onChange={event => setLength(event.target.value)}/></label>}
      <strong className="timer-clock" role="timer" aria-label={mode === 'countdown' ? 'Time remaining' : 'Elapsed time'}>{clock}</strong>
      {complete && <p role="status">Countdown finished. Use the time to fill your check-in.</p>}
      <div className="actions">
        {!complete && (started === null
          ? <button type="button" disabled={mode === 'countdown' && !validLength} onClick={() => {
            const time = Date.now()
            setNow(time)
            setStarted(time)
          }}>{active ? 'Resume timer' : 'Start timer'}</button>
          : <button type="button" onClick={() => {
            setElapsed(Math.min(limit, elapsed + Math.max(0, Date.now() - started)))
            setStarted(null)
          }}>Pause timer</button>)}
        {active && <><button type="button" disabled={actual < 600} onClick={() => {
          const total = Math.min(limit, elapsed + (started === null ? 0 : Math.max(0, Date.now() - started)))
          onUse(Math.round(total / 600) / 100)
          setElapsed(total)
          setStarted(null)
        }}>Use elapsed time</button><button type="button" onClick={reset}>Discard timer</button></>}
      </div>
      <p>{storageFailed ? 'This browser could not save the timer. Keep this check-in open.' : 'The timer stays on this device until you save or discard it.'}</p>
    </div>
  </details>
}
