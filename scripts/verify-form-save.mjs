#!/usr/bin/env node
/**
 * Regression guard for the default-role form save contract.
 *
 * `actions().save` used to drop the promise (`void this.save()`), and save()
 * resolved whether the Host accepted the write or not. Callers awaited
 * "undefined" and closed the list even when the write was refused. This script
 * drives the real SettingsFormModel with a fake scope:
 *
 *   1. actions().save returns the pending promise; saving is observable while
 *      it is in flight;
 *   2. a landed save resolves `{ ok: true }` and clears the staged draft;
 *   3. a refused mutate resolves `{ ok: false }` and keeps the draft + failed
 *      state so the page can keep the list open and show an error;
 *   4. a thrown mutate resolves `{ ok: false, error }` and discard() clears it;
 *   5. a second save while one is in flight does not issue a second write;
 *   6. shell() carries only the fields the page consumes (no dead state).
 *
 * Usage: node scripts/verify-form-save.mjs
 */
import assert from 'node:assert/strict'
import { SettingsFormModel, settingsTextField } from '../src/client/form-model.js'

const makeScope = ({ writable = true, mutate } = {}) => {
  let value = { defaultRole: 'amiya' }
  const listeners = new Set()
  const calls = []
  const snapshot = () => ({
    status: 'ready',
    writable,
    value: { ...value },
    base: {},
    user: {},
    revision: 1
  })
  const publish = () => {
    for (const listener of [...listeners]) listener()
  }
  const scope = {
    getSnapshot: snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async mutate(ops, revision) {
      calls.push({ ops, revision })
      if (mutate !== undefined) return mutate(ops, revision, { publish, setValue: (next) => (value = next) })
      for (const op of ops) {
        if (op.op === 'set') value[op.path[0]] = op.value
        else delete value[op.path[0]]
      }
      publish()
      return true
    }
  }
  return { scope, calls }
}

// 1 + 2: the action hands back the pending save, and a landed write clears it.
{
  let release
  const { scope, calls } = makeScope({
    mutate: (_ops, _revision, { publish, setValue }) =>
      new Promise((resolve) => {
        release = (landed) => {
          if (landed) {
            setValue({ defaultRole: 'whale-girl' })
            publish()
          }
          resolve(landed)
        }
      })
  })
  const model = new SettingsFormModel(scope, [settingsTextField('defaultRole')])
  model.actions().edit('defaultRole', 'whale-girl')
  const pending = model.actions().save()
  assert.equal(typeof pending?.then, 'function', 'actions().save must return the save promise')
  assert.equal(model.saving, true, 'saving must be true while the mutate is in flight')
  assert.equal(model.shell().saving, true, 'the UI snapshot must expose saving')
  assert.equal(model.shell().failed, false)
  assert.equal(calls.length, 1)

  // 5: a second click during the in-flight write is refused, not queued twice.
  const again = await model.actions().save()
  assert.deepEqual(again, { ok: false, error: null })
  assert.equal(calls.length, 1, 'a concurrent save must not issue a second mutate')

  release(true)
  const outcome = await pending
  assert.deepEqual(outcome, { ok: true, error: null }, 'a landed save reports ok')
  assert.equal(model.saving, false)
  assert.equal(model.failed, false)
  assert.equal(model.field('defaultRole').text, 'whale-girl')
  assert.equal(model.plan().length, 0, 'the staged draft is cleared after landing')
  assert.equal(model.shell().failed, false)
  // shell() used to carry available/dirty/invalid, which no caller read.
  assert.deepEqual(Object.keys(model.shell()).sort(), ['failed', 'saving', 'writable'])
  model.dispose()
}

// 3: a refused write (mutate resolves false) must not look like success.
{
  const { scope } = makeScope({ mutate: async () => false })
  const model = new SettingsFormModel(scope, [settingsTextField('defaultRole')])
  model.actions().edit('defaultRole', 'whale-girl')
  const outcome = await model.actions().save()
  assert.deepEqual(outcome, { ok: false, error: null })
  assert.equal(model.saving, false)
  assert.equal(model.failed, true)
  assert.equal(model.shell().failed, true)
  assert.equal(model.field('defaultRole').text, 'whale-girl', 'a failed save keeps the draft for retry')
  assert.equal(model.plan().length, 1, 'the plan is still pending after refusal')
  model.actions().discard()
  assert.equal(model.failed, false)
  assert.equal(model.field('defaultRole').text, 'amiya')
  model.dispose()
}

// 4: a thrown mutate carries its message back and discard clears it.
{
  const { scope } = makeScope({
    mutate: async () => {
      throw new Error('revision conflict')
    }
  })
  const model = new SettingsFormModel(scope, [settingsTextField('defaultRole')])
  model.actions().edit('defaultRole', 'whale-girl')
  const outcome = await model.actions().save()
  assert.deepEqual(outcome, { ok: false, error: 'revision conflict' })
  assert.equal(model.failed, true)
  assert.equal(model.error, 'revision conflict')
  assert.equal(model.field('defaultRole').text, 'whale-girl')
  model.actions().discard()
  assert.equal(model.error, null)
  assert.equal(model.failed, false)
  model.dispose()
}

// 6: read-only / invalid plans fail cleanly without calling mutate.
{
  const { scope, calls } = makeScope({ writable: false })
  const model = new SettingsFormModel(scope, [settingsTextField('defaultRole')])
  model.actions().edit('defaultRole', 'whale-girl')
  const outcome = await model.save()
  assert.deepEqual(outcome, { ok: false, error: null })
  assert.equal(calls.length, 0, 'a read-only scope must not be asked to mutate')
  assert.equal(model.failed, true)
  // Nothing staged: a no-op save is a success, not a failure.
  model.actions().discard()
  const empty = await model.save()
  assert.deepEqual(empty, { ok: true, error: null })
  model.dispose()
}

console.log('verify-form-save: promise, refusal, error and no-op saves — all checks hold')
