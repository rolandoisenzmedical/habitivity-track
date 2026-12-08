import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shift } from '../src/domain.ts'
import { testDatabase } from './postgres-fixture.mjs'

test('Google owner isolation, goal versioning, idempotency and conflict resolution in PostgreSQL', async () => {
  const { db, owner, other, rpc, useAccount } = await testDatabase()
  try {
    await db.exec('set role supabase_auth_admin')
    assert.deepEqual(await rpc('allow_owner', { user: { email: 'owner@example.test', app_metadata: { provider: 'google' } } }), {})
    assert.equal((await rpc('allow_owner', { user: { email: 'other@example.test', app_metadata: { provider: 'google' } } })).error.http_code, 403)
    await useAccount(other)
    await assert.rejects(rpc('snapshot', 'UTC'), /restricted to its owner/)
    await assert.rejects(db.exec('select * from daymark.habit'), /permission denied/)
    await useAccount(owner)
    assert.equal((await rpc('snapshot', 'UTC')).zone, 'UTC')
    assert.equal((await rpc('snapshot', 'Asia/Singapore')).zone, 'UTC')
    const today = new Date().toISOString().slice(0, 10)
    const day = shift(today, -1)
    const goal = { effective: shift(day, -7), mode: 'build', measure: 'custom', unit: 'pages', target: 20, cadence: 'daily', days: [] }
    const habit = { id: crypto.randomUUID(), name: 'Read', color: 'sage', archived: null, goals: [goal] }
    await rpc('save_habit', habit)
    await assert.rejects(rpc('save_habit', { ...habit, goals: [{ ...goal, target: 99 }] }), /Past goals/)
    await rpc('save_habit', { ...habit, goals: [goal, { ...goal, target: 30, effective: shift(today, 1) }] })
    const change = { id: crypto.randomUUID(), habit: habit.id, day, value: 20, base: 0 }
    const first = await rpc('write_log', change)
    assert.equal(first.log.revision, 1)
    assert.deepEqual(await rpc('write_log', change), first)
    const second = await rpc('write_log', { ...change, id: crypto.randomUUID(), day: today, value: 25 })
    assert.equal(second.log.revision, 1)
    const otherEdit = await rpc('write_log', { ...change, id: crypto.randomUUID(), value: 15 })
    assert.equal(otherEdit.conflict.previous.value, 20)
    assert.equal(otherEdit.conflict.proposed, 15)
    await assert.rejects(rpc('resolve', otherEdit.conflict.id, true, 0), /changed again/)
    await rpc('resolve', otherEdit.conflict.id, true, 1)
    const final = await rpc('snapshot', 'UTC')
    assert.equal(final.logs.find((log: { day: string }) => log.day === day).value, 15)
    assert.equal(final.conflicts.length, 0)
    assert.deepEqual(final.habits[0].goals.map((goal: { target: number }) => goal.target), [20, 30])
    const oneTime = { ...habit, id: crypto.randomUUID(), goals: [{ ...goal, cadence: 'once', date: day }] }
    await rpc('save_habit', oneTime)
    const onlyDate = { ...change, id: crypto.randomUUID(), habit: oneTime.id }
    assert.equal((await rpc('write_log', onlyDate)).log.day, day)
    const otherDate = { ...onlyDate, id: crypto.randomUUID(), day: today }
    assert.equal((await rpc('write_log', otherDate)).conflict.day, today)
    assert.equal((await rpc('snapshot', 'UTC')).logs.filter((log: { habit: string }) => log.habit === oneTime.id).length, 1)
    await assert.rejects(rpc('save_habit', { ...oneTime, id: crypto.randomUUID(), goals: [{ ...goal, cadence: 'once' }] }), /scheduled date/)
    await useAccount(other)
    await assert.rejects(rpc('write_log', change), /restricted to its owner/)
  } finally {
    await db.close()
  }
})
