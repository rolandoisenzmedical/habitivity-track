import { useState, type FormEvent } from 'react'
import { Compass, Download, LogOut, Mountain, Sprout, Sun } from 'lucide-react'
import { version } from '../package.json'
import { exportActivity, type Store } from './data'

const avatars = { Sprout, Sun, Mountain, Compass }
type Avatar = keyof typeof avatars
export type Preferences = { name: string; avatar: Avatar; showChallenge: boolean }
const defaults: Preferences = { name: '', avatar: 'Sprout', showChallenge: true }
const storageKey = (account: string) => 'habitivity.settings:' + account

export function loadPreferences(account: string): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(account)) ?? 'null') as Partial<Preferences> | null
    return {
      name: typeof saved?.name === 'string' ? saved.name.slice(0, 40) : defaults.name,
      avatar: saved?.avatar && Object.hasOwn(avatars, saved.avatar) ? saved.avatar : defaults.avatar,
      showChallenge: saved?.showChallenge !== false,
    }
  } catch {
    return defaults
  }
}

export function storePreferences(account: string, preferences: Preferences) {
  localStorage.setItem(storageKey(account), JSON.stringify(preferences))
}

export function ProfileAvatar({ avatar }: { avatar: Avatar }) {
  const Icon = avatars[avatar]
  return <span className="profile-avatar" aria-hidden="true"><Icon size={23}/></span>
}

type SettingsProps = {
  preferences: Preferences
  save: (preferences: Preferences) => void
  state: Store
  syncStatus: string
  canSync: boolean
  syncNow?: () => void
  signOut?: () => void
}

export function Settings({ preferences, save, state, syncStatus, canSync, syncNow, signOut }: SettingsProps) {
  const [draft, setDraft] = useState(preferences)
  const [feedback, setFeedback] = useState('')
  const [saveError, setSaveError] = useState(false)
  const changed = draft.name !== preferences.name || draft.avatar !== preferences.avatar
    || draft.showChallenge !== preferences.showChallenge

  function update(next: Preferences) {
    setDraft(next)
    setFeedback('')
    setSaveError(false)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = { ...draft, name: draft.name.trim() }
    try {
      save(next)
      setDraft(next)
      setFeedback('Settings saved.')
      setSaveError(false)
    } catch {
      setFeedback('This browser could not save your settings.')
      setSaveError(true)
    }
  }

  return <div className="settings">
    <form className="settings-card" aria-label="Personalization" onSubmit={submit}>
      <div className="settings-profile"><ProfileAvatar avatar={draft.avatar}/><div><h2>Profile</h2><p>Personalize Habitivity in this browser.</p></div></div>
      <label htmlFor="display-name">Display name</label>
      <input id="display-name" value={draft.name} maxLength={40} placeholder="Optional" onChange={event => update({ ...draft, name: event.target.value })}/>
      <label htmlFor="profile-avatar">Avatar</label>
      <select id="profile-avatar" value={draft.avatar} onChange={event => update({ ...draft, avatar: event.target.value as Avatar })}>
        {Object.keys(avatars).map(avatar => <option key={avatar}>{avatar}</option>)}
      </select>
      <label className="settings-toggle"><input type="checkbox" checked={draft.showChallenge} onChange={event => update({ ...draft, showChallenge: event.target.checked })}/> Show the daily challenge on Today</label>
      <div className="actions"><button className="primary" disabled={!changed}>Save settings</button><span role={saveError ? 'alert' : 'status'}>{feedback}</span></div>
    </form>
    <section className="settings-card" aria-labelledby="workspace-settings">
      <h2 id="workspace-settings">Workspace</h2>
      <dl>
        <div><dt>Sync status</dt><dd>{syncStatus}</dd></div>
        <div><dt>Tracking time zone</dt><dd>{state.zone}</dd></div>
      </dl>
      {state.queue.length > 0 && <p>{state.queue.length} {state.queue.length === 1 ? 'check-in waiting' : 'check-ins waiting'} to sync.</p>}
      <div className="actions">
        {syncNow && <button disabled={!canSync} onClick={syncNow}>Sync now</button>}
        <button disabled={!state.habits.length} onClick={() => exportActivity(state)}><Download size={17} aria-hidden="true"/> Export activity</button>
      </div>
    </section>
    <section className="settings-card" aria-labelledby="about-settings">
      <h2 id="about-settings">About Habitivity</h2>
      <p>App version {version}</p>
    </section>
    {signOut && <section className="settings-card" aria-labelledby="account-settings">
      <h2 id="account-settings">Account</h2>
      {!canSync && <p>Sign out is available when you’re online and the current sync has finished.</p>}
      {state.queue.length > 0 && <p>Pending check-ins will sync the next time you sign in to this account and connect.</p>}
      <div className="actions"><button disabled={!canSync} onClick={signOut}><LogOut size={17} aria-hidden="true"/> Sign out</button></div>
    </section>}
  </div>
}
