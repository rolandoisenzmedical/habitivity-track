import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { test } from 'node:test'
import { build, preview } from 'vite'
import { testDatabase } from './postgres-fixture.mjs'

const browserOptions = process.env.HABIT_BROWSER_PATH
  ? { executablePath: process.env.HABIT_BROWSER_PATH }
  : process.platform === 'linux' ? {} : { channel: 'msedge' }

test('create habits, log, edit history, and reopen the installed shell offline', { timeout: 45_000 }, async t => {
  let unavailable = false
  const server = process.env.HABIT_TEST_URL ? null : await preview({
    preview: { host: '127.0.0.1', port: 0 },
    plugins: [{
      name: 'test-navigation-outage',
      configurePreviewServer(server) {
        server.middlewares.use((request, response, next) => {
          if (!unavailable || request.url !== '/') return next()
          response.writeHead(503, { 'Content-Type': 'text/plain' })
          response.end('Service unavailable')
        })
      },
    }],
  })
  if (server) t.after(() => server.httpServer.close())
  const base = process.env.HABIT_TEST_URL ?? 'http://127.0.0.1:' + server.httpServer.address().port
  const browser = await chromium.launch(browserOptions)
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 810 } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base)
    await page.getByRole('button', { name: 'New habit' }).click()
    await page.getByRole('textbox', { name: 'Habit name' }).fill('Stretch')
    await page.getByRole('button', { name: 'Save habit' }).click()
    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('heading', { name: 'About Habitivity' }).waitFor()
    await page.getByText(/App version \d+\.\d+\.\d+/).waitFor()
    await page.getByText(/^Build /).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Sign out' }).count(), 0)
    await page.getByLabel('Display name').fill('Trail Walker')
    await page.getByLabel('Avatar', { exact: true }).selectOption('Mountain')
    await page.getByRole('checkbox', { name: 'Show the daily challenge on Today' }).uncheck()
    await page.getByRole('button', { name: 'Save settings' }).click()
    await page.getByText('Settings saved.').waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Save settings' }).waitFor()
    assert.equal(await page.getByLabel('Display name').inputValue(), 'Trail Walker')
    assert.equal(await page.getByLabel('Avatar', { exact: true }).inputValue(), 'Mountain')
    assert.equal(await page.getByRole('checkbox', { name: 'Show the daily challenge on Today' }).isChecked(), false)
    for (const [width, height] of [[320, 640], [414, 896], [1280, 800]]) {
      await page.setViewportSize({ width, height })
      const settingsLink = page.getByRole('link', { name: 'Settings' })
      const nav = await settingsLink.boundingBox()
      assert.ok(nav && nav.y >= 0 && nav.y + nav.height <= height)
      assert.equal(await settingsLink.getAttribute('aria-current'), 'page')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    }
    await page.setViewportSize({ width: 375, height: 810 })
    await page.getByRole('link', { name: 'Today' }).click()
    await page.getByText('Hi, Trail Walker').waitFor()
    const journal = page.getByRole('progressbar', { name: 'Habits logged today' })
    assert.equal(await journal.getAttribute('value'), '0')
    assert.equal(await page.getByRole('link', { name: /Daily check-in challenge/ }).count(), 0)
    await page.getByRole('link', { name: 'Arcade' }).click()
    await page.getByLabel('Focus habit', { exact: true }).selectOption({ label: 'Stretch' })
    await page.getByLabel('Target days', { exact: true }).selectOption('1')
    await page.getByRole('button', { name: 'Choose this quest' }).click()
    await page.getByText('0 of 1 days logged', { exact: true }).waitFor()
    const quest = page.getByRole('progressbar', { name: 'Weekly quest progress' })
    assert.equal(await quest.getAttribute('aria-valuenow'), '0')
    await page.getByText('Locked reward', { exact: true }).waitFor()
    await page.getByRole('heading', { name: 'Next check-in' }).waitFor()
    await page.getByRole('region', { name: 'Tomorrow' }).getByText('Stretch', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Open check-in' }).click()
    await page.getByRole('button', { name: 'Check off habit', exact: true }).click()
    await page.getByRole('heading', { name: 'Challenge cleared!' }).waitFor()
    await page.getByText('Trail Stamp earned!').waitFor()
    assert.equal(await quest.getAttribute('aria-valuenow'), '1')
    await page.getByText('Day in a row', { exact: false }).waitFor()
    await page.getByRole('button', { name: 'Preview tomorrow' }).click()
    assert.equal(await page.getByRole('button', { name: 'Check off Stretch' }).isEnabled(), false)
    await page.getByRole('button', { name: 'Today', exact: true }).click()
    await page.getByRole('link', { name: 'Today' }).click()
    await page.getByRole('button', { name: 'Undo Stretch' }).waitFor()
    assert.equal(await journal.getAttribute('value'), '1')
    await page.getByText('Done', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'New habit' }).click()
    await page.getByText('Use a template', { exact: true }).click()
    await page.getByLabel('Start from a template').selectOption('Limit scrolling')
    await page.getByRole('button', { name: 'Save habit' }).click()
    await page.getByRole('button', { name: 'Log Limit scrolling' }).click()
    await page.getByText('Use a timer', { exact: true }).click()
    await page.getByRole('button', { name: 'Start timer' }).click()
    await page.getByRole('button', { name: 'Pause timer' }).click()
    await page.getByRole('button', { name: 'Close dialog' }).click()
    await page.reload()
    await page.getByRole('button', { name: 'Log Limit scrolling' }).click()
    await page.getByRole('button', { name: 'Resume timer' }).click()
    await page.getByRole('button', { name: 'Use elapsed time' }).click()
    assert.ok(Number(await page.getByLabel('Recorded value').inputValue()) > 0)
    await page.getByLabel('Recorded value').fill('28')
    await page.getByRole('button', { name: 'Save check-in' }).click()
    await page.getByRole('article').filter({ hasText: 'Limit scrolling' }).getByText('Done', { exact: true }).waitFor()
    await page.getByText('2 min remaining · day ends at midnight').waitFor()
    await page.getByRole('button', { name: 'Log Limit scrolling' }).click()
    await page.getByLabel('Recorded value').fill('31')
    await page.getByRole('button', { name: 'Save check-in' }).click()
    await page.getByText('Over limit', { exact: true }).waitFor()
    await page.getByRole('link', { name: 'Progress' }).click()
    await page.getByRole('heading', { name: 'Overall activity' }).waitFor()
    await page.getByRole('button', { name: '30 days' }).click()
    assert.equal(await page.getByRole('button', { name: '30 days' }).getAttribute('aria-pressed'), 'true')
    await page.getByRole('heading', { name: 'Check-ins by day' }).waitFor()
    await page.getByLabel('Habit', { exact: true }).selectOption({ label: 'Limit scrolling' })
    await page.getByRole('button', { name: /Over limit, recorded 31/ }).click()
    await page.getByRole('button', { name: 'Confirm zero' }).click()
    await page.getByRole('button', { name: /Period open, recorded 0/ }).waitFor()
    await page.getByRole('link', { name: 'Today' }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Daily check-in' }).waitFor()
    await page.getByRole('button', { name: 'New habit', exact: true }).click()
    await page.getByRole('textbox', { name: 'Habit name' }).fill('Cycle to the park')
    await page.getByLabel('Measurement').selectOption('distance')
    await page.getByLabel('Unit', { exact: true }).fill('mi')
    await page.getByLabel('Target (mi)').fill('4')
    await page.getByLabel('Schedule').selectOption('weekends')
    await page.getByLabel('Schedule').selectOption('days')
    assert.equal(await page.getByRole('checkbox', { name: 'Sat' }).isChecked(), true)
    assert.equal(await page.getByRole('checkbox', { name: 'Sun' }).isChecked(), true)
    assert.equal(await page.getByRole('checkbox', { name: 'Mon' }).isChecked(), false)
    await page.getByLabel('Schedule').selectOption({ label: 'Specific date' })
    const tomorrow = await page.evaluate(() => {
      const date = new Date()
      date.setDate(date.getDate() + 1)
      return new Intl.DateTimeFormat('sv-SE').format(date)
    })
    await page.getByLabel('Scheduled date').fill(tomorrow)
    await page.getByRole('button', { name: 'Save habit' }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    assert.equal(await page.getByRole('heading', { name: 'Cycle to the park' }).count(), 0)
    await page.getByRole('link', { name: 'Habits', exact: true }).click()
    const exportReady = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export activity' }).click()
    const exported = JSON.parse(await readFile(await (await exportReady).path(), 'utf8'))
    assert.equal(exported.format, 'habitivity-activity-v1')
    assert.equal(exported.checkIns.length, 2)
    assert.ok(exported.checkIns.some(entry => entry.value === 0))
    await page.getByRole('article').filter({ hasText: 'Cycle to the park' }).getByRole('link').click()
    await page.getByRole('heading', { name: 'Cycle to the park' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Log Cycle to the park' }).isEnabled(), false)
    await page.getByRole('button', { name: 'Today', exact: true }).click()
    await page.getByRole('button', { name: 'New habit', exact: true }).click()
    await page.getByRole('textbox', { name: 'Habit name' }).fill('Basketball practice')
    await page.getByRole('button', { name: 'Save habit' }).click()
    const basketball = page.getByRole('article').filter({ hasText: 'Basketball practice' })
    await basketball.getByText('🏀', { exact: true }).waitFor()
    await page.getByRole('link', { name: 'Habits', exact: true }).click()
    await basketball.getByText('🏀', { exact: true }).waitFor()
    await page.getByRole('link', { name: 'Today', exact: true }).click()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    const manifest = await page.request.get(base + '/manifest.webmanifest')
    const appManifest = await manifest.json()
    assert.equal(appManifest.display, 'standalone')
    assert.equal(appManifest.short_name, 'Habitivity')
    if (server) {
      unavailable = true
      await page.reload()
      await page.getByRole('button', { name: 'Undo Stretch' }).waitFor()
      unavailable = false
    }
    await context.setOffline(true)
    await page.reload()
    await page.getByRole('button', { name: 'Undo Stretch' }).waitFor({ timeout: 4000 }).catch(async error => {
      const observed = await page.evaluate(async () => ({
        url: location.href,
        body: document.body.innerText,
        cache: await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))),
      }))
      throw new Error(JSON.stringify({ observed, errors }), { cause: error })
    })
    await page.getByRole('button', { name: 'Undo Stretch' }).click()
    await page.getByRole('button', { name: 'Check off Stretch' }).waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Check off Stretch' }).waitFor()
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})

test('two browser profiles queue and reconcile check-ins against PostgreSQL', { timeout: 70_000 }, async t => {
  const cloudUrl = 'https://daymark-test.supabase.co'
  const storageKey = 'sb-daymark-test-auth-token'
  const outDir = '.cloud-test-dist'
  await build({
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(cloudUrl),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('browser-test-key'),
    },
    build: { outDir },
    logLevel: 'silent',
  })
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
  t.after(() => server.httpServer.close())
  const base = 'http://127.0.0.1:' + server.httpServer.address().port
  const { db, owner, other, useAccount, rpc } = await testDatabase()
  t.after(() => db.close())
  const browser = await chromium.launch(browserOptions)
  t.after(() => browser.close())

  const sessions = new Map()
  for (const id of [owner, other]) {
    const token = 'test-' + id
    sessions.set(token, {
      access_token: token,
      refresh_token: token,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      token_type: 'bearer',
      user: { id, aud: 'authenticated', app_metadata: { provider: 'google' }, user_metadata: {} },
    })
  }
  const requests = {
    snapshot: body => [body.zone],
    save_habit: body => [body.draft],
    write_log: body => [body.change],
    resolve: body => [body.conflict_id, body.keep_proposed, body.expected],
  }
  let transaction = Promise.resolve()
  const startProfile = async width => {
    const context = await browser.newContext({ viewport: { width, height: width === 414 ? 896 : 850 }, hasTouch: width === 414, timezoneId: 'UTC' })
    let disconnected = false
    let dropWriteResponse = false
    let rejectWrite = false
    await context.addInitScript(({ origin, key, session }) => {
      if (location.origin !== origin || localStorage.getItem('test-started')) return
      localStorage.setItem(key, JSON.stringify(session))
      localStorage.setItem('test-started', 'true')
    }, { origin: base, key: storageKey, session: sessions.get('test-' + owner) })
    await context.route(cloudUrl + '/**', async route => {
      if (disconnected) return route.abort('internetdisconnected')
      const request = route.request()
      const session = sessions.get((await request.headerValue('authorization'))?.replace(/^Bearer /i, ''))
      const headers = {
        'access-control-allow-origin': base,
        'access-control-allow-headers': '*',
        'access-control-allow-methods': 'POST, OPTIONS',
      }
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      const endpoint = new URL(request.url()).pathname
      if (endpoint === '/auth/v1/logout') return route.fulfill({ status: 204, headers })
      const name = endpoint.split('daymark_')[1]
      if (!session || !Object.hasOwn(requests, name)) return route.fulfill({ status: 401, headers })
      if (rejectWrite && name === 'write_log') {
        rejectWrite = false
        return route.fulfill({ status: 400, headers, json: { code: 'P0001', message: 'Invalid check-in.' } })
      }
      try {
        const query = transaction.then(async () => {
          await useAccount(session.user.id)
          return rpc(name, ...requests[name](request.postDataJSON()))
        })
        transaction = query.then(() => {}, () => {})
        const result = await query
        if (dropWriteResponse && name === 'write_log') {
          dropWriteResponse = false
          return route.abort('connectionreset')
        }
        await route.fulfill({ status: 200, headers, json: result })
      } catch (error) {
        await route.fulfill({ status: 403, headers, json: { message: error.message } })
      }
    })
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    await page.goto(base)
    return {
      page,
      dropNextWriteResponse() { dropWriteResponse = true },
      rejectNextWrite() { rejectWrite = true },
      async setOffline(value) { disconnected = value; await context.setOffline(value) },
    }
  }
  const phone = await startProfile(414)
  await phone.page.getByRole('button', { name: 'New habit', exact: true }).click()
  await phone.page.getByText('Use a template', { exact: true }).click()
  await phone.page.getByLabel('Start from a template').selectOption('Read')
  await phone.page.getByRole('button', { name: 'Save habit' }).click()
  await phone.page.getByRole('button', { name: 'Log Read' }).waitFor()
  // Give the test habit a previous scheduled day without depending on the wall clock.
  await db.exec(`reset role;
    update daymark.goal
    set effective = effective - 1,
        settings = jsonb_set(settings, '{effective}', to_jsonb(effective - 1))
  `)
  await phone.page.reload()
  await phone.page.getByRole('button', { name: 'Log Read' }).waitFor()
  assert.equal(await phone.page.getByRole('article').filter({ hasText: 'Read' }).locator('.lucide-book-open').count(), 1)
  await phone.page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  const desktop = await startProfile(1280)
  await desktop.page.getByRole('button', { name: 'Log Read' }).waitFor()

  async function record(page, amount) {
    await page.getByRole('button', { name: 'Log Read' }).click()
    const setTotal = page.getByRole('button', { name: 'Set total' })
    if (await setTotal.isVisible()) await setTotal.click()
    await page.getByLabel('Recorded value').fill(String(amount))
    await page.getByRole('button', { name: 'Save check-in' }).click()
    await page.getByText(amount + ' / 20', { exact: true }).waitFor()
  }
  await phone.setOffline(true)
  await record(phone.page, 15)
  await phone.page.reload()
  await phone.page.getByText('15 / 20', { exact: true }).waitFor()
  const partial = phone.page.getByRole('article').filter({ hasText: 'Read' })
  await partial.getByText('In progress', { exact: true }).waitFor()
  assert.equal(await partial.locator('button.complete').count(), 0)
  assert.equal(await partial.locator('button svg.lucide-pencil').count(), 1)
  await phone.page.getByText(/20 pages.*Pending sync/).waitFor()
  await record(desktop.page, 21)
  assert.equal(await desktop.page.getByRole('article').filter({ hasText: 'Read' }).locator('button.complete svg.lucide-check').count(), 1)
  await phone.setOffline(false)
  await phone.page.getByText(/Other device: 21. This edit: 15/).waitFor()
  await phone.page.getByRole('button', { name: 'Keep this edit' }).click()
  await phone.page.getByText('15 / 20', { exact: true }).waitFor()
  await desktop.page.reload()
  await desktop.page.getByText('15 / 20', { exact: true }).waitFor()
  phone.dropNextWriteResponse()
  await record(phone.page, 16)
  await phone.page.getByRole('button', { name: 'Retry sync' }).waitFor()
  await record(phone.page, 17)
  await phone.page.getByText(/20 pages.*Pending sync/).waitFor({ state: 'hidden' })
  await desktop.page.reload()
  await desktop.page.getByText('17 / 20', { exact: true }).waitFor()
  assert.equal(await phone.page.getByRole('region', { name: 'Sync conflicts' }).count(), 0)
  await phone.page.getByRole('button', { name: 'Log Read' }).click()
  await phone.page.getByLabel('Amount to add').fill('2')
  await phone.page.getByText('After saving: 19 / 20 pages', { exact: true }).waitFor()
  await phone.page.getByRole('button', { name: 'Save check-in' }).click()
  await phone.page.getByText('19 / 20', { exact: true }).waitFor()
  await phone.page.getByRole('link', { name: 'Arcade' }).click()
  await phone.page.getByText('19 / 20 pages', { exact: true }).waitFor()
  assert.equal(await phone.page.getByRole('progressbar', { name: 'Weekly quest progress' }).getAttribute('aria-valuenow'), '0')
  await phone.page.getByRole('link', { name: 'Today' }).click()
  await phone.page.getByText('19 / 20', { exact: true }).waitFor()
  await phone.setOffline(true)
  await record(phone.page, 20)
  const yesterday = new Date(Date.now() - 86_400_000)
  const yesterdayLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(yesterday)
  const yesterdayButton = phone.page.getByRole('button', { name: yesterdayLabel, exact: true })
  if (!(await yesterdayButton.isVisible())) await phone.page.getByRole('button', { name: 'Previous week' }).click()
  await yesterdayButton.click()
  await record(phone.page, 8)
  phone.rejectNextWrite()
  await phone.setOffline(false)
  const rejected = phone.page.getByRole('region', { name: 'Check-ins that could not sync' })
  await rejected.getByText(/Could not sync the value 20/).waitFor()
  await phone.page.getByText(/20 pages.*Pending sync/).waitFor({ state: 'hidden' })
  const snapshot = await rpc('snapshot', 'UTC')
  assert.ok(snapshot.logs.some(log => log.day === yesterday.toISOString().slice(0, 10) && log.value === 8))
  await phone.page.reload()
  await rejected.getByText(/Could not sync the value 20/).waitFor()
  await rejected.getByRole('button', { name: 'Edit check-in' }).click()
  assert.equal(await phone.page.getByLabel('Recorded value').inputValue(), '20')
  await phone.page.getByRole('button', { name: 'Save check-in' }).click()
  await rejected.waitFor({ state: 'hidden' })
  assert.equal(await desktop.page.getByRole('button', { name: 'Sign out' }).count(), 0)
  await desktop.page.getByRole('link', { name: 'Settings' }).click()
  await desktop.page.getByLabel('Display name').fill('Private profile')
  await desktop.page.getByRole('button', { name: 'Save settings' }).click()
  await desktop.page.getByText('Settings saved.').waitFor()
  await desktop.page.getByRole('button', { name: 'Remove data from this device' }).click()
  await desktop.page.getByText(/Unsynced changes will be lost/).waitFor()
  await desktop.page.getByRole('button', { name: 'Remove data and sign out' }).click()
  await desktop.page.getByRole('button', { name: 'Continue with Google' }).waitFor()
  await desktop.page.waitForFunction(async owner => {
    if (localStorage.getItem('habitivity.settings:' + owner)) return false
    const open = indexedDB.open('daymark', 1)
    const db = await new Promise(resolve => { open.onsuccess = () => resolve(open.result) })
    const request = db.transaction('accounts').objectStore('accounts').get(owner)
    const cached = await new Promise(resolve => { request.onsuccess = () => resolve(request.result) })
    db.close()
    return cached === undefined
  }, owner)
  await desktop.page.evaluate(({ key, session }) => localStorage.setItem(key, JSON.stringify(session)), {
    key: storageKey, session: sessions.get('test-' + other),
  })
  await desktop.page.reload()
  await desktop.page.getByRole('alert').getByText('This workspace is restricted to its owner.').waitFor()
  assert.equal(await desktop.page.getByLabel('Display name').inputValue(), '')
  assert.equal(await desktop.page.getByRole('heading', { name: 'Read', exact: true }).count(), 0)
})
