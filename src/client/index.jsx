import { createElement, useEffect, useId, useRef, useState } from 'react'
import { Button, Switch } from './ui-controls.jsx'
import { SettingsFormModel, settingsTextField } from './form-model.js'
import { installMascot } from './mascot.jsx'
import { API_BASE } from './shared.js'
import { STAR_AVATAR } from './star-avatar.js'
import { installRolePicker } from './role-picker.js'
import { installComposerPicker, nextRoleId } from './composer-picker.jsx'
import {
  COMPOSER_EVENT,
  COMPOSER_KEY,
  readComposerShown,
  writeComposerShown
} from './composer-preference.js'
import {
  CHANGED_EVENT,
  MOTION_EVENT,
  MOTION_KEY,
  MOTION_VALUES,
  POS_EVENT,
  SHOWN_EVENT,
  SHOWN_KEY,
  SIZE_EVENT,
  SIZE_KEY,
  SIZE_MAX,
  SIZE_MIN,
  broadcast,
  clearPos,
  clampSize,
  readMotion,
  readShown,
  readSize,
  writeMotion,
  writeSize
} from './mascot.jsx'

/**
 * The persona switcher's settings page, browser half: the role library over
 * the `persona-switcher` namespace the Host serves. The page registers into
 * the Settings page's `settings.section` slot while the Host serves that
 * namespace, so a deployment that exposes no persona-switcher settings shows
 * no trace of it.
 *
 * Layout follows the host's design language (segmented tabs, token-driven
 * cards, label-left/control-right rows — the same vocabulary the wallpaper
 * engine page uses): structure and styles live in this file, colors resolve
 * through the `--dsw-alias-*` theme tokens with local fallbacks, so the page
 * follows light/dark automatically. Controls and the staged form model are
 * owned by this plugin (ui-controls.jsx / form-model.js), not loaded from the
 * host's UI-primitives package.
 */

/** Dictionary namespace owned by this plugin. */
const NS = 'persona-switcher'
/** Settings entry this page edits; matches the Host-side row id. */
const CONFIG_KEY = 'persona-switcher'

/** Where the entry is offered: both places, only Settings, or only the Plugins page. */
const ENTRY_LOCATION_VALUES = ['both', 'settings', 'plugins']
const ENTRY_LOCATION_DEFAULT = 'both'
/** Normalize a stored or requested location; unknown values read as the default. */
const normalizeEntryLocation = (value) =>
  ENTRY_LOCATION_VALUES.includes(value) ? value : ENTRY_LOCATION_DEFAULT

/** Required services (cordis fiber inject). */
export const inject = ['slots', 'locale', 'configForms']

/** A role row as the role library reports it. */
const emptyRole = () => ({ id: '', name: '', description: '', persona: '' })

/** Role ids: lowercase letters, digits, hyphens (leading alnum). */
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
/** Must match the Host's limits so the form cannot offer a save the Host refuses. */
const ID_MAX_LENGTH = 64
const PERSONA_MAX_LENGTH = 16_000
/** Words `/role` reads as commands; the Host refuses these ids, so the form must too. */
const RESERVED_ROLE_IDS = new Set(['none', 'off', 'list', 'default'])

/** Image types the Host accepts for mascot artwork (magic-byte sniffed there). */
const ARTWORK_ACCEPT = 'image/png,image/jpeg,image/webp'
/** Must match the Host's `MASCOT_MAX_BYTES`; checked here so the failure is local. */
const ARTWORK_MAX_BYTES = 1024 * 1024
/** Must match the Host's `MASCOT_MIN_EDGE` / `MASCOT_MAX_EDGE`. */
const ARTWORK_MIN_EDGE = 8
const ARTWORK_MAX_EDGE = 4096

/**
 * Turn a picked file into the two things the upload route needs: a data URL and
 * the decoded pixel size.
 *
 * The size comes from the browser (the Host sniffs the bytes and trusts the
 * declared box), so it has to be measured before the upload rather than guessed:
 * the mascot is laid out at that width, and a wrong number shows up as a
 * stretched or squashed mascot on screen.
 *
 * @param file - the file the user picked.
 * @returns `{ dataUrl, width, height }`, or `{ error }` with a dictionary key.
 */
const readImageUpload = async (file) => {
  if (file === undefined || file === null) return { error: 'artworkFailed' }
  if (file.size > ARTWORK_MAX_BYTES) return { error: 'artworkTooBig' }
  const dataUrl = await new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => resolve('')
    reader.readAsDataURL(file)
  })
  if (dataUrl === '') return { error: 'artworkUnreadable' }

  const box = await measureDataUrl(dataUrl)
  if (box === null) return { error: 'artworkUnreadable' }
  if (box.width < ARTWORK_MIN_EDGE || box.height < ARTWORK_MIN_EDGE) return { error: 'artworkTooSmall' }
  if (box.width > ARTWORK_MAX_EDGE || box.height > ARTWORK_MAX_EDGE) return { error: 'artworkTooLarge' }
  return { dataUrl, width: box.width, height: box.height }
}

/**
 * Measure an image from its data URL.
 * @param dataUrl - the image as a data URL.
 * @returns `{ width, height }`, or `null` when it will not decode.
 */
const measureDataUrl = (dataUrl) =>
  new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => resolve(null)
    image.src = dataUrl
  })

/**
 * One hidden file input per role row, by role id.
 *
 * A row needs its own `<input type="file">` (clicking a shared one cannot say
 * which role it is for), and the row's buttons are primitives that cannot wrap
 * it, so the input is triggered imperatively and found through this map.
 */
const artworkInputs = new Map()

/**
 * Call the role library API.
 * @param method - the HTTP method.
 * @param path - the endpoint path (without the base prefix).
 * @param body - optional JSON body.
 * @returns the parsed JSON response.
 */
const api = async (method, path, body) => {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload?.error ?? `HTTP ${response.status}`)
  return payload
}

/**
 * The persona switcher's settings page controller (one per settings surface):
 * the role library over the loopback API plus the volatile `exposeTool` toggle.
 * The `defaultRole` field itself is edited through the form the scope carries.
 */
class PersonaSwitcherCardController {
  scope
  t
  form
  /** The section's snapshot store, rebuilt by the form on every publish. */
  store
  /** Role library state, projected into the store snapshot. */
  status = 'loading'
  error = null
  roles = []
  /** Warnings the last role-library scan reported, verbatim from the Host. */
  warnings = []
  editing = null
  /** `true` while the editor stages a brand-new role (id still editable). */
  editingNew = false
  busy = false
  /** Failure text for the role_probe toggle; kept apart from the role editor's error. */
  exposeToolError = null
  /** Failure text for the entry-placement control; kept apart from every other error. */
  entryLocationError = null
  /** Composer picker switch, mirrored from the client-side key. */
  composerShown = true
  /** Master mascot switch, mirrored from the client-side key. */
  mascotShown = true
  /** Mascot size multiplier, mirrored from the client-side key. */
  mascotSize = 1
  /** Animation preference for the role-switch turn: 'system' | 'always' | 'never'. */
  mascotMotion = 'system'
  /** Which tab of the page is showing: `general` | `library`. */
  tab = 'general'
  /** Role id waiting for a delete confirmation, or `null`. */
  confirming = null
  /** Role id waiting for a "clear the artwork" confirmation, or `null`. */
  confirmingArt = null
  /** Latest load wins; an older response never overwrites a newer one. */
  generation = 0

  /**
   * @param scope - the shared configuration form for this card's namespace.
   * @param t - the bound dictionary.
   */
  constructor(scope, t) {
    this.scope = scope
    this.t = t
    this.form = new SettingsFormModel(scope, [settingsTextField('defaultRole')])
    this.store = this.form.bind(() => this.projection())
    this.composerShown = readComposerShown()
    this.mascotShown = readShown()
    this.mascotSize = readSize()
    this.mascotMotion = readMotion()
    void this.load()
  }

  /** Build the section's state from the form's field reads and the library. */
  projection() {
    return {
      ...this.form.shell(),
      // The committed value, read from the scope the same way `exposeTool` is. The
      // role list below highlights it, and the form field alone cannot answer: its
      // draft only holds what the person clicked.
      // The form field itself, kept in the snapshot so the client simulation can
      // prove the descriptor is registered even though the picker reads the
      // committed value below.
      defaultRole: this.form.field('defaultRole'),
      defaultRoleValue: String(this.scope.getSnapshot?.()?.value?.defaultRole ?? ''),
      // The optional chain has to cover `getSnapshot` itself, not just its
      // result: this runs inside the store's publish (a render path), so a form
      // model without a snapshot would throw while the settings screen paints.
      exposeTool: this.scope.getSnapshot?.()?.value?.exposeTool ?? true,
      entryLocation: normalizeEntryLocation(this.scope.getSnapshot?.()?.value?.entryLocation),
      entryLocationError: this.entryLocationError,
      status: this.status,
      error: this.error,
      roles: this.roles,
      warnings: this.warnings,
      editing: this.editing === null ? null : { ...this.editing },
      editingNew: this.editingNew,
      busy: this.busy,
      exposeToolError: this.exposeToolError,
      tab: this.tab,
      confirming: this.confirming,
      confirmingArt: this.confirmingArt,
      composerShown: this.composerShown,
      mascotShown: this.mascotShown,
      mascotSize: this.mascotSize,
      mascotMotion: this.mascotMotion
    }
  }

  /** Switch the visible page tab and drop any pending confirmation. */
  setTab(tab) {
    if (tab !== 'general' && tab !== 'library') return
    this.tab = tab
    this.confirming = null
    this.confirmingArt = null
    this.form.publish()
  }

  /** Ask the row for a delete confirmation before `remove` runs. */
  setConfirming(id) {
    this.confirming = id
    this.confirmingArt = null
    this.form.publish()
  }

  /** Back out of a pending delete confirmation. */
  cancelConfirm() {
    this.confirming = null
    this.form.publish()
  }

  /**
   * Ask before removing a role's artwork.
   *
   * Clearing is one click and cannot be undone from the page — the files are
   * pruned, so the picture has to be imported again. Deleting a role, which is
   * the more destructive of the two, already asks; this one answers `DELETE
   * /mascot` on a mis-click.
   */
  setConfirmingArt(id) {
    this.confirmingArt = id
    this.confirming = null
    this.form.publish()
  }

  /** Back out of a pending artwork removal. */
  cancelConfirmArt() {
    this.confirmingArt = null
    this.form.publish()
  }

  /** Update one staged editor field and republish the section snapshot. */
  patchEditing(field, value) {
    if (this.editing === null) return
    this.editing = { ...this.editing, [field]: value }
    this.form.publish()
  }

  /**
   * Refresh the role library. A failed refresh keeps the last good rows and
   * surfaces the error text.
   */
  async load() {
    const generation = ++this.generation
    this.status = 'loading'
    this.error = null
    this.confirming = null
    this.form.publish()
    try {
      const payload = await api('GET', '/roles')
      if (generation !== this.generation) return
      this.status = 'ready'
      // Shape-checked, not trusted: a host of a different version could answer
      // something else, and a non-array here throws inside the settings render
      // (`roles.map`) — the mascot half already guards this for the same reason.
      this.roles = Array.isArray(payload?.roles) ? payload.roles : []
      this.warnings = Array.isArray(payload?.warnings)
        ? payload.warnings.filter((warning) => typeof warning === 'string')
        : []
    } catch (error) {
      if (generation !== this.generation) return
      this.status = 'error'
      this.error = error.message
    }
    this.form.publish()
  }

  /** Begin editing a role; `null` prepares a new-role row. */
  edit(role) {
    // A new row starts with a blank id on purpose. The id is a directory name
    // and cannot be renamed later, so pre-filling `char001` quietly committed
    // people to ids they never chose. The field shows the suggestion as a
    // placeholder instead, and `commitEdit` falls back to it when left empty.
    this.editing = role === null ? emptyRole() : { ...role }
    this.editingNew = role === null
    this.tab = 'library'
    this.confirming = null
    this.form.publish()
  }

  /** Drop the editor without writing. */
  cancelEdit() {
    this.editing = null
    this.editingNew = false
    this.form.publish()
  }

  /** Write the staged editor row through the role library. */
  async commitEdit() {
    if (this.editing === null) return
    // A blank id means "use the suggestion": the field is optional on screen,
    // but a role always has to land in a directory, so the Host still receives
    // a real id.
    const target =
      this.editingNew && this.editing.id.trim() === ''
        ? { ...this.editing, id: nextRoleId(this.roles) }
        : this.editing
    this.busy = true
    this.error = null
    this.form.publish()
    try {
      if (this.editingNew) {
        const payload = await api('GET', '/roles')
        if (!Array.isArray(payload?.roles)) throw new Error(this.t('composerLibraryUnavailable'))
        if (payload.roles.some((role) => role.id === target.id.trim())) {
          throw new Error(this.t('roleIdExists'))
        }
      }
      // A new role is created with `createOnly`, so the library — not this
      // form's snapshot — is the authority on whether the id is taken.
      await api('POST', '/role', this.editingNew ? { ...target, createOnly: true } : target)
      this.editing = null
      this.editingNew = false
      await this.load()
    } catch (error) {
      this.error = error.message
      this.form.publish()
    } finally {
      this.busy = false
      this.form.publish()
    }
  }

  /** Delete a role through the role library. */
  async remove(role) {
    this.busy = true
    this.error = null
    this.confirming = null
    this.form.publish()
    try {
      await api('DELETE', `/role?id=${encodeURIComponent(role.id)}`)
      await this.load()
    } catch (error) {
      this.error = error.message
      this.form.publish()
    } finally {
      this.busy = false
      this.form.publish()
    }
  }

  /** Toggle the role_probe tool exposure through the volatile settings field. */
  async setExposeTool(value) {
    this.busy = true
    this.exposeToolError = null
    this.form.publish()
    try {
      const accepted = await this.scope.set('exposeTool', value)
      if (accepted === false) this.exposeToolError = this.t('saveFailed')
    } catch (error) {
      this.exposeToolError = String(error?.message ?? error)
    } finally {
      this.busy = false
      this.form.publish()
    }
  }

  /**
   * Move the entry between the Settings page and the Plugins page.
   *
   * The Host Config field is volatile, so the write lands and every mounted
   * surface (Settings, the Plugins page, and the registration sync) follows
   * the accepted value without reloading the Host row.
   */
  async setEntryLocation(value) {
    if (!ENTRY_LOCATION_VALUES.includes(value)) return
    if (value === normalizeEntryLocation(this.scope.getSnapshot?.()?.value?.entryLocation)) return
    this.busy = true
    this.entryLocationError = null
    this.form.publish()
    try {
      const accepted = await this.scope.set('entryLocation', value)
      if (accepted === false) this.entryLocationError = this.t('saveFailed')
    } catch (error) {
      this.entryLocationError = String(error?.message ?? error)
    } finally {
      this.busy = false
      this.form.publish()
    }
  }

  /**
   * Import artwork for one role.
   *
   * The role row is patched from the upload response rather than reloaded: the
   * response already carries the freshly stamped URL, and a reload would also
   * throw away an editor the user has open on another row.
   *
   * @param role - the role the artwork belongs to.
   * @param file - the picked image file.
   */
  async importArtwork(role, file) {
    this.busy = true
    this.error = null
    this.form.publish()
    try {
      const image = await readImageUpload(file)
      if (image.error !== undefined) throw new Error(this.t(image.error))
      const payload = await api('POST', `/mascot?role=${encodeURIComponent(role.id)}`, {
        image: image.dataUrl,
        box: `${image.width}x${image.height}`
      })
      this.patchRoleMascot(role.id, payload.mascot ?? null)
      broadcast(CHANGED_EVENT)
    } catch (error) {
      this.error = error.message
    } finally {
      this.busy = false
      this.form.publish()
    }
  }

  /** Remove one role's artwork. */
  async clearArtwork(role) {
    this.busy = true
    this.error = null
    this.confirmingArt = null
    this.form.publish()
    try {
      await api('DELETE', `/mascot?role=${encodeURIComponent(role.id)}`)
      this.patchRoleMascot(role.id, null)
      broadcast(CHANGED_EVENT)
    } catch (error) {
      this.error = error.message
    } finally {
      this.busy = false
      this.form.publish()
    }
  }

  /** Replace one row's artwork in place and republish. */
  patchRoleMascot(id, mascot) {
    this.roles = this.roles.map((role) => (role.id === id ? { ...role, mascot } : role))
    this.form.publish()
  }

  /**
   * Flip the on-screen mascot master switch.
   *
   * The value is client-side (one browser, one screen), so it goes to
   * `localStorage`, and the mascot — a `shell.overlay` entry in this same
   * bundle — learns about it from the broadcast, not from a re-render of this page.
   */
  setMascotShown(value) {
    this.mascotShown = value === true
    try {
      window.localStorage.setItem(SHOWN_KEY, this.mascotShown ? '1' : '0')
    } catch {
      /* a blocked storage still gets the broadcast below */
    }
    broadcast(SHOWN_EVENT)
    this.form.publish()
  }

  /**
   * Show or hide the composer persona picker.
   *
   * This is a browser preference, like the mascot switch: the picker lives in
   * this same bundle, hears the broadcast, and mounts or unmounts its slot cell.
   */
  setComposerShown(value) {
    this.composerShown = writeComposerShown(value)
    this.form.publish()
  }

  /** Re-read the composer preference after another window changes it. */
  syncComposerState() {
    const shown = readComposerShown()
    if (shown === this.composerShown) return
    this.composerShown = shown
    this.form.publish()
  }

  /** Rescale the on-screen mascot. */
  setMascotSize(value) {
    this.mascotSize = writeSize(value)
    broadcast(SIZE_EVENT)
    this.form.publish()
  }

  /**
   * Set the animation preference for the role-switch turn.
   *
   * The mascot itself needs no broadcast — it reads the key at the moment a
   * switch happens — but a second settings surface must not keep showing the old
   * choice, so this follows the same broadcast pattern as the switch and size.
   */
  setMascotMotion(value) {
    this.mascotMotion = writeMotion(value)
    broadcast(MOTION_EVENT)
    this.form.publish()
  }

  /** Send the mascot back to its default corner and forget where it was. */
  resetMascotPos() {
    clearPos()
    broadcast(POS_EVENT)
  }

  /**
   * Re-read the mascot controls from their keys and republish.
   *
   * They can be changed outside this page — another window, or this same page in
   * another tab — and a control that shows a stale value would write that stale
   * value back on the next click.
   */
  syncMascotState() {
    const shown = readShown()
    const size = readSize()
    const motion = readMotion()
    if (shown === this.mascotShown && size === this.mascotSize && motion === this.mascotMotion) return
    this.mascotShown = shown
    this.mascotSize = size
    this.mascotMotion = motion
    this.form.publish()
  }

  /**
   * Build the face the section's slot registration injects.
   * @returns the snapshot hook, the form actions, and the shared controller.
   */
  inject() {
    return {
      controller: this,
      hooks: { snapshot: this.store },
      t: this.t,
      ...this.form.actions()
    }
  }

  /** Release subscriptions and queued writes. */
  dispose() {
    this.generation += 1
    return this.form.dispose()
  }
}

/** Leading glyph of the role's avatar chip. */
const initialOf = (role) => {
  const source = String(role.name || role.id || '').trim()
  return source.length === 0 ? '?' : source[0].toUpperCase()
}

/* ── Page styles ──────────────────────────────────────────────────────────
 * Injected once into <head>; every color resolves through the host's
 * `--dsw-alias-*` theme tokens first, with local fallbacks, so the page
 * tracks light/dark themes. Class names are `ps-` prefixed: no global rules,
 * only descendants of the page root plus the danger-button tweak scoped to
 * this page (danger buttons inside `.ps-card`).
 */
/** Where this plugin lives; the header links out to both. */
const REPO_URL = 'https://github.com/yupaoa/dsh-persona-switcher'
const ISSUES_URL = `${REPO_URL}/issues`

/** The GitHub mark, sized the way the shell's outline buttons expect. */
const RepoIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
    <path d="M8 .2a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38l-.01-1.49c-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48l-.01 2.2c0 .21.15.46.55.38A8.01 8.01 0 0 0 8 .2Z" />
  </svg>
)

/** An "opens elsewhere" glyph for the feedback link. */
const FeedbackIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M6.8 3.5H3.6a1 1 0 0 0-1 1v7.9a1 1 0 0 0 1 1h7.9a1 1 0 0 0 1-1V9.2" />
    <path d="M9.8 2.2h4v4M13.6 2.4 7.9 8.1" />
  </svg>
)

const STYLE_ID = 'persona-switcher-settings-style'
const STYLE_TEXT = `
.dsh-panel.ps-page {
  --ps-surface: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.10));
  --ps-surface-2: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.16));
  --ps-raised: var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.16));
  --ps-base: var(--dsw-alias-bg-base, rgba(0, 0, 0, 0.16));
  --ps-border: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.26));
  --ps-border-soft: var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.16));
  --ps-ink: var(--dsw-alias-label-primary, inherit);
  --ps-ink-2: var(--dsw-alias-label-secondary, rgba(128, 128, 128, 0.92));
  --ps-ink-3: var(--dsw-alias-label-tertiary, rgba(128, 128, 128, 0.72));
  --ps-accent: var(--dsw-alias-brand-primary, #3b82f6);
  --ps-hover: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
  --ps-danger: #e5484d;
  --ps-radius: 14px;
  --ps-radius-sm: 9px;
  --ps-ease: cubic-bezier(0.16, 1, 0.3, 1);

  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  color: var(--ps-ink);
  font-family: var(--dsw-font-family, inherit);
}

/* ── Header: title + role count, one-liner left, scope meta right ── */
.dsh-panel.ps-page .ps-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.dsh-panel.ps-page .ps-head__titlerow {
  display: flex;
  align-items: center;
  gap: 9px;
}
.dsh-panel.ps-page .ps-head__title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-head__count {
  min-width: 24px;
  height: 21px;
  padding: 0 8px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ps-ink-2);
  background: var(--ps-surface-2);
  border: 1px solid var(--ps-border-soft);
}
.dsh-panel.ps-page .ps-head__version {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--ps-ink-3);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
}
/* Sized in ems so it scales with the button's own font size. An absolute
   "inset: 0" variant filled the frame only when the button happened to be the
   positioned ancestor — it is not, so the picture escaped the pill. */
.dsh-panel.ps-page .ps-foot__avatar {
  width: 1.7em;
  height: 1.7em;
  border-radius: 50%;
  object-fit: cover;
  margin-left: 3px;
}
.dsh-panel.ps-page .ps-foot {
  display: flex;
  justify-content: center;
  padding: 2px 0 6px;
}
.dsh-panel.ps-page .ps-head__links {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 4px;
}
.dsh-panel.ps-page .ps-head__sub {
  margin: 5px 0 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ps-ink-3);
}

/* ── Segmented tab bar with a sliding pill ── */
.dsh-panel.ps-page .ps-tabs {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  border-radius: 11px;
  background: var(--ps-surface);
  border: 1px solid var(--ps-border);
  overflow: hidden;
}
.dsh-panel.ps-page .ps-tabs__pill {
  position: absolute;
  top: 3px;
  left: 3px;
  bottom: 3px;
  width: calc((100% - 6px) / 2);
  border-radius: 8px;
  background: var(--ps-raised);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.10);
  transition: transform 220ms var(--ps-ease);
  will-change: transform;
}
.dsh-panel.ps-page .ps-tabs__pill.is-second {
  transform: translateX(100%);
}
.dsh-panel.ps-page .ps-tab {
  position: relative;
  z-index: 1;
  height: 30px;
  border: 0;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  color: var(--ps-ink-3);
  transition: color 140ms var(--ps-ease);
}
.dsh-panel.ps-page .ps-tab:hover {
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-tab[aria-selected='true'] {
  color: var(--ps-ink);
  font-weight: 650;
}
.dsh-panel.ps-page .ps-tab:focus-visible {
  outline: 2px solid var(--ps-accent);
  outline-offset: -2px;
}

/* ── Panels: fade + settle on tab switch ── */
.dsh-panel.ps-page .ps-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  animation: ps-panel-in 180ms var(--ps-ease);
}
/* A panel stays mounted (its form holds an unsaved draft) and is hidden instead:
   the display: flex above would otherwise beat the hidden attribute, which the UA
   stylesheet expresses as a weaker display: none. */
.dsh-panel.ps-page .ps-panel[hidden] {
  display: none;
}
@keyframes ps-panel-in {
  from { opacity: 0; transform: translateY(4px); }
}

/* ── Cards ── */
.dsh-panel.ps-page .ps-card {
  background: var(--ps-surface);
  border: 1px solid var(--ps-border);
  border-radius: var(--ps-radius);
  overflow: hidden;
}
.dsh-panel.ps-page .ps-card__titlerow {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dsh-panel.ps-page .ps-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 14px 16px 0;
}
.dsh-panel.ps-page .ps-card__head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 650;
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-card__head p {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--ps-ink-3);
}
.dsh-panel.ps-page .ps-card__body {
  padding: 12px 16px 16px;
  display: flex;
  flex-direction: column;
}
.dsh-panel.ps-page .ps-card__body--flush {
  padding: 6px 8px 8px;
}
.dsh-panel.ps-page .ps-card__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 0 16px 16px;
}

/* ── Label-left / control-right rows ── */
.dsh-panel.ps-page .ps-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-height: 36px;
  padding: 5px 0;
}
.dsh-panel.ps-page .ps-row__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-panel.ps-page .ps-row__label {
  font-size: 13.5px;
  font-weight: 550;
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-row__hint {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ps-ink-3);
}

/* ── Role rows ── */
.dsh-panel.ps-page .ps-role {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 8px;
  border-radius: 10px;
  transition: background-color 140ms var(--ps-ease);
}
.dsh-panel.ps-page .ps-role:hover {
  background: var(--ps-hover);
}
.dsh-panel.ps-page .ps-role + .ps-role {
  border-top: 1px solid var(--ps-border-soft);
}
.dsh-panel.ps-page .ps-role__avatar {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  border-radius: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14.5px;
  font-weight: 700;
  color: #fff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  background: linear-gradient(135deg, var(--ps-accent), #7c5cff);
  user-select: none;
}
/* The artwork thumbnail replaces the initial box once a role has a mascot, so a
   row keeps exactly one leading slot whatever the role's state is. */
.dsh-panel.ps-page .ps-role__thumb {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  border-radius: 11px;
  object-fit: cover;
  background: var(--ps-hover);
  border: 1px solid var(--ps-border-soft);
}
.dsh-panel.ps-page .ps-role__tag {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--ps-accent);
  background: var(--ps-hover);
}
/* ── Range slider (the mascot size control) ── */
.dsh-panel.ps-page .ps-slider {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
}
.dsh-panel.ps-page .ps-slider input[type='range'] {
  width: 148px;
  accent-color: var(--ps-accent);
  cursor: pointer;
}
.dsh-panel.ps-page .ps-slider input[type='range']:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.dsh-panel.ps-page .ps-slider__value {
  min-width: 42px;
  text-align: right;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--ps-ink-3);
}
/* ── Segmented three-way choice (the animation preference) ──
   Same vocabulary as the page's tab bar: a track, a sliding pill, flat buttons
   on top. Three columns, so the pill steps a third of the track per choice. */
.dsh-panel.ps-page .ps-seg {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: 3px;
  border-radius: 11px;
  background: var(--ps-surface);
  border: 1px solid var(--ps-border);
  overflow: hidden;
  flex: 0 0 auto;
}
.dsh-panel.ps-page .ps-seg__pill {
  position: absolute;
  top: 3px;
  left: 3px;
  bottom: 3px;
  width: calc((100% - 6px) / 3);
  border-radius: 8px;
  background: var(--ps-raised);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.10);
  transition: transform 220ms var(--ps-ease);
  will-change: transform;
}
.dsh-panel.ps-page .ps-seg__btn {
  position: relative;
  z-index: 1;
  height: 28px;
  border: 0;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  padding: 0 10px;
  font-size: 12px;
  font-family: inherit;
  color: var(--ps-ink-3);
  transition: color 140ms var(--ps-ease);
}
.dsh-panel.ps-page .ps-seg__btn:hover {
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-seg__btn[aria-pressed='true'] {
  color: var(--ps-ink);
  font-weight: 650;
}
.dsh-panel.ps-page .ps-seg__btn:focus-visible {
  outline: 2px solid var(--ps-accent);
  outline-offset: -2px;
}
.dsh-panel.ps-page .ps-seg__btn:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.dsh-panel.ps-page .ps-note {
  margin: 6px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--ps-ink-3);
}
.dsh-panel.ps-page .ps-role__text {
  flex: 1 1 auto;
  min-width: 0;
}
.dsh-panel.ps-page .ps-role__name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-role__name > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-panel.ps-page .ps-role__id {
  flex: 0 0 auto;
  font-family: var(--dsl-terminal-font, ui-monospace, SFMono-Regular, Consolas, monospace);
  font-size: 10.5px;
  font-weight: 500;
  color: var(--ps-ink-3);
  background: var(--ps-surface-2);
  border: 1px solid var(--ps-border-soft);
  padding: 1px 6px;
  border-radius: 6px;
}
.dsh-panel.ps-page .ps-role__desc {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ps-ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-panel.ps-page .ps-role__actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
}
.dsh-panel.ps-page .ps-confirm {
  font-size: 12px;
  color: var(--ps-danger);
}
/* Danger affordance for delete buttons, scoped so the host ghost style wins
   only where we ask for it (two classes beat the module's single class). */
.dsh-panel.ps-page .ps-card .ps-danger-btn {
  color: var(--ps-danger);
}
.dsh-panel.ps-page .ps-card .ps-danger-btn:hover:not(:disabled) {
  background: rgba(229, 72, 77, 0.14);
}

/* ── Empty & loading states ── */
.dsh-panel.ps-page .ps-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 34px 16px 30px;
  text-align: center;
}
.dsh-panel.ps-page .ps-empty__icon {
  width: 46px;
  height: 46px;
  border-radius: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ps-accent);
  background: var(--ps-surface-2);
  border: 1px solid var(--ps-border-soft);
}
.dsh-panel.ps-page .ps-empty__title {
  margin: 6px 0 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ps-ink-2);
}
.dsh-panel.ps-page .ps-empty__hint {
  margin: 0 0 8px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--ps-ink-3);
}
.dsh-panel.ps-page .ps-skel-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dsh-panel.ps-page .ps-skel {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 8px;
}
.dsh-panel.ps-page .ps-skel__avatar {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  background: var(--ps-surface-2);
}
.dsh-panel.ps-page .ps-skel__lines {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.dsh-panel.ps-page .ps-skel__lines i {
  display: block;
  height: 11px;
  border-radius: 7px;
  background: var(--ps-surface-2);
}
.dsh-panel.ps-page .ps-skel__lines i:first-child { width: 34%; }
.dsh-panel.ps-page .ps-skel__lines i:last-child { width: 58%; }
.dsh-panel.ps-page .ps-skel,
.dsh-panel.ps-page .ps-skel__avatar,
.dsh-panel.ps-page .ps-skel__lines i {
  position: relative;
  overflow: hidden;
}
.dsh-panel.ps-page .ps-skel::after,
.dsh-panel.ps-page .ps-skel__avatar::after,
.dsh-panel.ps-page .ps-skel__lines i::after {
  content: '';
  position: absolute;
  inset: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.14), transparent);
  animation: ps-shimmer 1.5s infinite;
}
@keyframes ps-shimmer {
  100% { transform: translateX(100%); }
}
.dsh-panel.ps-page .ps-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* ── Error banner ── */
.dsh-panel.ps-page .ps-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 8px;
  padding: 8px 12px;
  border-radius: var(--ps-radius-sm);
  font-size: 12.5px;
  line-height: 1.5;
  color: #ff8589;
  background: rgba(229, 72, 77, 0.12);
  border: 1px solid rgba(229, 72, 77, 0.36);
}

/* ── Role-library scan warnings ── */
.dsh-panel.ps-page .ps-warnings {
  margin: 0 0 8px;
  padding: 8px 12px;
  border-radius: var(--ps-radius-sm);
  font-size: 12.5px;
  line-height: 1.5;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.36);
}
.dsh-panel.ps-page .ps-warnings summary {
  cursor: pointer;
  font-weight: 600;
}
.dsh-panel.ps-page .ps-warnings ul {
  margin: 8px 0 0;
  padding-left: 18px;
  overflow-wrap: anywhere;
}

/* ── Editor fields ── */
.dsh-panel.ps-page .ps-fields {
  display: flex;
  flex-direction: column;
  gap: 13px;
}
.dsh-panel.ps-page .ps-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0;
}
.dsh-panel.ps-page .ps-field__label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ps-ink-2);
}
.dsh-panel.ps-page .ps-input,
.dsh-panel.ps-page .ps-textarea {
  width: 100%;
  box-sizing: border-box;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ps-ink);
  background: var(--ps-base);
  border: 1px solid var(--ps-border);
  border-radius: var(--ps-radius-sm);
  padding: 7px 10px;
  outline: none;
  transition: border-color 140ms var(--ps-ease), box-shadow 140ms var(--ps-ease);
}
.dsh-panel.ps-page .ps-textarea {
  min-height: 150px;
  resize: vertical;
  line-height: 1.6;
}
.dsh-panel.ps-page .ps-input:focus,
.dsh-panel.ps-page .ps-textarea:focus {
  border-color: var(--ps-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ps-accent) 24%, transparent);
}
.dsh-panel.ps-page .ps-input:disabled,
.dsh-panel.ps-page .ps-textarea:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.dsh-panel.ps-page .ps-input.is-invalid,
.dsh-panel.ps-page .ps-textarea.is-invalid {
  border-color: var(--ps-danger);
}
.dsh-panel.ps-page .ps-field__hint {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ps-ink-3);
}
.dsh-panel.ps-page .ps-field__hint.is-error {
  color: var(--ps-danger);
}

/* ── Default-role picker: closed, one row with the committed value; opened, the
   same searchable list the composer's picker shows. A card of one-line options
   beats a free-text id field: nothing to spell, and "no persona" is a visible
   choice rather than an empty box. ── */
.dsh-panel.ps-page .ps-defaults__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.dsh-panel.ps-page .ps-defaults__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--ps-border-soft);
  border-radius: 10px;
  background: var(--ps-surface);
  color: var(--ps-ink);
  text-align: left;
  cursor: pointer;
}
.dsh-panel.ps-page .ps-defaults__trigger:hover:not(:disabled) {
  border-color: var(--ps-border);
  background: var(--ps-hover);
}
.dsh-panel.ps-page .ps-defaults__trigger:disabled {
  cursor: default;
  opacity: 0.65;
}
.dsh-panel.ps-page .ps-defaults__trigger-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-panel.ps-page .ps-defaults__chevron {
  opacity: 0.55;
  font-size: 12px;
}
.dsh-panel.ps-page .ps-defaults {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dsh-panel.ps-page .ps-defaults__search {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid var(--ps-border);
  border-radius: 8px;
  background: var(--ps-base);
  color: var(--ps-ink);
  font-size: 13px;
}
.dsh-panel.ps-page .ps-defaults__search:focus {
  outline: none;
  border-color: var(--ps-accent);
}
.dsh-panel.ps-page .ps-defaults__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 320px;
  overflow-y: auto;
  padding-right: 2px;
}
.dsh-panel.ps-page .ps-defaults__option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--ps-border-soft);
  border-radius: 10px;
  background: var(--ps-surface);
  color: var(--ps-ink);
  text-align: left;
  cursor: pointer;
}
.dsh-panel.ps-page .ps-defaults__option:hover {
  border-color: var(--ps-border);
  background: var(--ps-hover);
}
.dsh-panel.ps-page .ps-defaults__option.is-active {
  border-color: var(--ps-accent);
  background: color-mix(in oklab, var(--ps-accent) 12%, transparent);
}
.dsh-panel.ps-page .ps-defaults__name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
}
.dsh-panel.ps-page .ps-defaults__check {
  display: inline-block;
  width: 1em;
  color: var(--ps-accent);
}
.dsh-panel.ps-page .ps-defaults__detail {
  font-size: 12px;
  opacity: 0.72;
  line-height: 1.45;
}
.dsh-panel.ps-page .ps-defaults__empty {
  margin: 4px 2px 0;
  font-size: 12px;
  opacity: 0.72;
}
.dsh-panel.ps-page .ps-defaults__note {
  margin: 8px 0 0;
  font-size: 12px;
  opacity: 0.72;
}

/* ── Owned controls: markup/behaviour copied from the host's Button and
   Switch, renamed under the plugin prefix and kept on host theme tokens. ── */
.dsh-panel.ps-page .ps-btn {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: none;
  border-radius: var(--dsw-radius-md);
  cursor: pointer;
  font-size: 14px;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
  background: transparent;
  padding: 0 14px;
}
.dsh-panel.ps-page .ps-btn:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
.dsh-panel.ps-page .ps-btn--md { height: 36px; }
.dsh-panel.ps-page .ps-btn--sm {
  height: 28px;
  font-size: 12px;
  line-height: 18px;
  padding: 0 10px;
  border-radius: var(--dsw-radius-sm);
}
.dsh-panel.ps-page .ps-btn--primary {
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
@media (hover: hover) {
  .dsh-panel.ps-page .ps-btn--primary:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
  .dsh-panel.ps-page .ps-btn--ghost:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  .dsh-panel.ps-page .ps-btn--outline:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.dsh-panel.ps-page .ps-btn--ghost:active:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-active);
}
.dsh-panel.ps-page .ps-btn--outline {
  border: 0.5px solid transparent;
  background: transparent;
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3));
}
.dsh-panel.ps-page .ps-btn__icon {
  display: inline-flex;
  width: 16px;
  height: 16px;
  align-items: center;
  justify-content: center;
}
.dsh-panel.ps-page .ps-switch {
  box-sizing: border-box;
  position: relative;
  flex: 0 0 auto;
  width: 36px;
  height: 20px;
  padding: 2px;
  border: 0;
  border-radius: 999px;
  corner-shape: round;
  background: var(--dsw-alias-border-l3);
  cursor: pointer;
}
.dsh-panel.ps-page .ps-switch[aria-checked='true'] {
  background: var(--dsw-alias-brand-primary);
}
.dsh-panel.ps-page .ps-switch:disabled {
  cursor: default;
  opacity: 0.5;
}
.dsh-panel.ps-page .ps-switch:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dsh-panel.ps-page .ps-switch__thumb {
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-label-primary-foreground);
  transition: transform 120ms ease;
}
.dsh-panel.ps-page .ps-switch[aria-checked='false'] .ps-switch__thumb {
  background: var(--dsw-alias-switch-thumb);
}
.dsh-panel.ps-page .ps-switch[aria-checked='true'] .ps-switch__thumb {
  transform: translateX(16px);
}

@media (prefers-reduced-motion: reduce) {
  .dsh-panel.ps-page .ps-panel { animation: none; }
  .dsh-panel.ps-page .ps-tabs__pill { transition: none; }
  .dsh-panel.ps-page .ps-seg__pill { transition: none; }
  .dsh-panel.ps-page .ps-skel::after,
  .dsh-panel.ps-page .ps-skel__avatar::after,
  .dsh-panel.ps-page .ps-skel__lines i::after { animation: none; }
}
`

/* ── Settings-nav icon ────────────────────────────────────────────────────
 * The shell's settings nav renders the `settings.section.icon` slot — a root,
 * inline list slot keyed by section id — and falls back to its own glyph (a
 * plain gear for ids it does not know) when nothing matches. Contributing the
 * mark there is the documented way to brand a section; this file used to patch
 * the nav DOM instead, which depended on the shell's markup and inherited its
 * fallback gear whenever that markup shifted.
 *
 * Design: a theater mask (flat top, U chin, two dot eyes, a smile) on the
 * 16px grid — the plugin's own face, unique in a sidebar of glyphs. Stroke
 * 1.4 matches the official OutlineMedium weight at 16px (thinner reads
 * weak, fatter reads blurry).
 *
 * The slot passes `size` (pixels) and `active`; the shell already tints the
 * mark through `currentColor`, so only `size` is read.
 */
const PS_ICON_VIEWBOX = '0 0 16 16'
const PS_ICON_PARTS = [
  ['path', { d: 'M3.4 6.2V4.8a1.7 1.7 0 0 1 1.7-1.7h5.8a1.7 1.7 0 0 1 1.7 1.7v1.4c0 4-2.15 7.2-4.6 7.2S3.4 10.2 3.4 6.2Z' }],
  ['circle', { cx: '6.15', cy: '7.35', r: '0.75', fill: 'currentColor', stroke: 'none' }],
  ['circle', { cx: '9.85', cy: '7.35', r: '0.75', fill: 'currentColor', stroke: 'none' }],
  ['path', { d: 'M6.2 10.1q1.8 1.6 3.6 0' }]
]

/** The settings-nav mark. Pure and DOM-free, so the harness can render it. */
const PersonaNavIcon = ({ size = 16 }) => (
  <svg
    viewBox={PS_ICON_VIEWBOX}
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {PS_ICON_PARTS.map(([tag, props], index) => createElement(tag, { key: index, ...props }))}
  </svg>
)

/**
 * The entry-placement card, rendered at the very top of both surfaces. On the
 * Plugins page it stays mounted even when the panel body is hidden
 * (`entryLocation === 'settings'`), so the choice can always be changed back
 * from the surface the person is looking at.
 */
const EntryPlacementCard = ({ controller, t, state }) => (
  <section className="ps-card">
    <div className="ps-card__head">
      <div>
        <h3>{t('entryLocationTitle')}</h3>
        <p>{t('entryLocationHint')}</p>
      </div>
    </div>
    <div className="ps-card__body">
      <div className="ps-seg" role="group" aria-label={t('entryLocationTitle')}>
        <span
          className="ps-seg__pill"
          style={{ transform: `translateX(${ENTRY_LOCATION_VALUES.indexOf(state.entryLocation) * 100}%)` }}
          aria-hidden="true"
        />
        {ENTRY_LOCATION_VALUES.map((value) => (
          <button
            key={value}
            type="button"
            className="ps-seg__btn"
            aria-pressed={state.entryLocation === value}
            disabled={!state.writable || state.busy}
            onClick={() => controller.setEntryLocation(value)}
          >
            {t(`entryLocation${value[0].toUpperCase()}${value.slice(1)}`)}
          </button>
        ))}
      </div>
      {!state.writable && <p className="ps-defaults__note">{t('overridden')}</p>}
      {state.entryLocationError !== null && (
        <p className="ps-error" role="alert">
          <span aria-hidden="true">⚠</span>
          <span>{state.entryLocationError}</span>
        </p>
      )}
    </div>
  </section>
)

/**
 * The persona switcher panel, shared by both settings surfaces: the Settings
 * page (`surface === 'settings'`) and the Plugins page (`surface === 'plugin'`).
 * It renders a header, a two-tab switch, and either the general preferences or
 * the role library with its editor. On the Plugins page the host page already
 * draws the title and description, so the panel drops only its own header
 * there; the Star footer stays under the General tab on both surfaces.
 * @param props - the slot-delivered injected dependencies.
 * @returns the section element.
 */
const PersonaSwitcherPanel = (props) => {
  const { controller, t, useSnapshot, surface = 'settings' } = props
  if (controller === undefined || useSnapshot === undefined || t === undefined) return null
  const isSettingsSurface = surface === 'settings'
  const styleId = isSettingsSurface ? STYLE_ID : `${STYLE_ID}-plugin`
  const state = useSnapshot((value) => value)
  const {
    roles,
    warnings,
    editing,
    busy,
    error,
    exposeToolError,
    exposeTool,
    entryLocation,
    tab,
    confirming,
  confirmingArt,
    status,
    editingNew,
    composerShown,
    mascotShown,
    mascotSize,
    mascotMotion
  } = state
  // The plugin-page panel body hides itself for settings-only, while the
  // placement card above stays visible so the choice can be undone there.
  const showPanel = isSettingsSurface || entryLocation !== 'settings'
  // Each mounted panel (the Settings overlay and the Plugins page underneath
  // can coexist) needs its own ARIA ids, or the overlay's tabs point at the
  // background panel's elements and focus jumps out of the dialog.
  const idPrefix = useId()
  const tabRefs = useRef({})

  // These controls are client-side values another window (or another tab of
  // this page) can change behind this page's back, so they are re-read on the
  // events rather than trusted from the snapshot alone.
  useEffect(() => {
    const onStored = (event) => {
      // `undefined` means this plugin's own CustomEvent, which carries no `key`;
      // only a real StorageEvent names one. Without that case the broadcast
      // listeners below never ran, and a switch flipped in this window left the
      // stored value and the displayed toggle disagreeing.
      if (
        event.key !== undefined &&
        event.key !== null &&
        event.key !== SHOWN_KEY &&
        event.key !== SIZE_KEY &&
        event.key !== MOTION_KEY &&
        event.key !== COMPOSER_KEY
      ) {
        return
      }
      controller.syncMascotState()
      controller.syncComposerState()
    }
    window.addEventListener('storage', onStored)
    window.addEventListener(SHOWN_EVENT, onStored)
    window.addEventListener(SIZE_EVENT, onStored)
    window.addEventListener(MOTION_EVENT, onStored)
    window.addEventListener(COMPOSER_EVENT, onStored)
    return () => {
      window.removeEventListener('storage', onStored)
      window.removeEventListener(SHOWN_EVENT, onStored)
      window.removeEventListener(SIZE_EVENT, onStored)
      window.removeEventListener(MOTION_EVENT, onStored)
      window.removeEventListener(COMPOSER_EVENT, onStored)
    }
  }, [controller])

  const onEditField = (field) => (event) => controller.patchEditing(field, event.target.value)

  const tabs = [
    {
      value: 'general',
      id: `${idPrefix}-tab-general`,
      panel: `${idPrefix}-panel-general`,
      label: t('tabGeneral')
    },
    {
      value: 'library',
      id: `${idPrefix}-tab-library`,
      panel: `${idPrefix}-panel-library`,
      label: t('tabLibrary')
    }
  ]

  const onTabKeyDown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const next = tab === 'general' ? 'library' : 'general'
    controller.setTab(next)
    tabRefs.current[next]?.focus()
  }

  const idText = editing === null ? '' : editing.id
  // An empty id is not an error: the save falls back to the suggestion below.
  // Only a non-empty id that breaks the pattern is something to complain about.
  const idSuggestion = nextRoleId(roles)
  const draftId = idText.trim()
  // The same three rules the Host applies, so the form cannot offer a save it
  // will refuse: the pattern, the length ceiling, and the words `/role` reads as
  // commands (a role named `none` could never be selected).
  const idInvalid =
    editingNew &&
    draftId !== '' &&
    (!ID_PATTERN.test(draftId) || draftId.length > ID_MAX_LENGTH || RESERVED_ROLE_IDS.has(draftId))
  // `String(...)` around the value: this renders inside the HOST's settings
  // screen, and the role library is a directory a person can hand-edit. A role
  // file with no `name` used to throw right here — taking the whole settings
  // screen down over one malformed file.
  const nameInvalid = editing === null || String(editing.name ?? '').trim() === ''
  // A role with no body writes a file the library then refuses to load, so the
  // form stops it here instead of creating a role that silently vanishes. The
  // ceiling is the Host's too: past it, the save comes back 400 after the click.
  const personaText = String(editing?.persona ?? '')
  const personaInvalid = editing === null || personaText.trim() === '' || personaText.length > PERSONA_MAX_LENGTH
  /** The build that produced this bundle; injected by `scripts/build-client.mjs`. */
  const pluginVersion = typeof __PS_VERSION__ === 'undefined' ? '' : __PS_VERSION__

  // The default-role control: one row showing the committed value, expanded on a
  // click into the same searchable list the composer's picker shows. The local pick
  // is what lets Save/Cancel mean something — the form's own draft is committed the
  // moment a row is clicked, so dropping it is what Cancel does.
  const committedDefault = String(state.defaultRoleValue ?? '')
  const [pickedDefault, setPickedDefault] = useState(null)
  const [listOpen, setListOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [busySave, setBusySave] = useState(false)
  const [saveError, setSaveError] = useState('')
  useEffect(() => {
    setPickedDefault(null)
  }, [committedDefault])
  const draftDefault = pickedDefault ?? committedDefault
  const defaultDirty = draftDefault !== committedDefault
  const chosenDefault = roles.find((role) => role.id === committedDefault) ?? null
  const defaultOptions = [
    { id: '', label: t('defaultNone'), detail: t('defaultNoneHint') },
    ...roles.map((role) => ({
      id: role.id,
      label: String(role.name ?? role.id),
      detail: `${role.id}${role.description ? ` — ${role.description}` : ''}`
    }))
  ]
  const searchText = search.trim().toLocaleLowerCase()
  const visibleDefaults =
    searchText === ''
      ? defaultOptions
      : defaultOptions.filter((option) =>
          `${option.label} ${option.detail}`.toLocaleLowerCase().includes(searchText)
        )
  const openDefaultList = () => {
    setPickedDefault(null)
    setSearch('')
    setSaveError('')
    setListOpen(true)
  }
  const chooseDefault = (id) => {
    setPickedDefault(id)
    props.edit('defaultRole', id)
  }
  const cancelDefaultList = () => {
    // Discard, not "re-pick the committed value": the host form holds the draft, and
    // its own discard is the only path that also clears the dirty flag.
    props.discard()
    setPickedDefault(null)
    setSearch('')
    setSaveError('')
    setListOpen(false)
  }
  const saveDefaultList = async () => {
    if (busySave) return
    setBusySave(true)
    setSaveError('')
    try {
      const outcome = await props.save()
      if (outcome?.ok !== true) {
        // The Host refused the write, the scope is read-only, or the final
        // validation failed: keep the list open so nothing looks committed.
        setSaveError(outcome?.error || t('saveFailed'))
        return
      }
      setPickedDefault(null)
      setSearch('')
      setListOpen(false)
    } catch (reason) {
      setSaveError(String(reason?.message ?? reason))
    } finally {
      setBusySave(false)
    }
  }

  const roleLibrary = (
    <section className="ps-card">
      <div className="ps-card__head">
        <div>
          <div className="ps-card__titlerow">
            <h3>{t('library')}</h3>
            <span className="ps-head__count" title={t('countRoles')}>
              {roles.length}
            </span>
          </div>
          <p>{t('libraryHint')}</p>
        </div>
        <Button variant="primary" size="sm" disabled={busy} onClick={() => controller.edit(null)}>
          {t('add')}
        </Button>
      </div>
      <div className="ps-card__body ps-card__body--flush">
        {warnings.length > 0 && (
          <details className="ps-warnings">
            <summary>{t('libraryWarnings')} ({warnings.length})</summary>
            <ul>
              {warnings.map((warning, index) => (
                <li key={index}>{warning}</li>
              ))}
            </ul>
          </details>
        )}
        {error !== null && (
          <p className="ps-error" role="alert">
            <span aria-hidden="true">⚠</span>
            <span>{error}</span>
          </p>
        )}
        {status === 'loading' && roles.length === 0 && (
          <>
            <div className="ps-skel-list" aria-hidden="true">
              {[0, 1, 2].map((row) => (
                <div className="ps-skel" key={row}>
                  <span className="ps-skel__avatar" />
                  <span className="ps-skel__lines">
                    <i />
                    <i />
                  </span>
                </div>
              ))}
            </div>
            <span className="ps-sr" role="status">
              {t('loading')}
            </span>
          </>
        )}
        {roles.map((role) => (
          <div className="ps-role" key={role.id}>
            <input
              ref={(node) => {
                if (node === null) artworkInputs.delete(role.id)
                else artworkInputs.set(role.id, node)
              }}
              type="file"
              accept={ARTWORK_ACCEPT}
              className="ps-sr"
              aria-label={t('mascotImport')}
              onChange={(event) => {
                const file = event.target.files?.[0]
                // Clear the picker first: picking the SAME file twice must fire
                // another change event, and it would not from a filled input.
                event.target.value = ''
                if (file !== undefined) void controller.importArtwork(role, file)
              }}
            />
            {role.mascot?.image ? (
              <img className="ps-role__thumb" src={role.mascot.image} alt="" decoding="async" />
            ) : (
              <span className="ps-role__avatar" aria-hidden="true">
                {initialOf(role)}
              </span>
            )}
            <div className="ps-role__text">
              <div className="ps-role__name">
                <span>{role.name}</span>
                <code className="ps-role__id">{role.id}</code>
                {role.mascot?.image ? <span className="ps-role__tag">{t('mascotTag')}</span> : null}
              </div>
              {role.description ? <div className="ps-role__desc">{role.description}</div> : null}
            </div>
            {confirming === role.id ? (
              <div className="ps-role__actions">
                <span className="ps-confirm">{t('confirmDelete')}</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="ps-danger-btn"
                  disabled={busy}
                  onClick={() => controller.remove(role)}
                >
                  {t('delete')}
                </Button>
                <Button size="sm" disabled={busy} onClick={() => controller.cancelConfirm()}>
                  {t('cancel')}
                </Button>
              </div>
            ) : (
              <div className="ps-role__actions">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => artworkInputs.get(role.id)?.click()}
                >
                  {role.mascot?.image ? t('mascotReplace') : t('mascotImport')}
                </Button>
                {role.mascot?.image ? (
                  confirmingArt === role.id ? (
                    <>
                      <Button
                        size="sm"
                        className="ps-danger-btn"
                        disabled={busy}
                        onClick={() => void controller.clearArtwork(role)}
                      >
                        {t('mascotClear')}
                      </Button>
                      <Button size="sm" disabled={busy} onClick={() => controller.cancelConfirmArt()}>
                        {t('cancel')}
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => controller.setConfirmingArt(role.id)}
                    >
                      {t('mascotClear')}
                    </Button>
                  )
                ) : null}
                <Button size="sm" disabled={busy} onClick={() => controller.edit(role)}>
                  {t('edit')}
                </Button>
                <Button
                  size="sm"
                  className="ps-danger-btn"
                  disabled={busy}
                  onClick={() => controller.setConfirming(role.id)}
                >
                  {t('delete')}
                </Button>
              </div>
            )}
          </div>
        ))}
        {status === 'ready' && roles.length === 0 && (
          <div className="ps-empty">
            <span className="ps-empty__icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3z"
                  fill="currentColor"
                />
                <path d="M18.5 15.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z" fill="currentColor" opacity="0.65" />
              </svg>
            </span>
            <p className="ps-empty__title">{t('rolesEmpty')}</p>
            <p className="ps-empty__hint">{t('rolesEmptyHint')}</p>
            <Button variant="primary" size="sm" disabled={busy} onClick={() => controller.edit(null)}>
              {t('add')}
            </Button>
          </div>
        )}
      </div>
    </section>
  )

  const editor =
    editing === null ? null : (
      <section className="ps-card">
        <div className="ps-card__head">
          <div>
            <h3>{editingNew ? t('addTitle') : t('editTitle')}</h3>
            <p>{t('editorHint')}</p>
          </div>
        </div>
        <div className="ps-card__body">
          {error !== null && (
            <p className="ps-error" role="alert">
              <span aria-hidden="true">⚠</span>
              <span>{error}</span>
            </p>
          )}
          <div className="ps-fields">
            <label className="ps-field">
              <span className="ps-field__label">{t('fieldId')}</span>
              <input
                className={idInvalid ? 'ps-input is-invalid' : 'ps-input'}
                value={editing.id}
                disabled={!editingNew || busy}
                placeholder={editingNew ? idSuggestion : 'whale-girl'}
                onChange={onEditField('id')}
              />
              <span className={idInvalid ? 'ps-field__hint is-error' : 'ps-field__hint'}>
                {idInvalid ? t('invalidRole') : t('fieldIdHint')}
              </span>
            </label>
            <label className="ps-field">
              <span className="ps-field__label">{t('fieldName')}</span>
              <input
                className={nameInvalid ? 'ps-input is-invalid' : 'ps-input'}
                value={editing.name}
                disabled={busy}
                onChange={onEditField('name')}
              />
            </label>
            <label className="ps-field">
              <span className="ps-field__label">{t('fieldDescription')}</span>
              <input
                className="ps-input"
                value={editing.description}
                disabled={busy}
                onChange={onEditField('description')}
              />
            </label>
            <label className="ps-field">
              <span className="ps-field__label">{t('fieldPersona')}</span>
              <textarea
                className={personaInvalid ? 'ps-textarea is-invalid' : 'ps-textarea'}
                value={editing.persona}
                disabled={busy}
                onChange={onEditField('persona')}
              />
              <span className={personaInvalid ? 'ps-field__hint is-error' : 'ps-field__hint'}>
                {personaInvalid ? t('invalidPersona') : t('fieldPersonaHint')}
              </span>
            </label>
          </div>
        </div>
        <div className="ps-card__foot">
          <Button
            variant="primary"
            disabled={busy || idInvalid || nameInvalid || personaInvalid}
            onClick={() => controller.commitEdit()}
          >
            {busy ? t('saving') : t('save')}
          </Button>
          <Button disabled={busy} onClick={() => controller.cancelEdit()}>
            {t('cancel')}
          </Button>
        </div>
      </section>
    )

  return (
    <div className="dsh-panel ps-page">
      <style id={styleId}>{STYLE_TEXT}</style>
      {isSettingsSurface && (
        <header className="ps-head">
          <div>
            <div className="ps-head__titlerow">
              <h2 className="ps-head__title">{t('nav')}</h2>
              {pluginVersion !== '' && (
                <span className="ps-head__version" title={`${t('versionLabel')} ${pluginVersion}`}>
                  v{pluginVersion}
                </span>
              )}
              <div className="ps-head__links">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t('repo')}
                  icon={<RepoIcon />}
                  onClick={() => window.open(REPO_URL, '_blank', 'noreferrer')}
                >
                  {t('repo')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t('issues')}
                  icon={<FeedbackIcon />}
                  onClick={() => window.open(ISSUES_URL, '_blank', 'noreferrer')}
                >
                  {t('issues')}
                </Button>
              </div>
            </div>
            <p className="ps-head__sub">{t('subtitle')}</p>
          </div>
        </header>
      )}

      <EntryPlacementCard controller={controller} t={t} state={state} />

      {showPanel && (
        <>
      <div className="ps-tabs" role="tablist" aria-label={t('nav')}>
        <span
          className={tab === 'library' ? 'ps-tabs__pill is-second' : 'ps-tabs__pill'}
          aria-hidden="true"
        />
        {tabs.map((item) => (
          <button
            key={item.value}
            type="button"
            className="ps-tab"
            role="tab"
            id={item.id}
            ref={(node) => {
              tabRefs.current[item.value] = node
            }}
            aria-selected={tab === item.value}
            aria-controls={item.panel}
            tabIndex={tab === item.value ? 0 : -1}
            onClick={() => controller.setTab(item.value)}
            onKeyDown={onTabKeyDown}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Both panels stay mounted and are hidden instead. The general panel owns
          the staged form, which discards its draft when disposed — so switching
          to "Library" and back must not unmount it and drop an unsaved edit. */}
      <div
        className="ps-panel"
        role="tabpanel"
        id={tabs[0].panel}
        aria-labelledby={tabs[0].id}
        hidden={tab !== 'general'}
      >
          <section className="ps-card">
            <div className="ps-card__head">
              <div>
                <h3>{t('defaultRole')}</h3>
                <p>{t('defaultRoleHint')}</p>
              </div>
              {/* Save and Cancel live here, and only while the list is open: before
                  the list opens there is no edit to act on, and after it closes the
                  choice has already been committed or dropped. */}
              {listOpen && (
                <div className="ps-defaults__actions">
                  <Button
                    size="sm"
                    className="ps-danger-btn"
                    disabled={busySave}
                    onClick={cancelDefaultList}
                  >
                    {t('cancel')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                      disabled={busySave || state.saving || !defaultDirty}
                    onClick={saveDefaultList}
                  >
                    {busySave ? t('saving') : t('save')}
                  </Button>
                </div>
              )}
            </div>
            <div className="ps-card__body">
              {listOpen ? (
                <div className="ps-defaults">
                  <input
                    className="ps-defaults__search"
                    type="search"
                    value={search}
                    placeholder={t('rolePickSearch')}
                    aria-label={t('rolePickSearch')}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <div className="ps-defaults__list" role="radiogroup" aria-label={t('defaultRole')}>
                    {visibleDefaults.map((option) => {
                      const active = draftDefault === option.id
                      return (
                        <button
                          key={option.id === '' ? '__none' : option.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`ps-defaults__option${active ? ' is-active' : ''}`}
                          onClick={() => chooseDefault(option.id)}
                        >
                          <span className="ps-defaults__name">
                            <span className="ps-defaults__check" aria-hidden="true">
                              {active ? '✓' : ''}
                            </span>
                            {option.label}
                          </span>
                          <small className="ps-defaults__detail">{option.detail}</small>
                        </button>
                      )
                    })}
                    {visibleDefaults.length === 0 && (
                      <p className="ps-defaults__empty">{t('rolePickNoMatch')}</p>
                    )}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="ps-defaults__trigger"
                  aria-haspopup="dialog"
                  disabled={!state.writable}
                  onClick={openDefaultList}
                >
                  <span className="ps-defaults__trigger-text">
                    <span className="ps-defaults__name">
                      {chosenDefault === null ? t('defaultNone') : String(chosenDefault.name ?? chosenDefault.id)}
                    </span>
                    <small className="ps-defaults__detail">
                      {chosenDefault === null
                        ? t('defaultNoneHint')
                        : `${chosenDefault.id}${chosenDefault.description ? ` — ${chosenDefault.description}` : ''}`}
                    </small>
                  </span>
                  <span className="ps-defaults__chevron" aria-hidden="true">▾</span>
                </button>
              )}
              {!state.writable && <p className="ps-defaults__note">{t('overridden')}</p>}
              {(saveError !== '' || state.failed) && (
                <p className="ps-error" role="alert">
                  <span aria-hidden="true">⚠</span>
                  <span>{saveError || t('saveFailed')}</span>
                </p>
              )}
            </div>
          </section>

          <section className="ps-card">
            <div className="ps-card__head">
              <div>
                <h3>{t('toolCard')}</h3>
                <p>{t('exposeToolHint')}</p>
              </div>
            </div>
            <div className="ps-card__body">
              <div className="ps-row">
                <div className="ps-row__text">
                  <span className="ps-row__label">{t('exposeTool')}</span>
                </div>
                <Switch
                  checked={exposeTool}
                  label={t('exposeTool')}
                  disabled={!state.writable || busy}
                  onChange={(value) => controller.setExposeTool(value)}
                />
              </div>
              {exposeToolError !== null && (
                <p className="ps-error" role="alert">
                  <span aria-hidden="true">⚠</span>
                  <span>{exposeToolError}</span>
                </p>
              )}
            </div>
          </section>
          <section className="ps-card">
            <div className="ps-card__head">
              <div>
                <h3>{t('composerCard')}</h3>
                <p>{t('composerCardHint')}</p>
              </div>
            </div>
            <div className="ps-card__body">
              <div className="ps-row">
                <div className="ps-row__text">
                  <span className="ps-row__label">{t('composerShown')}</span>
                  <span className="ps-row__hint">{t('composerShownHint')}</span>
                </div>
                <Switch
                  checked={composerShown}
                  label={t('composerShown')}
                  onChange={(value) => controller.setComposerShown(value)}
                />
              </div>
            </div>
          </section>
          <section className="ps-card">
            <div className="ps-card__head">
              <div>
                <h3>{t('mascotCard')}</h3>
                <p>{t('mascotCardHint')}</p>
              </div>
            </div>
            <div className="ps-card__body">
              <div className="ps-row">
                <div className="ps-row__text">
                  <span className="ps-row__label">{t('mascotShown')}</span>
                  <span className="ps-row__hint">{t('mascotShownHint')}</span>
                </div>
                <Switch
                  checked={mascotShown}
                  label={t('mascotShown')}
                  onChange={(value) => controller.setMascotShown(value)}
                />
              </div>
              <div className="ps-row">
                <div className="ps-row__text">
<label className="ps-row__label" htmlFor={`${idPrefix}-mascot-size`}>
                    {t('mascotSize')}
                  </label>
                  <span className="ps-row__hint">{t('mascotSizeHint')}</span>
                </div>
                <div className="ps-slider">
                  <input
                    id={`${idPrefix}-mascot-size`}
                    type="range"
                    min={SIZE_MIN}
                    max={SIZE_MAX}
                    step="0.05"
                    value={mascotSize}
                    aria-valuetext={`${mascotSize}×`}
                    disabled={!mascotShown}
                    onChange={(event) => controller.setMascotSize(clampSize(event.target.value))}
                  />
                  <output className="ps-slider__value" htmlFor={`${idPrefix}-mascot-size`}>
                    {mascotSize}×
                  </output>
                </div>
              </div>
              <div className="ps-row">
                <div className="ps-row__text">
                  <span className="ps-row__label">{t('mascotMotion')}</span>
                  <span className="ps-row__hint">{t('mascotMotionHint')}</span>
                </div>
                <div className="ps-seg" role="group" aria-label={t('mascotMotion')}>
                  <span
                    className="ps-seg__pill"
                    style={{ transform: `translateX(${MOTION_VALUES.indexOf(mascotMotion) * 100}%)` }}
                    aria-hidden="true"
                  />
                  {MOTION_VALUES.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className="ps-seg__btn"
                      aria-pressed={mascotMotion === value}
                      onClick={() => controller.setMascotMotion(value)}
                    >
                      {t(`mascotMotion${value[0].toUpperCase()}${value.slice(1)}`)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ps-row">
                <div className="ps-row__text">
                  <span className="ps-row__label">{t('mascotPosition')}</span>
                  <span className="ps-row__hint">{t('mascotPositionHint')}</span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!mascotShown}
                  onClick={() => controller.resetMascotPos()}
                >
                  {t('mascotResetPos')}
                </Button>
              </div>
              <p className="ps-note">{t('mascotWhere')}</p>
            </div>
          </section>
        </div>
      <div
        className="ps-panel"
        role="tabpanel"
        id={tabs[1].panel}
        aria-labelledby={tabs[1].id}
        hidden={tab !== 'library'}
      >
        {editor ?? roleLibrary}
      </div>

      {tab === 'general' && (
        <div className="ps-foot">
          <Button
            variant="outline"
            size="sm"
            icon={<span aria-hidden="true">⭐</span>}
            onClick={() => window.open(REPO_URL, '_blank', 'noreferrer')}
          >
            {t('star')}
            <img
              className="ps-foot__avatar"
              src={STAR_AVATAR}
              alt=""
              aria-hidden="true"
            />
          </Button>
        </div>
      )}
        </>
      )}
    </div>
  )
}

/**
 * Mount the persona switcher's settings page and the on-screen mascot while
 * the Host serves its namespace.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx) {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'persona-switcher: dictionaries')
  // The picker needs the dictionaries above, so it is installed after them.
  installRolePicker(ctx, { api, t })
  // The mascot rides in this same bundle: the loader allows exactly one factory
  // per package (a second entry point is fatal), so it is imported and installed
  // here rather than built as its own bundle.
  ctx.effect(() => installMascot(ctx, t), 'persona-switcher: mascot')
  const card = new PersonaSwitcherCardController(ctx.configForms.get(CONFIG_KEY), t)
  installComposerPicker(ctx, { api, t, card })

  // Entry placement. The Settings nav entry (and its icon) is mounted from the
  // live `entryLocation` value for `both` / `settings`. The Plugins page entry
  // (`plugins.bundle.config`) stays mounted for the life of the bundle: it
  // always draws the placement card at the top of the bundle's Settings tab,
  // and hides only its panel body when `entryLocation` is `settings`, so the
  // choice can always be changed back from the Plugins page. Both declarations
  // are followed through ctx.slots.inject, so a missing or collapsing
  // declaration removes what we mounted and restores it when it returns.
  let settingsSlot = false
  let iconSlot = false
  let pluginSlot = false
  let disposeSection = null
  let disposeIcon = null
  let disposePlugin = null
  const currentLocation = () =>
    normalizeEntryLocation(card.scope.getSnapshot?.()?.value?.entryLocation)
  const unmount = (disposer) => {
    if (disposer !== null) disposer()
    return null
  }
  const syncSettings = () => {
    if ((currentLocation() === 'both' || currentLocation() === 'settings') && settingsSlot) {
      disposeSection ??= ctx.slots.register(
        {
          name: 'settings.section',
          id: 'persona-switcher',
          order: 15,
          label: () => t('nav'),
          inject: () => ({ ...card.inject(), surface: 'settings' })
        },
        PersonaSwitcherPanel
      )
    } else {
      disposeSection = unmount(disposeSection)
    }
    // The nav mark rides the documented slot, keyed by the SAME id as the
    // section above so the shell renders it in place of its fallback glyph, and
    // only while that section is on the ledger.
    if ((currentLocation() === 'both' || currentLocation() === 'settings') && iconSlot) {
      disposeIcon ??= ctx.slots.register({ name: 'settings.section.icon', id: 'persona-switcher' }, PersonaNavIcon)
    } else {
      disposeIcon = unmount(disposeIcon)
    }
  }
  const syncPlugin = () => {
    if (pluginSlot) {
      disposePlugin ??= ctx.slots.register(
        {
          name: 'plugins.bundle.config',
          key: 'dsh-persona-switcher',
          inject: () => ({ ...card.inject(), surface: 'plugin' })
        },
        PersonaSwitcherPanel
      )
    } else {
      disposePlugin = unmount(disposePlugin)
    }
  }
  const syncEntries = () => {
    syncSettings()
    syncPlugin()
  }
  ctx.slots.inject('settings.section', () => {
    settingsSlot = true
    syncSettings()
    return () => {
      settingsSlot = false
      disposeSection = unmount(disposeSection)
    }
  })
  ctx.slots.inject('settings.section.icon', () => {
    iconSlot = true
    syncSettings()
    return () => {
      iconSlot = false
      disposeIcon = unmount(disposeIcon)
    }
  })
  ctx.slots.inject('plugins.bundle.config', () => {
    pluginSlot = true
    syncPlugin()
    return () => {
      pluginSlot = false
      disposePlugin = unmount(disposePlugin)
    }
  })
  ctx.effect(() => {
    const off = card.scope.subscribe(syncEntries)
    return () => {
      off()
      disposeSection = unmount(disposeSection)
      disposeIcon = unmount(disposeIcon)
      disposePlugin = unmount(disposePlugin)
      card.dispose()
    }
  }, 'persona-switcher: form subscription')
}

const zh = {
  composerPersona: '人设',
  composerAdd: '添加人设',
  composerRetry: '重试',
  composerSettingsUnavailable: '无法打开设置，请手动打开 设置 → 人设切换 → 角色库。',
  composerPluginUnavailable: '无法打开插件页，请手动打开 插件 → Persona Switcher → 角色库。',
  composerLibraryUnavailable: '角色库暂不可用，请刷新后重试。',
  roleIdExists: '这个 ID 已存在，请换一个 ID；编辑已有角色请从角色库打开。',
  nav: '人设切换',
  subtitle: '新会话的默认人设，以及可切换角色的集中管理。',
  repo: 'GitHub',
  issues: '问题反馈',
  star: '顺手留颗 Star吧，作者今天能多吃一个鸡腿 ~感谢大家的支持',
  versionLabel: '插件版本',
  countRoles: '角色数',
  tabGeneral: '常规',
  tabLibrary: '角色库',
  defaultRole: '默认角色',
  defaultRoleHint: '新会话在未指定角色时绑定的人设。选「不使用人设」则只保留部署人设。',
  defaultNone: '不使用人设',
  defaultNoneHint: 'none — 只使用部署人设，不绑定任何角色',
  toolCard: '模型工具',
  exposeTool: '暴露 role_probe 工具',
  exposeToolHint:
    '开启后，模型可通过 role_probe 工具查看当前绑定角色、可用角色列表与已注册指令。你可以让模型自查当前会话状态。',
  entryLocationTitle: '入口展示位置',
  entryLocationHint: '选择人设切换入口的展示位置（至少保留一处，防止无法打开面板）。',
  entryLocationBoth: '两边显示',
  entryLocationSettings: '仅设置页',
  entryLocationPlugins: '仅插件页',
  library: '角色库',
  libraryHint: '角色保存在服务端 roles-dir 指向的目录；此处编辑立即生效。',
  libraryWarnings: '扫描提醒',
  loading: '正在读取角色库…',
  rolesEmpty: '还没有角色',
  rolesEmptyHint: '新增第一个角色，之后就能用 /role 在会话中切换。',
  confirmDelete: '确认删除？',
  edit: '编辑',
  delete: '删除',
  add: '新增角色',
  addTitle: '新增角色',
  editTitle: '编辑角色',
  editorHint: '保存后立即写入服务端角色目录并对新会话生效。',
  fieldId: 'id',
  fieldIdHint: '小写字母 / 数字 / 连字符；创建后不可修改。',
  fieldName: '名称',
  fieldDescription: '描述',
  fieldPersona: '人设',
  fieldPersonaHint: '写入新会话的系统提示词（system prompt）。',
  invalidRole: '无效的角色 id',
  invalidPersona: '人设正文不能为空——没有正文的角色文件会被忽略。',
  save: '保存',
  cancel: '取消',
  saveFailed: '保存失败',
  saving: '保存中…',
  overridden: '已由部署配置覆盖',
  composerCard: '输入框',
  composerCardHint: '控制对话输入框下方的角色入口。',
  composerShown: '开启输入框「人设」选择器',
  composerShownHint: '关闭后输入框下方不再显示「人设」按钮，/role 命令和已绑定的人设不受影响。仅影响本机。',
  mascotAria: '当前角色吉祥物',
  mascotCard: '屏幕吉祥物',
  mascotCardHint: '为角色导入立绘后，当前会话的角色会以吉祥物形式出现在界面上，可拖到你喜欢的位置。',
  mascotShown: '显示吉祥物',
  mascotShownHint: '关掉后界面立刻干净，也不会有任何相关请求。仅影响本机显示。',
  mascotSize: '大小',
  mascotSizeHint: '缩放立绘，不改变它的比例。',
  mascotMotion: '切换动画',
  mascotMotionHint: '角色切换时立绘的翻转动画。选"始终"可无视系统动画设置。',
  mascotMotionSystem: '跟随系统',
  mascotMotionAlways: '始终开',
  mascotMotionNever: '始终关',
  mascotPosition: '位置',
  mascotPositionHint: '吉祥物拖到哪就待在哪，不会自动吸附边缘。',
  mascotResetPos: '回到默认位置',
  mascotWhere: '吉祥物只在会话界面出现，并且只在该会话的角色绑定了立绘时显示。',
  mascotTag: '有立绘',
  mascotImport: '导入立绘',
  mascotReplace: '换一张',
  mascotClear: '清除立绘',
  artworkFailed: '立绘上传失败',
  artworkTooBig: '图片太大了，请压缩到 1 MB 以内',
  artworkTooSmall: '图片太小了，至少需要 8×8 像素',
  artworkTooLarge: '图片尺寸太大，单边不能超过 4096 像素',
  artworkUnreadable: '这张图片无法读取，请换 png / jpeg / webp',
  rolePickSearch: '搜索角色…',
  rolePickEmpty: '角色库里还没有角色，先到设置页新增一个。',
  rolePickNoMatch: '没有匹配的角色。',
  rolePickNone: 'none · 使用部署人设',
  rolePickNoneHint: '不绑定角色',
  rolePickCurrent: '当前'
}

const en = {
  composerPersona: 'Persona',
  composerAdd: 'Add persona',
  composerRetry: 'Retry',
  composerSettingsUnavailable: 'Cannot open Settings. Open Settings → Persona Switcher → Role library manually.',
  composerPluginUnavailable: 'Cannot open the Plugins page. Open Plugins → Persona Switcher → Role library manually.',
  composerLibraryUnavailable: 'Role library unavailable. Refresh and try again.',
  roleIdExists: 'This ID already exists. Choose another ID, or edit the existing role from the library.',
  nav: 'Persona Switcher',
  subtitle: 'The default persona for new sessions, plus one place for every switchable role.',
  repo: 'GitHub',
  issues: 'Feedback',
  star: 'Leave a Star on the way out — the author gets an extra chicken leg today. Thanks for the support!',
  versionLabel: 'Plugin version',
  countRoles: 'Roles',
  tabGeneral: 'General',
  tabLibrary: 'Role library',
  defaultRole: 'Default role',
  defaultRoleHint: 'Persona bound to new sessions that do not pick a role. “No persona” keeps the deployment persona only.',
  defaultNone: 'No persona',
  defaultNoneHint: 'none — keep the deployment persona, bind no role',
  toolCard: 'Model tooling',
  exposeTool: 'Expose the role_probe tool',
  exposeToolHint:
    'When on, the model can read the bound role, the available roles and the registered commands through the role_probe tool. You can ask the model to report this session’s state.',
  entryLocationTitle: 'Entry placement',
  entryLocationHint:
    'Where the Persona Switcher entry appears. At least one place always stays on, so this page cannot lock itself out.',
  entryLocationBoth: 'Both',
  entryLocationSettings: 'Settings only',
  entryLocationPlugins: 'Plugins page only',
  library: 'Role library',
  libraryHint: 'Roles live under the server roles-dir; edits apply immediately.',
  libraryWarnings: 'Scan warnings',
  loading: 'Loading the role library…',
  rolesEmpty: 'No roles yet',
  rolesEmptyHint: 'Add the first role, then switch it per session with /role.',
  confirmDelete: 'Delete?',
  edit: 'Edit',
  delete: 'Delete',
  add: 'Add role',
  addTitle: 'Add role',
  editTitle: 'Edit role',
  editorHint: 'Saving writes the role straight to the server directory; new sessions pick it up.',
  fieldId: 'id',
  fieldIdHint: 'Lowercase letters, digits and hyphens; fixed once created.',
  fieldName: 'Name',
  fieldDescription: 'Description',
  fieldPersona: 'Persona',
  fieldPersonaHint: 'The system prompt injected into new sessions.',
  invalidRole: 'Invalid role id',
  invalidPersona: 'The persona body cannot be empty — a role file with no body is ignored.',
  save: 'Save',
  cancel: 'Cancel',
  saveFailed: 'Save failed',
  saving: 'Saving…',
  overridden: 'Overridden by the deployment',
  composerCard: 'Composer',
  composerCardHint: 'Controls the persona entry below the conversation composer.',
  composerShown: 'Show persona picker in composer',
  composerShownHint: 'Turning this off hides the Persona button below the composer. The /role command and the bound persona are unaffected. This device only.',
  mascotAria: 'Current role mascot',
  mascotCard: 'On-screen mascot',
  mascotCardHint:
    'Once a role has artwork, the role of the session on screen shows up as a mascot you can drag anywhere.',
  mascotShown: 'Show the mascot',
  mascotShownHint: 'Turning this off clears the screen at once, and sends no requests at all. This device only.',
  mascotSize: 'Size',
  mascotSizeHint: 'Scales the artwork without changing its proportions.',
  mascotMotion: 'Switch animation',
  mascotMotionHint: 'The card-turn when the role switches. "Always" overrides the system animation setting.',
  mascotMotionSystem: 'System',
  mascotMotionAlways: 'Always',
  mascotMotionNever: 'Never',
  mascotPosition: 'Position',
  mascotPositionHint: 'The mascot stays where you drop it; it never snaps to an edge.',
  mascotResetPos: 'Back to the default spot',
  mascotWhere:
    'The mascot only appears on a session screen, and only when that session’s role has artwork bound.',
  mascotTag: 'Artwork',
  mascotImport: 'Import artwork',
  mascotReplace: 'Replace',
  mascotClear: 'Clear artwork',
  artworkFailed: 'The artwork upload failed',
  artworkTooBig: 'That image is too large — please get it under 1 MB',
  artworkTooSmall: 'That image is too small — at least 8×8 pixels',
  artworkTooLarge: 'That image is too large — no side may exceed 4096 pixels',
  artworkUnreadable: 'That image cannot be read — use png, jpeg or webp',
  rolePickSearch: 'Search roles…',
  rolePickEmpty: 'The role library is empty — add a role on the settings page first.',
  rolePickNoMatch: 'No role matches.',
  rolePickNone: 'none · deployment persona',
  rolePickNoneHint: 'No role bound',
  rolePickCurrent: 'current'
}
