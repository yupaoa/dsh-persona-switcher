#!/usr/bin/env node
/**
 * Behavioural guard for the entry-placement preference.
 *
 * The preference lives in the Host row's volatile Config field `entryLocation`
 * (`both` | `settings` | `plugins`, default `both`) and is written from the
 * client through the shared configForms scope. The client mounts the Settings
 * navigation entry only for `both` / `settings` and keeps the bundle-page
 * configuration entry (`plugins.bundle.config`) mounted for the life of the
 * bundle: that entry always draws the placement card at the top of the bundle's
 * Settings tab and hides only its panel body for `settings`. This script checks:
 *
 *   1. The Host Config schema accepts exactly the three values, defaults to
 *      `both`, rejects anything else, and marks the field volatile.
 *   2. With an old config that does not carry the field, the client falls back
 *      to `both` and registers all three slot entries.
 *   3. Changing the value through the controller mounts/unmounts the right
 *      registrations immediately, with no duplicate entries, and removes the
 *      nav icon together with its section.
 *   4. A refused write keeps the accepted value and surfaces an error; an
 *      invalid value passed to the setter writes nothing; an invalid stored
 *      value falls back to `both`.
 *   5. The same component renders on both surfaces: the Settings surface keeps
 *      its page header, both keep the Star footer and the placement card at the
 *      top, and the plugin surface drops only the duplicate page header.
 *   6. For `settings`, the plugin surface still renders the placement card and
 *      hides the panel body, so the choice can be changed back there.
 *
 * Usage: node scripts/verify-entry-location.mjs
 */
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/* ── 1. Host Config schema ─────────────────────────────────────────────── */
const libDir = join(root, 'lib')
const loadHost = async () => {
  const source = await readFile(join(libDir, 'index.js'), 'utf8')
  const needle = "from '@deepseek-ai/dsh-tools'"
  if (!source.includes(needle)) throw new Error('lib/index.js no longer imports the optional dsh-tools peer')
  const stub = `data:text/javascript;base64,${Buffer.from('export const defineTool = (spec) => spec\n').toString('base64')}`
  const copy = join(libDir, 'tmp-verify-entry-location.mjs')
  await writeFile(copy, source.replace(needle, `from '${stub}'`))
  try {
    return await import(pathToFileURL(copy).href)
  } finally {
    rmSync(copy, { force: true })
  }
}
const { Config } = await loadHost()
/** A volatile field materializes as a `{ get() }` accessor after validation. */
const live = (value) => (value !== null && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value)
assert.equal(live(Config({}).entryLocation), 'both', 'entryLocation must default to both')
for (const value of ['both', 'settings', 'plugins']) {
  assert.equal(live(Config({ entryLocation: value }).entryLocation), value, `entryLocation must accept ${value}`)
}
for (const bad of ['sidebar', 'none', '', true, 1]) {
  assert.throws(() => Config({ entryLocation: bad }), `entryLocation must reject ${JSON.stringify(bad)}`)
}
assert.equal(
  Config.dict?.entryLocation?.meta?.volatile,
  true,
  'entryLocation must be volatile so the client can change it without reloading the Host plugin'
)
console.log('host Config: entryLocation enum, default, rejection, volatile — ok')

/* ── 2. Client bundle on a fresh fake host ─────────────────────────────── */
const react = await import('react')
const jsxRuntime = await import('react/jsx-runtime')
const reactDom = await import('react-dom')
const pkgName = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).name
const code = await readFile(join(root, 'lib', 'client.js'), 'utf8')

const registrations = new Map()
globalThis.window = {
  __ModuleLoader__: { load({ id, factory }) { registrations.set(id, factory) } },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {}
}
globalThis.document = { getElementById: () => null, addEventListener() {}, removeEventListener() {} }
globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  json: async () => ({
    ok: true,
    roles: [],
    warnings: ['duplicate role id "probe" was skipped'],
    roleId: null,
    liveRoleId: null
  })
})

const moduleCache = new Map()
const hostRequire = (id) => {
  if (id === 'react') return react
  if (id === 'react/jsx-runtime') return jsxRuntime
  if (id === 'react-dom') return reactDom
  if (registrations.has(id)) {
    const factory = registrations.get(id)
    const mod = { exports: {} }
    moduleCache.set(id, mod)
    factory((dep) => hostRequire(dep))(mod.exports, mod.exports, mod)
    return mod.exports
  }
  throw new Error(`unexpected require: ${id}`)
}
new Function('window', 'require', code)(globalThis.window, hostRequire)
const bundleExports = registrations.get(pkgName)((dep) => hostRequire(dep))

/* ── Fake services ─────────────────────────────────────────────────────── */
let dict = null
const locale = {
  register(ns, dicts) {
    if (ns !== 'persona-switcher') throw new Error(`unexpected locale ns ${ns}`)
    dict = dicts
    return () => {}
  },
  bind(ns) {
    if (ns !== 'persona-switcher') throw new Error(`unexpected locale bind ${ns}`)
    return (key) => {
      const text = dict?.zh?.[key]
      if (text === undefined) throw new Error(`missing locale key ${key}`)
      return text
    }
  }
}

/** The stored config deliberately omits `entryLocation`: an existing user profile. */
const scopeValue = { defaultRole: '', exposeTool: true }
let refuseEntryLocation = false
const subscribers = new Set()
const writes = []
const scope = {
  getSnapshot() {
    return {
      status: 'ready',
      value: { ...scopeValue },
      base: {},
      user: {},
      revision: 0,
      writable: true,
      mode: 'host'
    }
  },
  subscribe(listener) {
    subscribers.add(listener)
    return () => subscribers.delete(listener)
  },
  async set(field, value) {
    if (field === 'entryLocation' && refuseEntryLocation) {
      refuseEntryLocation = false
      return false
    }
    writes.push({ field, value })
    scopeValue[field] = value
    for (const listener of subscribers) listener()
    return true
  },
  async unset(field) {
    writes.push({ field, unset: true })
    delete scopeValue[field]
    for (const listener of subscribers) listener()
    return true
  },
  async mutate(ops) {
    for (const op of ops) {
      if (op.op === 'set') scopeValue[op.path[0]] = op.value
      else delete scopeValue[op.path[0]]
      writes.push(op)
    }
    for (const listener of subscribers) listener()
    return true
  }
}

const entries = []
const effects = new Map()
const slots = {
  inject(slotName, registerFn) {
    const dispose = registerFn()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  register(options, component) {
    const entry = { ...options, component }
    entries.push(entry)
    return () => {
      const at = entries.indexOf(entry)
      if (at >= 0) entries.splice(at, 1)
    }
  }
}
const ctx = {
  effect(fn, label) {
    const stop = fn()
    effects.set(label, typeof stop === 'function' ? stop : () => {})
    return () => {}
  },
  locale,
  configForms: { get: (ns) => { if (ns !== 'persona-switcher') throw new Error(`unexpected configForms.get ${ns}`); return scope } },
  slots,
  inject(names, run) {
    const services = {
      commandUi: { register() { throw new Error('must decorate, not register') }, decorate() { return () => {} } },
      sessions: { binding() { return { session: { command: async () => ({ ok: true, value: { matched: true } }) } } } },
      slots
    }
    const missing = names.filter((name) => services[name] === undefined)
    if (missing.length > 0) throw new Error(`unavailable services: ${missing.join(', ')}`)
    run({ get: (name) => services[name], effect: (fn) => ctx.effect(fn) })
  }
}

bundleExports.apply(ctx)
await new Promise((resolve) => setTimeout(resolve, 30))

const section = () => entries.find((entry) => entry.name === 'settings.section' && entry.id === 'persona-switcher')
const pluginEntry = () =>
  entries.find((entry) => entry.name === 'plugins.bundle.config' && entry.key === 'dsh-persona-switcher')
const counts = () => ({
  section: entries.filter((entry) => entry.name === 'settings.section' && entry.id === 'persona-switcher').length,
  icon: entries.filter((entry) => entry.name === 'settings.section.icon' && entry.id === 'persona-switcher').length,
  plugin: entries.filter((entry) => entry.name === 'plugins.bundle.config' && entry.key === 'dsh-persona-switcher').length
})

/* ── 3. Default fallback and surface wiring ────────────────────────────── */
assert.deepEqual(counts(), { section: 1, icon: 1, plugin: 1 }, 'a missing stored value must behave as both')
assert.ok(section()?.component, 'settings surface must carry the shared panel component')
assert.equal(section().component, pluginEntry()?.component, 'both surfaces must render the same component')
const settingsInjected = section().inject()
const pluginInjected = pluginEntry().inject()
assert.equal(settingsInjected.surface, 'settings')
assert.equal(pluginInjected.surface, 'plugin')
assert.equal(pluginInjected.controller, settingsInjected.controller, 'one controller must be shared by both surfaces')
assert.equal(typeof pluginInjected.t, 'function')
assert.equal(typeof pluginInjected.edit, 'function')
assert.equal(typeof pluginInjected.save, 'function')
assert.equal(typeof pluginInjected.discard, 'function')
const store = settingsInjected.hooks?.snapshot
assert.equal(typeof store?.getSnapshot, 'function', 'both surfaces must read the same snapshot store')
assert.equal(store, pluginInjected.hooks.snapshot)
let state = store.getSnapshot()
assert.equal(state.entryLocation, 'both', 'the snapshot must project the fallback value')
assert.equal(state.entryLocationError, null)

/* ── 4. Live switching through the controller ──────────────────────────── */
const controller = settingsInjected.controller

await controller.setEntryLocation('plugins')
assert.deepEqual(counts(), { section: 0, icon: 0, plugin: 1 }, 'plugins-only must drop the Settings entry and keep the plugin entry')
assert.equal(store.getSnapshot().entryLocation, 'plugins')
assert.equal(writes.at(-1)?.field, 'entryLocation')
assert.equal(writes.at(-1)?.value, 'plugins')

await controller.setEntryLocation('settings')
assert.deepEqual(counts(), { section: 1, icon: 1, plugin: 1 }, 'settings-only keeps the plugin page placement control mounted')
assert.equal(store.getSnapshot().entryLocation, 'settings')

await controller.setEntryLocation('both')
assert.deepEqual(counts(), { section: 1, icon: 1, plugin: 1 }, 'both must restore every entry exactly once')

// An out-of-band change of the same field (another browser) re-syncs the registrations.
scopeValue.entryLocation = 'plugins'
for (const listener of subscribers) listener()
assert.deepEqual(counts(), { section: 0, icon: 0, plugin: 1 }, 'a scope notification must re-sync the registrations')

// A refused write keeps the accepted value, records nothing as applied, and surfaces an error.
refuseEntryLocation = true
await controller.setEntryLocation('both')
state = store.getSnapshot()
assert.equal(state.entryLocation, 'plugins', 'a refused write must not appear applied')
assert.ok(state.entryLocationError, 'a refused write must surface an error')
assert.deepEqual(counts(), { section: 0, icon: 0, plugin: 1 })

// An invalid value never reaches the Host.
const writesBefore = writes.length
await controller.setEntryLocation('sidebar')
assert.equal(writes.length, writesBefore, 'an invalid location must not be written')
assert.equal(store.getSnapshot().entryLocation, 'plugins')

// A malformed stored value falls back to both.
scopeValue.entryLocation = 'bogus'
for (const listener of subscribers) listener()
assert.equal(store.getSnapshot().entryLocation, 'both')
assert.deepEqual(counts(), { section: 1, icon: 1, plugin: 1 })

/* ── 5. Rendering both surfaces ────────────────────────────────────────── */
const renderPanel = (entry) => {
  const injected = entry.inject()
  return renderToStaticMarkup(
    React.createElement(entry.component, {
      ...injected,
      useSnapshot: (selector) => selector(injected.hooks.snapshot.getSnapshot())
    })
  )
}

/** The inline stylesheet mentions `.ps-head`, so structural checks ignore it. */
const withoutStyle = (markup) => markup.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '')

const settingsMarkup = renderPanel(section())
const settingsBody = withoutStyle(settingsMarkup)
assert.match(settingsBody, /入口展示位置/, 'the placement card must be in the Settings panel')
assert.match(settingsBody, /两边显示/)
assert.match(settingsBody, /仅设置页/)
assert.match(settingsBody, /仅插件页/)
assert.match(settingsBody, /class="ps-head"/, 'the Settings surface keeps its own header')
assert.match(settingsBody, /顺手留颗 Star/, 'the Settings surface keeps the Star footer')
assert.match(settingsBody, /aria-pressed="true"[^>]*>两边显示</, 'both must be the pressed option')
assert.match(settingsBody, /class="ps-warnings"/, 'scan warnings must be rendered in the library')
assert.match(settingsBody, /duplicate role id &quot;probe&quot; was skipped/, 'the Host warning text must reach the page')
assert.match(settingsMarkup, /id="persona-switcher-settings-style"/, 'the Settings stylesheet keeps its id')
assert.ok(
  settingsBody.indexOf('入口展示位置') < settingsBody.indexOf('class="ps-tabs"'),
  'the Settings placement card must sit above the tabs'
)

const pluginMarkup = renderPanel(pluginEntry())
const pluginBody = withoutStyle(pluginMarkup)
assert.match(pluginBody, /入口展示位置/, 'the placement card must be in the plugin panel')
assert.match(pluginBody, /class="dsh-panel ps-page"/, 'the plugin surface uses the same page root')
assert.doesNotMatch(pluginBody, /class="ps-head"/, 'the plugin surface drops the duplicate page header')
assert.match(pluginBody, /顺手留颗 Star/, 'the plugin surface keeps the Star footer like the Settings surface')
assert.match(pluginMarkup, /id="persona-switcher-settings-style-plugin"/, 'the plugin surface uses its own stylesheet id')
assert.ok(
  pluginBody.indexOf('入口展示位置') < pluginBody.indexOf('class="ps-tabs"'),
  'the plugin placement card must sit above the tabs'
)

// Settings-only: the plugin surface must still offer the placement control at the top,
// otherwise picking "Settings only" from the plugin page leaves no way back there.
await controller.setEntryLocation('settings')
assert.deepEqual(counts(), { section: 1, icon: 1, plugin: 1 })
const settingsOnlyPlugin = renderPanel(pluginEntry())
const settingsOnlyBody = withoutStyle(settingsOnlyPlugin)
assert.match(settingsOnlyBody, /入口展示位置/, 'settings-only must keep the placement card on the plugin page')
assert.match(settingsOnlyBody, /aria-pressed="true"[^>]*>仅设置页</, 'settings-only must be the pressed option')
assert.doesNotMatch(settingsOnlyBody, /class="ps-tabs"/, 'settings-only must hide the panel tabs on the plugin page')
assert.doesNotMatch(settingsOnlyBody, /class="ps-head"/, 'settings-only plugin surface must not draw the page header')
assert.doesNotMatch(settingsOnlyBody, /默认角色/, 'settings-only must hide the panel body on the plugin page')
assert.doesNotMatch(settingsOnlyBody, /顺手留颗 Star/, 'settings-only hides the panel body and its footer together')
const settingsOnlySettings = withoutStyle(renderPanel(section()))
assert.match(settingsOnlySettings, /入口展示位置/, 'the Settings surface keeps the placement card')
assert.match(settingsOnlySettings, /aria-pressed="true"[^>]*>仅设置页</)
assert.match(settingsOnlySettings, /class="ps-tabs"/, 'the Settings surface keeps its panel tabs')

// Both surfaces mounted in ONE React tree (the Settings overlay above the
// Plugins page) must not share any DOM id; useId assigns each instance its own.
await controller.setEntryLocation('both')
const withSnapshot = (entry) => {
  const injected = entry.inject()
  return React.createElement(entry.component, {
    ...injected,
    useSnapshot: (selector) => selector(injected.hooks.snapshot.getSnapshot())
  })
}
const combined = renderToStaticMarkup(
  React.createElement(React.Fragment, null, withSnapshot(section()), withSnapshot(pluginEntry()))
)
const ids = [...combined.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])
assert.equal(ids.length, new Set(ids).size, `duplicate DOM ids across panels: ${ids.filter((id, i) => ids.indexOf(id) !== i)}`)
assert.ok(ids.some((id) => id.includes('-tab-')), 'instance-scoped tab ids must be present')

/* ── 6. Plugin unload releases every registration ──────────────────────── */
const disposeForm = effects.get('persona-switcher: form subscription')
assert.equal(typeof disposeForm, 'function')
disposeForm()
assert.deepEqual(counts(), { section: 0, icon: 0, plugin: 0 }, 'unloading the plugin must remove both surfaces')
console.log('client: entry location switching, fallback, refusal, rendering, cleanup — ok')
console.log('VERIFY ENTRY LOCATION OK')
