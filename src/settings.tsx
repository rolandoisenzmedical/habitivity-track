import { useState, type FormEvent } from 'react'
import { Cloud, Compass, Download, Gamepad2, Info, LogOut, Mountain, RefreshCw, Sprout, Sun, UserRound, type LucideIcon } from 'lucide-react'
import { version } from '../package.json'
import { exportActivity, type Store } from './data'
import './settings.css'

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
  return <span className="profile-avatar" data-avatar={avatar} aria-hidden="true"><Icon size={23}/></span>
}

function SettingsHeading({ id, icon: Icon, title }: { id?: string; icon: LucideIcon; title: string }) {
  return <div className="settings-heading">
    <span className="settings-icon"><Icon size={19} aria-hidden="true"/></span>
    <h2 id={id}>{title}</h2>
  </div>
}

type SettingsProps = {
  preferences: Preferences
  save: (preferences: Preferences) => void
  state: Store
  syncStatus: string
  canSync: boolean
  syncNow?: () => void
  signOut?: (removeLocal?: boolean) => void
}

export function Settings({ preferences, save, state, syncStatus, canSync, syncNow, signOut }: SettingsProps) {
  const [draft, setDraft] = useState(preferences)
  const [feedback, setFeedback] = useState('')
  const [saveError, setSaveError] = useState(false)
  const [confirmRemoval, setConfirmRemoval] = useState(false)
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
    <form className="settings-card settings-personalization" aria-label="Personalization" onSubmit={submit}>
      <SettingsHeading title="Profile" icon={UserRound}/>
      <div className="settings-preview">
        <ProfileAvatar avatar={draft.avatar}/>
        <div><small>Today greeting preview</small><strong>Hi, {draft.name.trim() || 'your name'}</strong></div>
      </div>
      <div className="settings-fields">
        <div>
          <label htmlFor="display-name">Display name</label>
          <input id="display-name" value={draft.name} maxLength={40} placeholder="Optional" onChange={event => update({ ...draft, name: event.target.value })}/>
        </div>
        <div>
          <label htmlFor="profile-avatar">Avatar</label>
          <select id="profile-avatar" value={draft.avatar} onChange={event => update({ ...draft, avatar: event.target.value as Avatar })}>
            {Object.keys(avatars).map(avatar => <option key={avatar}>{avatar}</option>)}
          </select>
        </div>
      </div>
      <p className="settings-hint">Your profile and preferences are saved in this browser.</p>
      <label className="settings-toggle">
        <Gamepad2 size={19} aria-hidden="true"/>
        <span>Show the daily challenge on Today</span>
        <input type="checkbox" checked={draft.showChallenge} onChange={event => update({ ...draft, showChallenge: event.target.checked })}/>
      </label>
      <div className="actions settings-save">
        <button className="primary" disabled={!changed}>Save settings</button>
        <span role={saveError ? 'alert' : 'status'}>{feedback}</span>
      </div>
    </form>
    <div className="settings-details">
      <section className="settings-card" aria-labelledby="workspace-settings">
        <SettingsHeading id="workspace-settings" title="Workspace" icon={Cloud}/>
        <dl>
          <div><dt>Sync status</dt><dd><span className="settings-status">{syncStatus}</span></dd></div>
          <div><dt>Tracking time zone</dt><dd>{state.zone}</dd></div>
        </dl>
        {state.queue.length > 0 && <p>{state.queue.length} {state.queue.length === 1 ? 'check-in waiting' : 'check-ins waiting'} to sync.</p>}
        <div className="actions">
          {syncNow && <button disabled={!canSync} onClick={syncNow}><RefreshCw size={16} aria-hidden="true"/> Sync now</button>}
          <button disabled={!state.habits.length} onClick={() => exportActivity(state)}><Download size={17} aria-hidden="true"/> Export activity</button>
        </div>
      </section>
      {signOut && <section className="settings-card" aria-labelledby="account-settings">
        <SettingsHeading id="account-settings" title="Account" icon={UserRound}/>
        {!canSync && <p>Sign out is available when you’re online and the current sync has finished.</p>}
        {state.queue.length > 0 && <p>Pending check-ins will sync the next time you sign in to this account and connect.</p>}
        <div className="actions">
          <button disabled={!canSync} onClick={() => signOut()}><LogOut size={17} aria-hidden="true"/> Sign out</button>
          <button disabled={!canSync} aria-expanded={confirmRemoval} onClick={() => setConfirmRemoval(!confirmRemoval)}>Remove data from this device</button>
        </div>
        {confirmRemoval && <div role="group" aria-label="Confirm removal of local data">
          <p>This signs you out and removes cached habits, profile settings, timers, and quests from this browser. Synced check-ins stay in your account. Unsynced changes will be lost.</p>
          <div className="actions">
            <button disabled={!canSync} onClick={() => signOut(true)}>Remove data and sign out</button>
            <button onClick={() => setConfirmRemoval(false)}>Cancel</button>
          </div>
        </div>}
      </section>}
      <section className="settings-card settings-about" aria-labelledby="about-settings">
        <SettingsHeading id="about-settings" title="About Habitivity" icon={Info}/>
        <p>App version {version}</p>
        <p>Build {import.meta.env.VITE_APP_BUILD}</p>
      </section>
    </div>
  </div>
}
