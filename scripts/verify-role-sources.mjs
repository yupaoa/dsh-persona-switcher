#!/usr/bin/env node
/**
 * Regression guard for role source paths and the artwork-map critical section.
 *
 * Drives the real Host plugin through its HTTP surface in a throwaway DSH_HOME:
 *
 *   A. editing a role whose front-matter id differs from its directory writes
 *      back to the original file and does not create a second directory;
 *   B. a flat `<id>.md` role stays flat on edit;
 *   C. createOnly refuses an id already declared by a differently named file;
 *   D. duplicate ids: GET /roles shows the first, DELETE removes every source
 *      that declared the id, so a rescan no longer finds it;
 *   E. concurrent uploads and GET /roles reloads never lose an artwork entry
 *      from memory or mascot-map.json.
 *
 * Usage: node scripts/verify-role-sources.mjs
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const libDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib')
const loadHost = async () => {
  const source = await readFile(join(libDir, 'index.js'), 'utf8')
  const needle = "from '@deepseek-ai/dsh-tools'"
  if (!source.includes(needle)) throw new Error('lib/index.js no longer imports the optional dsh-tools peer')
  const stub = `data:text/javascript;base64,${Buffer.from('export const defineTool = (spec) => spec\n').toString('base64')}`
  const copy = join(libDir, 'tmp-verify-role-sources.mjs')
  await writeFile(copy, source.replace(needle, `from '${stub}'`))
  try {
    return await import(pathToFileURL(copy).href)
  } finally {
    rmSync(copy, { force: true })
  }
}

const home = await mkdtemp(join(tmpdir(), 'dsh-persona-role-sources-'))
process.env.DSH_HOME = home
const rolesDir = join(home, 'roles')
const file = (path) => join(rolesDir, path)

const roleText = (id, name, persona = `I am ${name}.`) =>
  ['---', `id: ${id}`, `name: ${name}`, 'description: test', '---', '', persona, ''].join('\n')

await mkdir(file('old-name'), { recursive: true })
await writeFile(file('old-name/ROLE.md'), roleText('amiya', 'Old Name', 'old prose'), 'utf8')
await writeFile(file('flat-role.md'), roleText('flat-role', 'Flat Role', 'flat prose'), 'utf8')
await mkdir(file('dup-a'), { recursive: true })
await mkdir(file('dup-z'), { recursive: true })
await writeFile(file('dup-a/ROLE.md'), roleText('dup', 'First Duplicate'), 'utf8')
await writeFile(file('dup-z/ROLE.md'), roleText('dup', 'Second Duplicate'), 'utf8')

const { apply } = await loadHost()
let handler
const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }
const driveEffect = (factory) => {
  const result = factory()
  if (result === null || typeof result !== 'object' || typeof result.next !== 'function') return result
  let step = result.next()
  while (step.done !== true) step = result.next(step.value)
  return step.value
}
const ctx = {
  logger,
  config: { rolesDir, routePrefix: '/persona-switcher', defaultRole: '', exposeTool: true, announceRoleChange: true },
  fiber: { entry: { id: 'persona-switcher' } },
  effect: (factory) => {
    driveEffect(factory)
    return () => {}
  },
  on: () => () => {},
  get: () => undefined,
  commands: { register: () => () => {} },
  systemPrompt: { section: () => () => {} },
  tools: { register: () => () => {} },
  inject: (names, run) => {
    const scoped = {
      effect: (factory) => {
        driveEffect(factory)
        return () => {}
      },
      get: (service) =>
        service === 'webServer'
          ? {
              register: (surface) => {
                handler = surface.handler
                return () => {}
              }
            }
          : undefined
    }
    if (Array.isArray(names) && names.includes('webServer')) run(scoped)
  }
}
await apply(ctx, ctx.config)
assert.equal(typeof handler, 'function')

const server = createServer((req, res) => handler(req, res))
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
const call = async (method, path, body) => {
  const payload = body === undefined ? undefined : JSON.stringify(body)
  const res = await fetch(`${origin}${path}`, {
    method,
    headers: payload === undefined ? undefined : { 'content-type': 'application/json' },
    body: payload
  })
  const type = res.headers.get('content-type') ?? ''
  const value = type.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer())
  return { status: res.status, value }
}
const roles = async () => (await call('GET', '/persona-switcher/roles')).value.roles
const mapFile = join(home, 'persona-switcher', 'mascot-map.json')
const readMap = async () => JSON.parse(await readFile(mapFile, 'utf8'))

const checks = []
const check = async (name, fn) => {
  await fn()
  checks.push(name)
  console.log(`ok   ${name}`)
}

try {
  await check('editing a role with a differently named directory writes back to its source file', async () => {
    const before = await roles()
    assert.equal(before.filter((role) => role.id === 'amiya').length, 1, 'precondition: one amiya')
    const edited = await call('POST', '/persona-switcher/role', {
      id: 'amiya',
      name: 'Edited In Place',
      description: 'edited',
      persona: 'edited prose'
    })
    assert.equal(edited.status, 200, JSON.stringify(edited.value))
    const source = await readFile(file('old-name/ROLE.md'), 'utf8')
    assert.match(source, /name: Edited In Place/)
    assert.match(source, /edited prose/)
    assert.equal(existsSync(file('amiya/ROLE.md')), false, 'must not create <roles>/amiya/ROLE.md')
    const after = await roles()
    assert.equal(after.filter((role) => role.id === 'amiya').length, 1, 'no duplicate id after edit')
    assert.equal(after.find((role) => role.id === 'amiya')?.name, 'Edited In Place')
  })

  await check('editing a flat role keeps it flat', async () => {
    const edited = await call('POST', '/persona-switcher/role', {
      id: 'flat-role',
      name: 'Flat Edited',
      description: '',
      persona: 'flat edited prose'
    })
    assert.equal(edited.status, 200)
    const source = await readFile(file('flat-role.md'), 'utf8')
    assert.match(source, /name: Flat Edited/)
    assert.equal(existsSync(file('flat-role')), false, 'must not create a bundle directory')
  })

  await check('createOnly refuses an id already declared elsewhere', async () => {
    const created = await call('POST', '/persona-switcher/role', {
      id: 'amiya',
      name: 'Shadow',
      description: '',
      persona: 'shadow persona',
      createOnly: true
    })
    assert.equal(created.status, 409, JSON.stringify(created.value))
    assert.equal(existsSync(file('amiya/ROLE.md')), false, 'no duplicate bundle may be created')
  })

  await check('duplicate ids warn, show the first, and DELETE removes every source', async () => {
    const response = (await call('GET', '/persona-switcher/roles')).value
    const dups = response.roles.filter((role) => role.id === 'dup')
    assert.equal(dups.length, 1, 'the catalogue shows exactly one dup')
    assert.equal(dups[0].name, 'First Duplicate', 'the first sorted source is shown')
    assert.ok(
      Array.isArray(response.warnings) && response.warnings.some((warning) => warning.includes('duplicate role id "dup"')),
      'the scan reports the duplicate'
    )
    const deleted = await call('DELETE', '/persona-switcher/role?id=dup')
    assert.equal(deleted.status, 200, JSON.stringify(deleted.value))
    assert.equal(existsSync(file('dup-a/ROLE.md')), false, 'the shown source is deleted')
    assert.equal(existsSync(file('dup-z/ROLE.md')), false, 'the hidden duplicate is deleted too')
    const after = await roles()
    assert.equal(after.some((role) => role.id === 'dup'), false, 'a rescan no longer finds the id')
    const entries = await readdir(rolesDir)
    assert.equal(entries.includes('dup-a'), false)
    assert.equal(entries.includes('dup-z'), false)
  })

  await check('concurrent uploads and GET /roles reloads do not lose artwork', async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24, 0x11)])
    const image = `data:image/png;base64,${png.toString('base64')}`
    for (let i = 0; i < 12; i += 1) {
      const box = `${200 + i}x${300 + i}`
      const upload = call('POST', '/persona-switcher/mascot?role=amiya', { image, box })
      const reads = Array.from({ length: 4 }, () => call('GET', '/persona-switcher/roles'))
      const [uploaded] = await Promise.all([upload, ...reads])
      assert.equal(uploaded.status, 200, JSON.stringify(uploaded.value))
      const finalRoles = await roles()
      const mascot = finalRoles.find((role) => role.id === 'amiya')?.mascot
      assert.equal(mascot?.box, box, `iteration ${i}: GET /roles lost the uploaded artwork`)
      const disk = await readMap()
      assert.equal(disk.amiya?.box, box, `iteration ${i}: mascot-map.json lost the uploaded entry`)
      assert.equal(
        mascot.image.endsWith(`/mascot-file/${disk.amiya?.image}`),
        true,
        `iteration ${i}: memory and disk disagree`
      )
    }
  })

  console.log(`verify-role-sources: all ${checks.length} checks hold`)
} finally {
  await new Promise((resolve) => server.close(resolve))
  await rm(home, { recursive: true, force: true })
}
