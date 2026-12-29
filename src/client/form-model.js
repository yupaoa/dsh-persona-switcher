/**
 * The settings form model this plugin uses for its own card.
 *
 * DSH 0.4 asks Client plugins not to load the host's UI-primitives package as a
 * runtime module: its private APIs and class names change with the host. This
 * is the small part of that form contract the persona page actually uses,
 * implemented here under the plugin's own ownership with the same staging,
 * saving and snapshot semantics. `publish()` is deliberately public: the page's
 * controller mutates its own state (role library, tabs, busy flags) outside the
 * host scope and needs a supported way to notify the bound snapshot.
 */

/** A stable-identity snapshot source the slot's selector hook can subscribe to. */
const createSnapshotStore = (initial) => {
  let value = initial
  const listeners = new Set()
  return {
    getSnapshot: () => value,
    set(next) {
      value = next
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}

/** A free-text field: an empty draft clears it, as the host's settings form does. */
export function settingsTextField(field) {
  return {
    field,
    format: (value) => (typeof value === 'string' ? value : ''),
    parse: (text) => {
      const trimmed = text.trim()
      return trimmed === '' ? { kind: 'clear' } : { kind: 'set', value: trimmed }
    }
  }
}

/**
 * Stage edits over one settings namespace and write them on explicit save.
 * Mirrors the host contract this plugin depended on before owning the model.
 */
export class SettingsFormModel {
  constructor(scope, specs) {
    this.scope = scope
    this.specs = new Map(specs.map((spec) => [spec.field, spec]))
    this.staged = new Map()
    this.listeners = new Set()
    this.baseline = undefined
    this.saving = false
    this.failed = false
    this.error = null
    this.unsubscribe = scope.subscribe(() => {
      this.publish()
    })
  }

  bind(project) {
    const store = createSnapshotStore(project())
    this.listeners.add(() => {
      store.set(project())
    })
    return store
  }

  shell() {
    return {
      writable: this.scope.getSnapshot().writable,
      saving: this.saving,
      failed: this.failed
    }
  }

  field(field) {
    const staged = this.staged.get(field)
    const spec = this.spec(field)
    if (staged === undefined) {
      return {
        text: spec.format(this.sectionValue(field)),
        overridden: this.stored(field),
        invalid: false
      }
    }
    const write = staged.clear ? { kind: 'clear' } : spec.parse(staged.text)
    return { text: staged.text, overridden: write?.kind === 'set', invalid: write === undefined }
  }

  actions() {
    return {
      edit: (field, text) => {
        this.stage(field, { text, clear: false })
      },
      save: () => this.save(),
      discard: () => {
        if (this.staged.size === 0 && !this.failed) return
        this.staged.clear()
        this.baseline = undefined
        this.failed = false
        this.error = null
        this.publish()
      }
    }
  }

  /**
   * Write the staged plan and report what happened.
   *
   * Returns a promise of `{ ok, error }` so callers can tell a landed save from
   * a refused or failed one: resolve-on-refusal used to look like success and
   * closed the default-role list even when nothing reached the Host.
   */
  async save() {
    const plan = this.plan()
    if (this.saving) return { ok: false, error: null }
    if (!plan.length) return { ok: true, error: null }
    if (!this.scope.getSnapshot().writable) {
      this.failed = true
      this.publish()
      return { ok: false, error: null }
    }
    if (plan.some((item) => item.op === undefined)) {
      this.failed = true
      this.publish()
      return { ok: false, error: null }
    }
    this.saving = true
    this.failed = false
    this.error = null
    this.publish()
    try {
      const ops = plan.map((item) => item.op)
      const landed = await this.scope.mutate(ops, this.baseline?.revision)
      if (!landed) {
        this.failed = true
        return { ok: false, error: null }
      }
      this.staged.clear()
      this.baseline = undefined
      return { ok: true, error: null }
    } catch (reason) {
      this.failed = true
      this.error = String(reason?.message ?? reason)
      return { ok: false, error: this.error }
    } finally {
      this.saving = false
      this.publish()
    }
  }

  dispose() {
    this.unsubscribe()
    this.listeners.clear()
  }

  plan() {
    const plan = []
    for (const [field, staged] of this.staged) {
      const spec = this.spec(field)
      if (staged.clear) {
        if (this.stored(field)) plan.push({ field, op: { op: 'unset', path: [field] } })
        continue
      }
      if (staged.text === spec.format(this.sectionValue(field))) continue
      const write = spec.parse(staged.text)
      if (write === undefined) plan.push({ field })
      else if (write.kind === 'clear') plan.push({ field, op: { op: 'unset', path: [field] } })
      else plan.push({ field, op: { op: 'set', path: [field], value: write.value } })
    }
    return plan
  }

  stage(field, edit) {
    this.baseline ??= this.scope.getSnapshot()
    this.staged.set(field, edit)
    this.failed = false
    this.error = null
    this.publish()
  }

  spec(field) {
    const spec = this.specs.get(field)
    if (spec === undefined) throw new Error(`plugin card has no field ${field}`)
    return spec
  }

  snapshotOf() {
    return this.scope.getSnapshot()
  }

  sectionValue(field) {
    return this.snapshotOf().value?.[field]
  }

  userLayer() {
    return this.snapshotOf().user
  }

  stored(field) {
    const user = this.userLayer()
    return user !== undefined && Object.hasOwn(user, field)
  }

  /** Notify the bound selector hook after plugin-owned state changed. */
  publish() {
    for (const listener of this.listeners) listener()
  }
}
