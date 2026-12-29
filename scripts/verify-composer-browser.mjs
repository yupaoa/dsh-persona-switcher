import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const fixture = await build({ absWorkingDir: root, entryPoints: ['scripts/fixtures/composer.jsx'], bundle: true,
  write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' } })
const plugin = await readFile(new URL('../lib/client.js', import.meta.url))
const html = `<!doctype html><meta charset="utf-8"><style>
body{font:16px system-ui;margin:24px;background:#f8fafc;color:#20242c}textarea{box-sizing:border-box;width:100%;height:100px}
#composer{position:fixed;bottom:24px;left:24px;right:24px;border:1px solid #ddd;border-radius:20px;padding:12px;background:white}
#composer.will-transform{will-change:transform}
#toolbar{display:flex;align-items:center;gap:8px}#model{margin-left:auto}button{font:inherit}#settings{position:fixed;inset:24px;background:white;z-index:1000;overflow:auto;padding:24px}
</style><h1>Persona composer regression fixture</h1>
<div id="composer"><textarea aria-label="Draft">Unsent draft /role char003</textarea><div id="toolbar">
<button id="permission">工作区内修改</button><button id="meme">☺</button><div id="persona"></div><button id="model">DeepSeek</button>
</div></div><div id="plugin"></div><div id="settings" hidden></div>
<script src="/fixture.js"></script><script src="/plugin.js"></script><script>fixtures.render('a')</script>`
const server = createServer((req, res) => {
  res.setHeader('content-type', req.url === '/' ? 'text/html; charset=utf-8' : 'application/javascript')
  res.end(req.url === '/' ? html : req.url === '/fixture.js' ? fixture.outputFiles[0].text : plugin)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
let browser
try {
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) })
  const context = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  assert.deepEqual(await page.evaluate(() => fixtures.slotIds()), ['meme-picker', 'persona-switcher-picker'])
  await page.evaluate(() => fixtures.setComposerShown(false))
  assert.deepEqual(await page.evaluate(() => fixtures.slotIds()), ['meme-picker'], 'the toggle must unregister the composer cell')
  assert.equal(await page.locator('.ps-composer-trigger').count(), 0, 'the toggle must remove the button')
  await page.evaluate(() => fixtures.setComposerShown(true))
  assert.deepEqual(await page.evaluate(() => fixtures.slotIds()), ['meme-picker', 'persona-switcher-picker'], 'the toggle must restore the cell')
  await page.locator('.ps-composer-trigger').waitFor()
  assert.equal(await page.evaluate(() => fixtures.nextRoleId(Array.from({ length: 1000 }, (_, i) => ({ id: `char${String(i + 1).padStart(3, '0')}` })))), 'char1001')
  assert.equal(await page.evaluate(() => fixtures.unavailableSettings()), 'composerSettingsUnavailable')
  const trigger = page.locator('.ps-composer-trigger')
  const expectLabel = (label) => page.waitForFunction((text) => document.querySelector('.ps-composer-trigger')?.textContent === text, label)
  const dialog = page.getByRole('dialog', { name: '人设', exact: true })
  const search = page.getByRole('textbox', { name: '搜索角色…' })
  const open = async () => { await trigger.click(); await search.waitFor(); await dialog.getByRole('button', { name: /使用部署人设/ }).waitFor() }
  await expectLabel('小鲸') // Restored/default binding is visible before opening.
  await open()
  assert.equal(await search.evaluate((el) => el === document.activeElement), true)
  assert.equal(await dialog.getByRole('button', { name: /小鲸/ }).getAttribute('aria-pressed'), 'true')
  await search.fill('char003')
  await dialog.getByRole('button', { name: /char003/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  await expectLabel('char003')
  assert.deepEqual(await page.evaluate(() => fixtures.commands), [{ sessionId: 'a', line: '/role char003' }])
  assert.equal(await page.getByRole('textbox', { name: 'Draft' }).inputValue(), 'Unsent draft /role char003')
  await page.evaluate(() => fixtures.render('b'))
  await expectLabel('人设')
  await open()
  assert.equal(await dialog.getByRole('button', { name: /使用部署人设/ }).getAttribute('aria-pressed'), 'true', 'live null overrides stale remembered id')
  await search.press('ArrowDown')
  assert.equal(await dialog.getByRole('button', { name: /使用部署人设/ }).evaluate((el) => el === document.activeElement), true)
  await search.focus()
  await search.press('Shift+Tab')
  assert.equal(await dialog.getByRole('button', { name: /添加人设/ }).evaluate((el) => el === document.activeElement), true)
  await page.keyboard.press('Tab')
  assert.equal(await search.evaluate((el) => el === document.activeElement), true)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await trigger.evaluate((el) => el === document.activeElement), true)
  await open()
  await page.evaluate(() => { fixtures.rejected = true })
  await dialog.getByRole('button', { name: /小鲸/ }).click()
  await dialog.getByRole('alert').waitFor()
  assert.match(await dialog.getByRole('alert').textContent(), /Session unavailable/)
  assert.equal(await trigger.textContent(), '人设', 'failed switch must not claim the selected name')
  await page.evaluate(() => { fixtures.rejected = false })
  await dialog.getByRole('button', { name: /小鲸/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  await expectLabel('小鲸')
  assert.equal(await page.evaluate(() => fixtures.live.a), 'char003')
  assert.equal(await page.evaluate(() => fixtures.live.b), 'char001')
  await page.evaluate(() => { fixtures.fail = true })
  await trigger.click()
  await dialog.getByRole('button', { name: '重试' }).waitFor()
  await page.evaluate(() => { fixtures.fail = false })
  await dialog.getByRole('button', { name: '重试' }).click()
  await dialog.getByRole('button', { name: /小鲸/ }).waitFor()
  await page.locator('h1').click()
  await dialog.waitFor({ state: 'hidden' })
  // Reopening paints the list it already knows. With a deliberately slow host a
  // re-fetch would otherwise show the "loading" row first and swipe it away.
  await page.evaluate(() => { fixtures.slow = 300 })
  const opened = trigger.click()
  await dialog.waitFor()
  assert.equal(await dialog.getByRole('status').count(), 0, 'a warm open must not show the loading row')
  assert.equal(await dialog.getByRole('button', { name: /小鲸/ }).count(), 1, 'a warm open must show rows immediately')
  await opened
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await page.evaluate(() => { fixtures.slow = 0 })
  await page.evaluate(() => { fixtures.slow = 150 })
  await trigger.click()
  await page.evaluate(() => fixtures.render('a'))
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForTimeout(200)
  await page.evaluate(() => { fixtures.slow = 0 })
  await open()
  await dialog.getByRole('button', { name: /添加人设/ }).click()
  await page.locator('.ps-field input').first().waitFor()
  assert.equal(await page.evaluate(() => fixtures.settingsId), 'persona-switcher')
  assert.equal(await page.locator('.ps-field input').first().inputValue(), '', 'a new role must not pre-fill an id')
  assert.equal(
    await page.locator('.ps-field input').first().getAttribute('placeholder'),
    'char002',
    'the placeholder must suggest the next free id'
  )
  await page.locator('.ps-field input').first().fill('custom-persona')
  await page.locator('.ps-field input').nth(1).fill('New persona')
  await page.locator('.ps-field textarea').fill('A new persona')
  await page.locator('.ps-card__foot').getByRole('button', { name: '保存', exact: true }).click()
  await page.locator('.ps-role__name').filter({ hasText: 'New persona' }).waitFor()
  await page.evaluate(() => { document.querySelector('#settings').hidden = true })
  await open()
  await dialog.getByRole('button', { name: /New persona/ }).waitFor()
  const ordered = await page.evaluate(() => ['#permission', '#meme', '.ps-composer-trigger', '#model'].map((s) => document.querySelector(s).getBoundingClientRect().x))
  assert.deepEqual(ordered, [...ordered].sort((a, b) => a - b))
  for (const width of [1100, 480]) {
    await page.setViewportSize({ width, height: 760 })
    await page.waitForFunction(() => {
      const r = document.querySelector('.ps-composer-popup').getBoundingClientRect()
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight
    })
    const box = await dialog.boundingBox()
    assert(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 760)
  }
  if (process.env.PERSONA_SCREENSHOT_DIR) {
    await mkdir(process.env.PERSONA_SCREENSHOT_DIR, { recursive: true })
    await page.setViewportSize({ width: 1100, height: 760 })
    await page.screenshot({ path: `${process.env.PERSONA_SCREENSHOT_DIR}/composer.png` })
  }
  await page.keyboard.press('Escape')
  // A slash-command switch is detected even with the menu closed.
  await page.evaluate(() => { fixtures.live.a = null; fixtures.revision += 1 })
  await expectLabel('人设')
  await page.evaluate(() => { fixtures.live.a = 'char001'; fixtures.revision += 1 })
  await expectLabel('小鲸')
  await page.evaluate(() => { fixtures.failSession = true; window.dispatchEvent(new Event('focus')) })
  await page.waitForTimeout(100)
  assert.equal(await trigger.textContent(), '小鲸', 'read failure must retain the confirmed label')
  await page.evaluate(() => {
    fixtures.failSession = false
    fixtures.roles[0].name = '很长的人设名称'.repeat(20)
    window.dispatchEvent(new Event('focus'))
  })
  await expectLabel('很长的人设名称'.repeat(20))
  const labelBox = await trigger.boundingBox()
  assert(labelBox.width <= 160)
  assert.equal(await trigger.getAttribute('title'), '很长的人设名称'.repeat(20))
  await open()
  await dialog.getByRole('button', { name: /使用部署人设/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  await expectLabel('人设')
  await page.evaluate(() => { fixtures.roles = [] })
  await open()
  await dialog.getByText('角色库里还没有角色，先到设置页新增一个。').waitFor()
  await dialog.getByRole('button', { name: /添加人设/ }).click()
  await page.locator('.ps-field input').first().waitFor()
  assert.equal(await page.locator('.ps-field input').first().inputValue(), '', 'an empty library still leaves the id blank')
  assert.equal(
    await page.locator('.ps-field input').first().getAttribute('placeholder'),
    'char001',
    'the first suggestion in an empty library is char001'
  )
  await page.getByRole('tab', { name: '常规' }).click()
  const composerToggle = page.getByRole('switch', { name: '开启输入框「人设」选择器' })
  assert.equal(await composerToggle.getAttribute('aria-checked'), 'true')
  await composerToggle.click()
  assert.equal(await composerToggle.getAttribute('aria-checked'), 'false')
  assert.deepEqual(await page.evaluate(() => fixtures.slotIds()), ['meme-picker'], 'the settings switch must unmount the composer cell')
  assert.equal(await page.evaluate(() => localStorage.getItem('dsh-persona-switcher:composer-shown')), '0')
  await composerToggle.click()
  assert.equal(await composerToggle.getAttribute('aria-checked'), 'true')
  assert.deepEqual(await page.evaluate(() => fixtures.slotIds()), ['meme-picker', 'persona-switcher-picker'])
  await page.evaluate(() => fixtures.setComposerShown(false))
  await page.reload()
  assert.deepEqual(await page.evaluate(() => fixtures.slotIds()), ['meme-picker'], 'the preference must survive a reload')
  assert.equal(await page.locator('.ps-composer-trigger').count(), 0)
  await page.evaluate(() => fixtures.setComposerShown(true))
  const other = await context.newPage()
  await other.goto(page.url())
  await other.evaluate(() => localStorage.setItem('dsh-persona-switcher:composer-shown', '0'))
  await page.waitForFunction(() => fixtures.slotIds().length === 1)
  await other.evaluate(() => localStorage.setItem('dsh-persona-switcher:composer-shown', '1'))
  await page.waitForFunction(() => fixtures.slotIds().includes('persona-switcher-picker'))
  await other.close()

  // ── Regressions from the 1229 audit ────────────────────────────────────
  await page.setViewportSize({ width: 1100, height: 760 })

  // 2. The active composer seat has will-change: transform, which makes it the
  // containing block for fixed descendants. The popup must portal to body so
  // its viewport coordinates stay anchored to the trigger.
  for (const active of [false, true]) {
    await page.evaluate((on) => fixtures.setSeatTransform(on), active)
    await open()
    const geometry = await page.evaluate(() => {
      const t = document.querySelector('.ps-composer-trigger').getBoundingClientRect()
      const p = document.querySelector('.ps-composer-popup')
      const r = p.getBoundingClientRect()
      return {
        vw: innerWidth,
        vh: innerHeight,
        parentIsBody: p.parentElement === document.body,
        trigger: { left: t.left, top: t.top },
        popup: { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
      }
    })
    const expectedLeft = Math.max(8, Math.min(geometry.trigger.left, geometry.vw - Math.min(320, geometry.vw - 16) - 8))
    assert.equal(geometry.parentIsBody, true, 'the popup must be portaled to document.body')
    assert.ok(
      Math.abs(geometry.popup.left - expectedLeft) <= 1.5,
      `active=${active}: popup left ${geometry.popup.left} should anchor to ${expectedLeft}`
    )
    assert.ok(
      Math.abs(geometry.popup.bottom - (geometry.trigger.top - 8)) <= 1.5,
      `active=${active}: popup bottom ${geometry.popup.bottom} should sit 8px above trigger ${geometry.trigger.top}`
    )
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
  }
  await page.evaluate(() => fixtures.setSeatTransform(false))

  // 1. The default-role save must await the real write: a failure keeps the
  // list open and shows the reason; only a landed write closes it.
  await open()
  await dialog.getByRole('button', { name: /添加人设/ }).click()
  const settings = page.locator('#settings')
  await settings.locator('.ps-field input').first().waitFor()
  await settings.getByRole('tab', { name: '常规' }).click()
  await settings.locator('.ps-defaults__trigger').click()
  await settings.locator('.ps-defaults__option').filter({ hasText: '小鲸' }).click()
  await page.evaluate(() => { fixtures.configFail = true })
  await settings.locator('.ps-defaults__actions').getByRole('button', { name: '保存', exact: true }).click()
  await settings.locator('.ps-error').filter({ hasText: 'config write failed' }).waitFor()
  assert.equal(await settings.locator('.ps-defaults__search').count(), 1, 'a failed save must keep the list open')
  assert.equal(
    await settings.locator('.ps-defaults__actions').getByRole('button', { name: '保存', exact: true }).isEnabled(),
    true,
    'the save button must be usable again after the failure'
  )
  await page.evaluate(() => { fixtures.configFail = false })
  await settings.locator('.ps-defaults__actions').getByRole('button', { name: '保存', exact: true }).click()
  await settings.locator('.ps-defaults__search').waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => fixtures.configValue.defaultRole), 'char001')

  // Prepare a preserved edit for the plugins-only navigation check.
  await settings.getByRole('tab', { name: '角色库' }).click()
  const editInput = settings.locator('.ps-field input').first()
  await editInput.waitFor()
  await editInput.fill('kept-role')

  // 4. Two mounted panels must have unique ids, and arrow-key focus must stay
  // inside the panel that received the key press.
  await page.evaluate(() => fixtures.renderPlugin())
  await page.waitForFunction(() => document.querySelectorAll('#plugin .ps-tabs').length === 1)
  await page.evaluate(() => { document.querySelector('#settings').hidden = false })
  const duplicateIds = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((node) => node.id)
    return ids.filter((id, index) => ids.indexOf(id) !== index)
  })
  assert.deepEqual(duplicateIds, [], 'no DOM id may repeat when both surfaces are mounted')
  assert.equal(
    await page.evaluate(() =>
      [...document.querySelectorAll('input[type=range]')].every(
        (input) => document.querySelector(`label[for="${CSS.escape(input.id)}"]`) !== null
      )
    ),
    true,
    'every range input must be labelled by its own instance'
  )
  await settings.getByRole('tab', { name: '常规' }).click()
  await settings.getByRole('tab', { name: '常规' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(
    () => document.activeElement?.textContent === '角色库' && document.querySelector('#settings').contains(document.activeElement)
  )
  const focusStayed = await page.evaluate(() => ({
    insideSettings: document.querySelector('#settings').contains(document.activeElement),
    id: document.activeElement?.id ?? '',
    pluginTabIds: [...document.querySelectorAll('#plugin [role=tab]')].map((node) => node.id)
  }))
  assert.equal(focusStayed.insideSettings, true, 'arrow-key focus stayed in the settings overlay')
  assert.equal(focusStayed.pluginTabIds.includes(focusStayed.id), false, 'focus did not jump to the background panel')

  // 3. Plugins-only: 添加人设 opens the bundle page, keeps an unfinished edit,
  // and does not call the (now unmounted) settings navigation.
  await page.evaluate(() => {
    document.querySelector('#settings').hidden = true
    fixtures.setConfigValue('entryLocation', 'plugins')
  })
  await page.waitForFunction(() => fixtures.configValue.entryLocation === 'plugins')
  const settingsCallsBefore = await page.evaluate(() => fixtures.settingsCalls.length)
  await open()
  await dialog.getByRole('button', { name: /添加人设/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  const pluginInput = page.locator('#plugin .ps-field input').first()
  await pluginInput.waitFor({ state: 'visible' })
  assert.equal(await page.evaluate(() => fixtures.pluginOpened), 'dsh-persona-switcher')
  assert.equal(await page.evaluate(() => fixtures.settingsCalls.length), settingsCallsBefore)
  assert.equal(await pluginInput.inputValue(), 'kept-role', 'the unfinished edit survived the navigation')
  await page.locator('#plugin .ps-card__foot').getByRole('button', { name: '取消', exact: true }).click()
  await page.evaluate(() => { fixtures.roles = [] })
  await open()
  await dialog.getByRole('button', { name: /添加人设/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  await pluginInput.waitFor({ state: 'visible' })
  assert.equal(await pluginInput.inputValue(), '', 'a new role starts with a blank id')
  assert.equal(await pluginInput.getAttribute('placeholder'), 'char001', 'an empty library suggests char001')
  assert.equal(await page.evaluate(() => fixtures.pluginOpened), 'dsh-persona-switcher')

  await page.evaluate(() => fixtures.dispose())
  assert.deepEqual(await page.evaluate(() => fixtures.slotIds()), ['meme-picker'], 'unloading must leave other plugins registered')
  assert.deepEqual(errors, [])
  console.log('composer browser: dispatch, session isolation, stale loads, keyboard, retry, empty library, original settings CRUD, IDs and layout PASS')
} finally {
  await browser?.close()
  await new Promise((resolve) => server.close(resolve))
}
