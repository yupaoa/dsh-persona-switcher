/**
 * dsh-persona-switcher — mid-session persona switching for DeepSeek Harness.
 *
 * The minimal role switch: only the model's persona (identity + speaking
 * style) changes. Tools, skills, model routing, runtime context and the
 * session's own plugin composition are NEVER part of a role here — a role file
 * carries just `id` / `name` / `description` and the persona prose, and nothing
 * else is touched when it is applied.
 *
 * One role = one markdown file under the role library. At load time this row
 * scans that library and keeps the parsed roles in memory; nothing is
 * registered with the agent-preset registry, so roles never appear in the
 * harness's preset picker next to real compositions.
 *
 * Applying a role registers a prompt section of this plugin's own —
 * `persona-switcher:persona`, placed right after the deployment persona prefix
 * — through *that agent's* context. The section is scoped to that one agent, so
 * the model reads the role's prose while every other prompt input, tool,
 * command, skill and model route stays exactly as it was, and the deployment's
 * own persona prefix (`You are a coding agent powered by the {{model}} model.`)
 * is left untouched: switching a role adds prose beside that line, never
 * instead of it. `/role none` therefore leaves an empty persona, not an empty
 * identity.
 *
 * The previous implementation asked the agent-preset registry to `recompose()`
 * the session instead, which rebinds the agent's whole plugin composition: the
 * agent-plane tool set and command set were replaced along with the identity
 * (measured while switching: 33 model-facing tools and 10 commands became 7 and
 * 7, losing `/compact`, `/goal` and `/plan`). Recomposition is therefore not
 * merely unnecessary here, it is the defect this plugin exists to avoid.
 * `lib/persona-binding.js` owns the scoped-section route, and `npm run verify`
 * refuses a recompose call reappearing in this file.
 *
 * The old persona does not linger in the prompt: the prompt registry assembles
 * per model step and emits `system-prompt/change`, so the superseded persona
 * text is replaced in the next request's system prompt rather than accumulating
 * beside it. That alone does not move the model off the old voice, because its
 * own earlier turns keep demonstrating it, so `announceRoleChange` (on by
 * default) also injects a short in-band notice naming both sides.
 *
 * The only diagnostic surface is the `role_probe` tool (skiable with
 * `exposeTool: false`). It reports the session's system-prompt nodes, the
 * current role binding and the last request header's tool list, and can execute
 * a `/role` command line through the real command pipeline so headless/one-shot
 * runs can exercise the command surface that the Web UI normally drives.
 *
 * @module dsh-persona-switcher
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute as isAbsolutePath, join, relative as relativePath, resolve } from 'node:path'
import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { createPersonaBindings } from './persona-binding.js'
import { NO_ROLE, createSessionState, planRestore } from './session-state.js'
import { createBlankProbe } from './session-blank.js'
import { writeFileAtomic } from './atomic-file.js'

/** Cordis plugin name. */
export const name = 'persona-switcher'
/** Load after the surfaces this row drives. `settings` and `agentPresets` are
 * read opportunistically with `ctx.get`, so they are not injections — a surface
 * without them keeps every other feature. `agentPresets` is read for diagnostics
 * only: this plugin never registers a preset with it and never recomposes a
 * session through it, because recomposition replaces the agent's tools too. */
export const inject = ['commands', 'systemPrompt', 'tools']

/** Runtime schema for the row. */
export const Config = z.object({
  rolesDir: z.string().default(''),
  /** Role bound to sessions that start without an explicit role. Volatile: the
   * settings page edits it at runtime through the settings surface, so the
   * change applies without a redeploy and overrides the deployment value. */
  defaultRole: z.string().default('').volatile(),
  /** Whether to register the `role_probe` diagnostic tool. Volatile: the
   * settings page flips this at runtime through the settings surface, so the
   * change applies without a redeploy. */
  exposeTool: z.boolean().default(true).volatile(),
  /** Whether to inject a short in-band notice naming both sides of a role
   * change, so the model stops speaking in the superseded persona.
   *
   * On by default, because swapping the prompt is necessary but not sufficient.
   * Measured on a session that switched whale-girl -> amiya: the next step's
   * system prompt already carried only the new persona (zero occurrences of the
   * old persona prose), and the reply still came back in the old voice — the
   * transcript's own earlier assistant turns anchor the style harder than a
   * system prefix does. The notice is the in-band contradiction that resolves
   * that conflict in favour of the current role. Turn it off only where the
   * prompt swap alone is trusted and the extra message is unwanted weight. */
  announceRoleChange: z.boolean().default(true),
  /** URL prefix under which the role library API is served. */
  routePrefix: z.string().default('/persona-switcher'),
  /** Where the persona switcher entry is offered: both places, only the
   * Settings page, or only the Plugins page. Volatile: both client surfaces
   * follow the live value through the shared settings form, so the switch
   * re-mounts its slot entries without reloading this row. Never offers a
   * "nowhere" choice, so the page cannot lock itself out. */
  entryLocation: z.union([z.const('both'), z.const('settings'), z.const('plugins')]).default('both').volatile()
})

/** The section name carrying the role catalogue in the prompt. */
const NOTE_SECTION = 'persona-switcher:catalogue'
/** Section order: right after the deployment persona suffix (10200). */
const NOTE_ORDER = 10300
/** Source kind stamped on the injected role-change notice. */
const NOTICE_SOURCE = 'persona-switcher'
/** Largest mascot artwork accepted on upload, in decoded bytes. */
const MASCOT_MAX_BYTES = 1024 * 1024
/** Largest mascot upload body, in JSON bytes (base64 inflates by ~4/3). */
const MASCOT_MAX_BODY_BYTES = 2 * 1024 * 1024
/** Uploads per role, oldest pruned first. */
const MASCOT_MAX_VERSIONS = 3
/** Stamps come from `randomUUID().replace(/-/g, '').slice(0, 12)`. */
const MASCOT_STAMP = /^[0-9a-f]{12}$/

/** Artwork narrower or shorter than this is not artwork. */
const MASCOT_MIN_EDGE = 8
/** Artwork larger than this on either edge is refused, keeping layout sane. */
const MASCOT_MAX_EDGE = 4096
/** A role persona is prompt text; past this it is a payload, not a description. */
const ROLE_PERSONA_MAX_CHARS = 16000
/** Media type by file extension, for the bytes this plugin writes itself. */
const MASCOT_TYPES = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['webp', 'image/webp']
])

/**
 * Resolve the DSH home directory.
 * @returns an absolute directory path.
 */
function dshHome() {
  // `??` only guards null/undefined: an empty DSH_HOME would sail through and make
  // every path relative to the process's working directory, scattering
  // `persona-switcher/` inside the app install. A blank value means "not set".
  const configured = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  return configured === '' ? join(homedir(), '.dsh') : configured
}

/**
 * Resolve the role library directory.
 * @param config - the resolved row configuration.
 * @returns an absolute directory path.
 */
function resolveRolesDir(config) {
  if (typeof config.rolesDir === 'string' && config.rolesDir.trim() !== '') return config.rolesDir.trim()
  return join(dshHome(), 'roles')
}

/**
 * Resolve the durable session-state file.
 *
 * It lives beside the library rather than inside it, so scanning the library
 * never has to skip a file that is not a role.
 * @returns an absolute file path.
 */
function resolveStateFile() {
  return join(dshHome(), 'persona-switcher', 'sessions.json')
}

/**
 * Resolve the mascot artwork directory.
 *
 * It lives inside this plugin's own data directory, beside the session memory,
 * and deliberately NOT inside the role library: `scanRoles` treats every entry
 * of that directory as a candidate role file, so artwork stored there would be
 * scanned on every catalogue refresh. One role keeps at most a few files —
 * `<roleId>-<stamp>.<ext>`, pruned oldest first — and `mascot-map.json` names
 * the newest one per role.
 *
 * @returns an absolute directory path.
 */
function resolveMascotDir() {
  return join(dshHome(), 'persona-switcher', 'mascot')
}

/**
 * Resolve the role -> artwork map file.
 * @returns an absolute file path.
 */
function resolveMascotMapFile() {
  return join(dshHome(), 'persona-switcher', 'mascot-map.json')
}

/**
 * Is this string usable as ONE path segment?
 *
 * Role ids and stored file names both travel into `join(...)`, and both can
 * originate from a file a person can edit or from a request. A separator or a
 * parent reference must never get that far: `id: ../..` in a stray role file
 * once reached a `rm(..., { recursive: true })` aimed at the role library.
 *
 * @param value - the candidate segment.
 * @returns true when it is safe to join onto a directory.
 */
function isSafeSegment(value) {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (trimmed === '' || trimmed !== value) return false
  if (trimmed.includes('/') || trimmed.includes('\\')) return false
  if (trimmed === '.' || trimmed === '..') return false
  if (trimmed.includes('..')) return false
  // A Windows drive-relative or stream name is not a single segment either.
  if (trimmed.includes(':')) return false
  if (/[\u0000-\u001f]/.test(trimmed)) return false
  return true
}

/**
 * Resolve a path inside a directory, refusing anything that escapes it.
 *
 * The string checks above are the first line; this is the second, so the guard
 * survives any future change that starts decoding a request path earlier.
 *
 * @param base - the directory the path must stay inside.
 * @param segment - the single segment to resolve.
 * @returns the absolute path, or undefined when it would leave `base`.
 */
function resolveInside(base, segment) {
  if (!isSafeSegment(segment)) return undefined
  const root = resolve(base)
  const target = resolve(root, segment)
  const relative = relativePath(root, target)
  if (relative === '' || relative.startsWith('..') || isAbsolutePath(relative)) return undefined
  return target
}

/**
 * Module-level warning sink.
 *
 * `mascotEntryOf` runs while the map is being read, which happens from inside
 * `apply` but OUTSIDE its scope — the row's own `logger` binding does not reach a
 * top-level function. Reporting a dropped map entry needs a sink that does.
 */
let mascotLogger = console

/**
 * Read one mascot artwork entry from a parsed map.
 * @param map - the parsed map file.
 * @param id - the role id.
 * @returns the entry, or undefined when this role has no usable one.
 */
function mascotEntryOf(map, id) {
  if (typeof map !== 'object' || map === null) return undefined
  if (!isSafeSegment(id)) return undefined
  const entry = map[id]
  if (typeof entry !== 'object' || entry === null) return undefined
  const image = typeof entry.image === 'string' ? entry.image.trim() : ''
  if (image === '') return undefined
  // The map is a file on disk, so it is not trusted more than the request body:
  // every accepted name is one this plugin wrote (a single path segment), so a
  // separator or a parent reference means the file was edited by hand and the
  // entry is dropped rather than resolved against the artwork directory.
  if (!isSafeSegment(image)) return undefined
  // `image` is copied rather than handed out by reference: the map is held in
  // memory and every reply is built from it, so a caller that mutated what it
  // received — a route assembling a response, say — would silently change the
  // map for every later request in the same process.
  //
  // The box is normalized here, at the one place a map entry becomes a value the
  // rest of the plugin uses. A hand-edited `"box": "9999x9999"` (or `"0008x8"`,
  // which the pattern accepts) would otherwise be dropped silently further down
  // and read as "this role has no artwork" — indistinguishable from a missing
  // file, which is exactly the kind of edit that must not look ignored.
  const box = mascotBoxText(entry.box)
  if (box === undefined) {
    mascotLogger.warn(
      `[persona-switcher] mascot-map.json entry "${id}" has unusable box ${JSON.stringify(entry.box)}; ` +
        `expected WxH within ${MASCOT_MIN_EDGE}..${MASCOT_MAX_EDGE} — that role shows no mascot`
    )
    return undefined
  }
  return { image, box }
}

/**
 * Normalize one `WxH` box string.
 * @param box - the candidate value.
 * @returns the canonical `WxH` text, or undefined when unusable.
 */
function mascotBoxText(box) {
  if (typeof box !== 'string') return undefined
  const match = /^(\d{1,4})x(\d{1,4})$/.exec(box.trim())
  if (match === null) return undefined
  const width = Number(match[1])
  const height = Number(match[2])
  if (width < MASCOT_MIN_EDGE || height < MASCOT_MIN_EDGE) return undefined
  if (width > MASCOT_MAX_EDGE || height > MASCOT_MAX_EDGE) return undefined
  return `${width}x${height}`
}

/**
 * The artwork bound to one role, or null.
 *
 * This is the single source of truth for "does this role have a mascot": the
 * settings-page thumbnail and the on-screen mascot both read it, so the two can
 * never disagree. An entry whose box is missing or malformed counts as unbound
 * rather than as a mascot of unknown size — the same rule the client applies,
 * decided here once.
 *
 * @param map - the parsed map file.
 * @param id - the role id.
 * @returns `{ image, box }` with a usable route URL, or null.
 */
function mascotArtOf(map, id) {
  const entry = mascotEntryOf(map, id)
  if (entry === undefined) return null
  return { image: mascotUrlOf(entry.image), box: entry.box }
}

/**
 * Build the URL one artwork file is served under.
 *
 * The file name is a path segment of its own rather than an argument of
 * `/mascot`, because that route's `role` query answers a different question.
 * Keeping them apart means the read path has exactly one shape to match and no
 * route can be reached by accident.
 *
 * The prefix is the one the routes were actually MOUNTED under, never a literal:
 * `routePrefix` is configuration, and a build that answered `mascot.image` with
 * a hardcoded `/persona-switcher/...` served every thumbnail as a 404 the moment
 * anybody changed it.
 *
 * @param file - the stored file name (already validated).
 * @returns the URL path, relative to the deployment origin.
 */
function mascotUrlOf(file) {
  return `${routePrefixOf()}mascot-file/${file}`
}

/** The mounted route prefix, normalized to `/<name>` with no trailing slash. */
let mountedPrefix = '/persona-switcher'

/**
 * Normalize a configured route prefix, or reject it.
 *
 * An empty or `/` prefix is refused rather than trimmed to nothing. The Host's
 * webserver matches a prefix route with `pathname.startsWith(prefix + '/')`, so
 * an empty prefix makes this plugin's handler run for EVERY request the app does
 * not otherwise claim — every asset, every SPA route — answering 404 JSON and
 * shadowing the app's own fallback. One bad config value must not be able to do
 * that, so an unusable prefix means "mount nothing" and a warning.
 *
 * @param raw - the configured prefix.
 * @returns the normalized prefix, or undefined when it must not be mounted.
 */
function normalizeRoutePrefix(raw) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (text === '') return undefined
  const withSlash = text.startsWith('/') ? text : `/${text}`
  const trimmed = withSlash.replace(/\/+$/, '')
  // `/` alone trims to '', which is the empty-prefix case above.
  if (trimmed === '') return undefined
  // One segment: the plugin owns a namespace, not a subtree of the app.
  if (trimmed.slice(1).includes('/')) return undefined
  return trimmed
}

/** The mounted prefix with its trailing slash, for building URLs. */
function routePrefixOf() {
  return `${mountedPrefix}/`
}

/**
 * Identify the media type of image bytes by their magic number.
 *
 * The upload's own `data:` prefix is not trusted on its own: the type is taken
 * from the bytes, so a file whose extension says `png` while its content says
 * otherwise is still stored and served as what it actually is.
 *
 * @param bytes - the decoded upload.
 * @returns the media type and extension, or undefined when it is not an image
 * this plugin accepts.
 */
function mascotImageOf(bytes) {
  if (bytes.length < 12) return undefined
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { type: 'image/png', ext: 'png' }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { type: 'image/jpeg', ext: 'jpg' }
  }
  if (
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return { type: 'image/webp', ext: 'webp' }
  }
  return undefined
}

/**
 * Decode one `data:image/...;base64,...` upload.
 * @param value - the request field.
 * @returns the bytes and their identified type, or undefined when unusable.
 */
function decodeMascotUpload(value) {
  if (typeof value !== 'string') return undefined
  const match = /^data:([\w.+-]+\/[\w.+-]+)?;base64,([A-Za-z0-9+/=]+)$/.exec(value)
  if (match === null) return undefined
  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length === 0 || bytes.length > MASCOT_MAX_BYTES) return undefined
  const image = mascotImageOf(bytes)
  if (image === undefined) return undefined
  return { bytes, type: image.type, ext: image.ext }
}

/**
 * Is this artwork file name one of that role's?
 *
 * The whole name is checked, not a prefix. Prefixes collide: an id of `amiya`
 * prefixes both `amiya-<stamp>.png` and `amiya-x-<stamp>.png`, so pruning one
 * role would take the other role's picture with it and leave that role's map
 * entry pointing at a file nobody can read.
 *
 * @param name - one entry of the artwork directory.
 * @param prefix - `${roleId}-`.
 * @returns true when the name belongs to that role alone.
 */
function isOwnArtworkFile(name, prefix) {
  if (!name.startsWith(prefix)) return false
  const rest = name.slice(prefix.length)
  const dot = rest.lastIndexOf('.')
  if (dot <= 0) return false
  const ext = rest.slice(dot + 1).toLowerCase()
  return MASCOT_STAMP.test(rest.slice(0, dot)) && MASCOT_TYPES.has(ext)
}

/**
 * Delete the artwork files of one role, keeping at most `keep` of the newest.
 *
 * Uploads never overwrite: each one writes a new stamped file, so the browser
 * can cache artwork by URL forever. That leaves the previous files behind, and
 * they are removed here — newest first — so one role costs a bounded amount of
 * disk instead of growing with every re-import.
 *
 * @param id - the role id.
 * @param keep - how many files to keep, newest first.
 * @param bound - one file name that must survive, or ''.
 */
async function pruneMascotFiles(id, keep, bound = '') {
  // The match below decides what gets DELETED, so the id must be one segment: an
  // id of `..` would match every `..-*.png` in the artwork directory, and a
  // separator would reach outside it. Both are reachable from a hand-written role
  // file, so this is a guard, not a formality.
  const prefix = `${id}-`
  if (!isSafeSegment(id) || !isSafeSegment(prefix)) return
  let entries
  try {
    entries = await readdir(resolveMascotDir(), { withFileTypes: true })
  } catch {
    return
  }
  const mine = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (!isOwnArtworkFile(entry.name, prefix)) continue
    const target = resolveInside(resolveMascotDir(), entry.name)
    if (target === undefined) continue
    const info = await stat(target).catch(() => undefined)
    if (info === undefined) continue
    mine.push({ name: entry.name, at: info.mtimeMs, path: target })
  }
  mine.sort((a, b) => b.at - a.at)
  const doomed = []
  let kept = bound === '' ? 0 : 1
  for (const file of mine) {
    if (file.name === bound) continue
    if (kept < keep) {
      kept += 1
      continue
    }
    doomed.push(file.path)
  }
  for (const target of doomed) {
    await rm(target, { force: true })
  }
}

/**
 * Validate one role id for creation.
 * @param id - the proposed id.
 * @returns an error message, or undefined when the id is usable.
 */
/** Words `/role` reads as commands; a role cannot be named after one. */
const RESERVED_ROLE_IDS = new Set(['none', 'off', 'list', 'default'])

function validateRoleId(id) {
  if (typeof id !== 'string' || id.trim() === '') return 'the role id must not be empty'
  const value = id.trim()
  if (!/^[a-z0-9][a-z0-9-]*$/.test(value)) {
    return 'the role id must be lowercase letters, digits, and dashes, starting with a letter or digit'
  }
  if (value.length > 64) return 'at most 64 characters'
  // `/role <verb>` reads these words as commands before it ever consults the
  // library, so a role wearing one of them is visible in the picker and can never
  // be selected. Refusing the name is kinder than shipping a dead row.
  if (RESERVED_ROLE_IDS.has(value)) {
    return `"${value}" is a /role command word (${[...RESERVED_ROLE_IDS].join(', ')}); choose another id`
  }
  return undefined
}

/**
 * Locate the on-disk role paths for one id.
 *
 * Mirrors the reader in `scanRoles`: a directory entry with a `ROLE.md` wins
 * over a flat `<id>.md` file. Updates write back to the file the scanner read
 * from; only a brand-new role uses the bundle directory form.
 *
 * @param dir - the role library directory.
 * @param id - the role id.
 * @returns the candidate paths.
 */
function rolePaths(dir, id) {
  const bundleDir = join(dir, id)
  return {
    bundleDir,
    bundleFile: join(bundleDir, 'ROLE.md'),
    flatFile: join(dir, `${id}.md`)
  }
}

/**
 * Serialize one role back to its markdown file text.
 * @param role - the parsed role.
 * @returns the file text.
 */
function serializeRole(role) {
  return [
    '---',
    `id: ${formatScalar(role.id)}`,
    `name: ${formatScalar(role.name)}`,
    `description: ${formatScalar(role.description)}`,
    '---',
    '',
    role.persona,
    ''
  ].join('\n')
}

/**
 * Render one frontmatter value so `scalar()` reads back exactly what went in.
 *
 * Frontmatter here is one value per line, so a newline in a name used to split
 * the entry in two — and a name containing `---` closed the block early, turning
 * the rest of the name into the persona body. Values that a line cannot hold (or
 * that start with a quote, which `scalar()` strips) are emitted as JSON strings;
 * that is valid YAML double-quoting as well, so a hand editor sees something it
 * would have written itself.
 *
 * @param value - the string to render.
 * @returns the frontmatter value.
 */
function formatScalar(value) {
  if (value === '') return ''
  const multiline = /[\r\n]/.test(value)
  const quoted = /^["']/.test(value)
  const padded = value !== value.trim()
  return multiline || quoted || padded ? JSON.stringify(value) : value
}

/**
 * Split one role file into its YAML-ish frontmatter lines and its body.
 * @param text - the raw file text.
 * @returns the frontmatter block (empty when absent) and the body.
 */
function splitFrontmatter(text) {
  const normalized = text.replace(/^\uFEFF/, '')
  if (!normalized.startsWith('---')) return { front: '', body: normalized }
  const end = normalized.indexOf('\n---', 3)
  if (end < 0) return { front: '', body: normalized }
  const after = normalized.indexOf('\n', end + 1)
  return {
    front: normalized.slice(3, end),
    body: after < 0 ? '' : normalized.slice(after + 1)
  }
}

/**
 * Read one scalar from a frontmatter block, unquoting it.
 * @param front - the frontmatter block.
 * @param key - the key to read.
 * @returns the trimmed value, or undefined when absent.
 */
function scalar(front, key) {
  const match = new RegExp(`^${key}\\s*:\\s*(.*)$`, 'm').exec(front)
  if (match === null) return undefined
  let value = match[1].trim()
  if (value === '') return ''
  // A JSON string is the shape `formatScalar` writes for values a frontmatter
  // line cannot hold (newlines, a leading quote). Parse it properly instead of
  // slicing the quotes off, which turned `"a\nb"` into `a\nb` — a literal
  // backslash-n — and lost the newline the file was written to preserve.
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      const parsed = JSON.parse(value)
      if (typeof parsed === 'string') return parsed
    } catch {
      // Not JSON: fall through to the plain quote strip below.
    }
  }
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1)
  }
  return value
}

/**
 * Parse one role file.
 *
 * Only identity fields are read. Anything the full agent-switching plugin
 * understands (`tools`, `denyTools`, `skillsDir`, `includeRuntimeContext`,
 * `model`) is ignored on purpose: this plugin never restricts capabilities.
 *
 * @param text - the raw file text.
 * @param fallbackId - the id derived from the file name.
 * @returns the parsed role, or undefined when it carries no persona prose.
 */
function parseRole(text, fallbackId) {
  const { front, body } = splitFrontmatter(text)
  const persona = body.trim()
  if (persona === '') return undefined
  const id = (scalar(front, 'id') ?? fallbackId).trim()
  if (id === '') return undefined
  return {
    id,
    name: (scalar(front, 'name') ?? id).trim(),
    description: (scalar(front, 'description') ?? '').trim(),
    persona
  }
}

/**
 * Scan the role library.
 * @param dir - the role library directory.
 * @returns the parsed roles in stable id order, plus any warnings.
 */
async function scanRoles(dir) {
  const warnings = []
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (error) {
    return {
      roles: [],
      warnings: [`role library ${dir} is unreadable: ${error?.message ?? String(error)}`],
      sources: new Map(),
      allSources: new Map(),
      unreadable: 0
    }
  }
  /** Every parsed role with the file it came from, duplicates included. */
  const candidates = []
  /**
   * Entries that are on disk but produced no role.
   *
   * Counted, not just warned about: the artwork reaper decides "this role is
   * gone" from a scan, and an entry that merely could not be read is not gone.
   * Callers use this to stay conservative.
   */
  let unreadable = 0
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    let file
    let fallbackId
    if (entry.isDirectory()) {
      file = join(dir, entry.name, 'ROLE.md')
      fallbackId = entry.name
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      file = join(dir, entry.name)
      fallbackId = entry.name.replace(/\.md$/i, '')
    } else {
      continue
    }
    let text
    try {
      text = await readFile(file, 'utf8')
    } catch (error) {
      unreadable += 1
      if (entry.isDirectory()) {
        // A directory with no readable ROLE.md is a role that could not be read,
        // not a role that was deleted. Saying so is the difference between a
        // diagnosable typo and a role that silently vanishes from the page.
        warnings.push(`role directory ${entry.name} has no readable ROLE.md: ${error?.message ?? String(error)}`)
        continue
      }
      warnings.push(`role file ${file} is unreadable: ${error?.message ?? String(error)}`)
      continue
    }
    const role = parseRole(text, fallbackId)
    if (role === undefined) {
      unreadable += 1
      warnings.push(`role file ${file} has no persona body and was skipped`)
      continue
    }
    candidates.push({ role, file })
  }
  const seen = new Set()
  const unique = []
  /** Role id -> the file of the winning (first) entry shown in the catalogue. */
  const sources = new Map()
  /** Role id -> every file that declared it, for a duplicate-aware delete. */
  const allSources = new Map()
  for (const { role, file } of candidates) {
    const files = allSources.get(role.id)
    if (files === undefined) allSources.set(role.id, [file])
    else files.push(file)
    if (seen.has(role.id)) {
      warnings.push(`duplicate role id "${role.id}" was skipped`)
      continue
    }
    seen.add(role.id)
    unique.push(role)
    sources.set(role.id, file)
  }
  return {
    roles: unique,
    warnings,
    sources,
    allSources,
    unreadable
  }
}

/**
 * Build the explicit role-change notice.
 *
 * DSH's model route reports `systemPromptUpdate: 'in-history'`, so a changed
 * persona is appended as a second system node instead of replacing the first
 * one: the model keeps reading the superseded persona. This notice is the
 * compensating signal — it names both sides of the change so the model can
 * resolve the conflict in favour of the current role.
 *
 * Either side may be the deployment persona (`null`), which is a real state
 * rather than a gap: `/role none` dismisses a role on purpose. That direction
 * needs the notice at least as much as a role-to-role switch does, because the
 * conversation's own earlier replies keep demonstrating the discarded persona.
 *
 * @param from - the role id that was in force, or null for the deployment persona.
 * @param to - the role id now in force, or null for the deployment persona.
 * @returns the notice text, or '' when the persona did not actually change.
 */
function formatNotice(from, to) {
  if (from === to) return ''
  const closing = 'Your next reply already belongs to the persona named here, not to the discarded one.'
  if (to === null) {
    return [
      '<system-reminder>',
      `Role change: this session switched from role "${from}" back to the deployment persona — no role is bound to it any more.`,
      '',
      `The persona, the tone and the verbal habits of role "${from}" are superseded and no longer apply.`,
      'Do not keep imitating the earlier replies of this conversation: they were written as that role, and they are not a style guide.',
      closing,
      '</system-reminder>'
    ].join('\n')
  }
  if (from === null) {
    return [
      '<system-reminder>',
      `Role change: this session switched from the deployment persona to role "${to}".`,
      '',
      'The persona and speaking style in force until now are superseded and no longer apply.',
      'Whatever the earlier system text in this conversation said about your identity, follow the current role.',
      closing,
      '</system-reminder>'
    ].join('\n')
  }
  return [
    '<system-reminder>',
    `Role change: this session switched from role "${from}" to role "${to}".`,
    '',
    "The previous role's persona and speaking style are superseded and no longer apply.",
    'Whatever the earlier system text in this conversation said about your identity, follow the current role.',
    closing,
    '</system-reminder>'
  ].join('\n')
}

/**
 * Register the role library and the prompt catalogue.
 * @param ctx - the row's context (host plane).
 * @param config - the resolved row configuration.
 */
export function apply(ctx, config) {  const dir = resolveRolesDir(config)
  const logger = ctx.logger ?? console
  // Point the module-level sink at this row's logger, so a map entry dropped
  // during the load below is reported through the same channel as everything else.
  mascotLogger = logger
  /** The settings entry id this row's volatile configuration lives under. */
  const configKey = (ctx.fiber?.entry?.id ?? 'persona-switcher').replace(/^include:/, '')
  /**
   * Read the volatile `exposeTool` flag.
   *
   * The host renders `config.exposeTool` as a `Volatile` wrapper when the
   * settings surface is present; without one the schema falls back to a plain
   * boolean. Both shapes are handled.
   */
  const exposeToolOn = () => {
    const value = config.exposeTool
    return typeof value?.get === 'function' ? (value.get() ?? true) : (value ?? true)
  }
  /**
   * Read the volatile `defaultRole` value.
   *
   * The host renders `config.defaultRole` as a `Volatile` wrapper when the
   * settings surface is present; without one the schema falls back to a plain
   * string. Both shapes are handled.
   */
  const defaultRoleOn = () => {
    const value = config.defaultRole
    return typeof value?.get === 'function' ? (value.get() ?? '') : (value ?? '')
  }
  /** Read the volatile settings entry when the host exposes one. */
  const settings = () => ctx.get('settings')
  /** Live roles, in library order. */
  let catalogue = []
  /**
   * Role id -> the file the last scan read that role from.
   *
   * A role does not have to live at `<dir>/<id>`: its front matter may declare an
   * id that differs from its folder name. Anything that removes a role therefore
   * has to delete the path the scanner used, not one rebuilt from the id.
   */
  let roleSources = new Map()
  /** Role id -> every file that declared it in the last scan (duplicates included). */
  let allRoleSources = new Map()
  /**
   * What the last scan had to skip, in the words it used to log them.
   *
   * `GET /roles` has always carried a `warnings` array; it used to be hard-coded
   * empty, so a duplicate id or a body-less role file was reported to the log and
   * to nobody else. The client shows these instead of pretending the library is
   * clean.
   */
  let libraryWarnings = []
  /** Session id -> a role-change notice awaiting the next model step. */
  const pendingNotices = new Map()

  /**
   * Live per-session role bindings.
   *
   * The deployment persona stays in the harness's global prompt registry, so
   * "no binding" is a real state rather than a gap: a session that was never
   * switched, one switched back with `/role none`, and one whose agent scope
   * has ended all read as unbound here, which is exactly what the roster of a
   * deployment with no `defaultRole` should show.
   */
  const bindings = createPersonaBindings({ warn: (message) => logger.warn(message) })
  // Agent scopes outlive a plugin unload. Each persona section is owned by its
  // agent.ctx effect above, and this plugin-owned effect withdraws the same
  // sections when the row itself is unloaded or hot-reloaded.
  ctx.effect(() => () => {
    bindings.disposeAll()
    pendingNotices.clear()
  }, 'persona-switcher: session-bindings')

  /**
   * Durable memory of per-session role choices.
   *
   * A binding lives in one agent scope, and the harness tears that scope down
   * with the agent: without this file a DSH restart would silently drop every
   * switch. The choice is recorded on every switch and re-applied on the
   * session's next model step, which is what makes a persona survive a restart.
   */
  const state = createSessionState({
    file: resolveStateFile(),
    warn: (message) => logger.warn(`[persona-switcher] ${message}`)
  })
  /** Resolves once the memory has been read; the restore step awaits it. */
  const stateReady = state.load().catch((error) => {
    logger.warn(`[persona-switcher] session state could not be read: ${String(error)}`)
  })

  /**
   * Ask the session store on disk whether a session has ever been spoken in.
   *
   * The memory alone cannot answer it: an empty session may carry a role an older
   * build wrote when the session appeared, and no event fires for a conversation
   * that is merely being displayed. See `session-blank.js`.
   */
  const isBlankOnDisk = createBlankProbe({ root: join(dshHome(), 'sessions') })

  /**
   * Role id -> artwork, as last read from `mascot-map.json`.
   *
   * Held in memory like the role catalogue: the file is read once at load and
   * rewritten whenever an upload or a clear changes it, so serving artwork
   * never touches the map file.
   */
  let mascotMap = {}

  /**
   * A counter for "something the mascot cares about has changed".
   *
   * The browser cannot be TOLD about a change: `/role` rebinding a session
   * happens inside this process and nothing is broadcast to the web client, so
   * the on-screen mascot has no signal to listen for. Polling is therefore the
   * only option — and polling `GET /session` on a short cycle would drag the
   * role's full prose along every time. This counter is what makes a fast poll
   * cheap: the browser asks for one number, and only fetches the role when the
   * number moves.
   *
   * Bumped in exactly two places, the two things the mascot draws from: a
   * session's role binding, and the artwork map.
   */
  let revision = 1
  const bumpRevision = () => {
    revision += 1
  }

  /**
   * One serial queue for every artwork-map read-modify-write.
   *
   * Upload, clear, orphan reaping and the GET /roles reload all touch the same
   * table (and its file). A serial chain used to order only the writes, while
   * the reload overwrote memory directly and a writer serialized whatever the
   * live table happened to be when its turn came — so a reload during an upload
   * could make the upload's queued write persist the OLD table, losing the new
   * entry from memory and disk while still answering 200.
   */
  let mapWrite = Promise.resolve()
  const enqueueMap = (task) => {
    const attempt = mapWrite.then(task)
    // One failed write must not disable the map for the rest of the run: the
    // tail absorbs the rejection, the caller still receives it.
    mapWrite = attempt.then(() => undefined, () => undefined)
    return attempt
  }

  /** Write a complete table atomically, then publish it in memory. */
  const commitMascotMap = async (next) => {
    const file = resolveMascotMapFile()
    await mkdir(dirname(file), { recursive: true })
    await writeFileAtomic(file, `${JSON.stringify(next, null, 2)}\n`)
    // Importing or clearing artwork changes what the mascot draws.
    mascotMap = next
    bumpRevision()
  }

  /**
   * Read the artwork map from disk, inside the same queue as the writers.
   *
   * A missing file is the normal state — no role has a mascot yet — so it is
   * not a warning. A malformed one is reported and treated as empty, which
   * hides every mascot until the next successful upload rather than failing a
   * request.
   */
  const reloadMascotMap = () =>
    enqueueMap(async () => {
      const file = resolveMascotMapFile()
      const previous = mascotMap
      let text
      try {
        text = await readFile(file, 'utf8')
      } catch (error) {
        // A map that cannot be read is NOT a map that says "nothing is bound". The
        // file is either missing because a replacement was interrupted or because
        // someone deleted it — and either way the artwork it named is still on
        // disk. Clearing the in-memory table here is what turned one failed write
        // into "every role lost its mascot", so a non-empty table wins: keep it,
        // and let the next write rebuild the file.
        if (JSON.stringify(previous) !== '{}') {
          logger.warn(
            `[persona-switcher] mascot map ${file} is unreadable (${error?.code ?? String(error)}); ` +
              'keeping the entries already in memory'
          )
          return false
        }
        if (error?.code !== 'ENOENT') {
          logger.warn(`[persona-switcher] mascot map ${file} is unreadable: ${String(error)}`)
        }
        mascotMap = {}
        return false
      }
      let next
      try {
        const parsed = JSON.parse(text)
        next = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : {}
      } catch (error) {
        logger.warn(`[persona-switcher] mascot map ${file} is not JSON: ${String(error)}`)
        next = {}
      }
      mascotMap = next
      // "Did the value change" is answered by comparing content, not a timestamp:
      // file timestamps are coarse enough to hide an edit made in the same
      // millisecond as the read — "I changed the file and nothing happened", the
      // one failure this file must not have.
      return JSON.stringify(previous) !== JSON.stringify(next)
    })

  /** The artwork bound to one role, or null. Single source of truth. */
  const mascotFor = (id) => mascotArtOf(mascotMap, id)

  /** Resolves once the artwork map has been read. */
  const mascotReady = reloadMascotMap()

  /**
   * Drop artwork whose role is gone.
   *
   * Roles disappear without going through this plugin too — a hand-removed
   * directory, a restored backup — and the map would then name a picture nobody
   * can ever reach. That is not merely wasted disk: artwork is keyed by role id
   * and ids are recycled, so a stale entry is exactly the picture the NEXT role
   * under that id inherits. `DELETE /role` lands here as well, because that
   * route rescans through `sync()` right after it removes the role's files.
   *
   * @param knownIds - the ids the scan that just finished found.
   * @param unreadable - how many library entries existed but produced no role.
   */
  const reapOrphanArtwork = async (knownIds, unreadable = 0) => {
    // A missing or unreadable library directory would make every id look gone,
    // and this function deletes files — refuse to act on that reading.
    const info = await stat(dir).catch(() => undefined)
    if (info?.isDirectory() !== true) return
    // Same argument one level down: an entry that exists but could not be read
    // (a hand edit mid-save, a role in a folder whose name differs from its id)
    // is skipped by the scan while its files sit on disk. Reaping on that scan
    // would delete the artwork of a role that is still there.
    if (unreadable > 0) {
      logger.warn(
        `[persona-switcher] ${unreadable} library entr${unreadable === 1 ? 'y' : 'ies'} could not be read; ` +
          'skipping the artwork sweep so a live role never loses its picture'
      )
      return
    }
    await mascotReady
    const orphans = await enqueueMap(async () => {
      const known = new Set(knownIds)
      const found = []
      for (const id of Object.keys(mascotMap)) {
        if (known.has(id) || !isSafeSegment(id)) continue
        // "The scan did not find it" is not the same as "it is gone": a role file
        // that is mid-write, or one whose front matter a person just broke with a
        // typo, is skipped by the scan and still sits on disk. Deleting its artwork
        // here would turn a fixable typo into permanent, silent loss — so the files
        // themselves have to be absent for the id to count as deleted.
        const paths = rolePaths(dir, id)
        let onDisk = false
        for (const path of [paths.bundleDir, paths.bundleFile, paths.flatFile]) {
          if (await stat(path).then(() => true, () => false)) {
            onDisk = true
            break
          }
        }
        if (!onDisk) found.push(id)
      }
      if (found.length === 0) return []
      const next = { ...mascotMap }
      for (const id of found) delete next[id]
      try {
        await commitMascotMap(next)
      } catch (error) {
        // Keep both the table and the files in that case: committing memory
        // while the file still names the entries (or pruning files while the
        // table still points at them) leaves the two disagreeing.
        logger.warn(
          `[persona-switcher] artwork map not persisted after reaping ${found.join(', ')}: ` +
            `${error?.message ?? String(error)}`
        )
        return []
      }
      return found
    })
    if (orphans.length === 0) return
    for (const id of orphans) {
      try {
        await pruneMascotFiles(id, 0)
        logger.info(`[persona-switcher] removed the artwork of deleted role ${id}`)
      } catch (error) {
        logger.warn(`[persona-switcher] artwork of ${id} left on disk: ${error?.message ?? String(error)}`)
      }
    }
  }

  /**
   * Scan the role library and publish the parsed roles.
   * @returns the catalogue in library order.
   */
  const sync = async () => {
    const { roles, warnings, sources, allSources, unreadable } = await scanRoles(dir)
    for (const warning of warnings) logger.warn(`[persona-switcher] ${warning}`)
    catalogue = roles
    roleSources = sources
    allRoleSources = allSources
    libraryWarnings = warnings
    logger.info(
      `[persona-switcher] role library ${dir}: ${catalogue.length} role(s) — ` +
        `${catalogue.map((role) => role.id).join(', ') || '(none)'}`
    )
    // Artwork outlives nothing: it belongs to one role id, and an id free again
    // is a new role. Reaping here covers every path that removes a role,
    // including the ones this plugin never sees.
    await reapOrphanArtwork(catalogue.map((role) => role.id), unreadable)
    return catalogue
  }

  /** Roles are published by the first successful scan; see `roleFor`. */
  let libraryScanned = false
  /** Resolves once that first scan has settled, however it went. */
  let libraryReady = Promise.resolve()

  const findRole = (id) => catalogue.find((role) => role.id === id)

  /**
   * Look a role up, waiting out the initial scan when it is still running.
   *
   * The library is scanned asynchronously while the row loads, so for a moment
   * after start-up the catalogue is legitimately empty. A symptom of that — a
   * role that is on disk reported as unknown — is indistinguishable from a real
   * miss at the call site, and it was reachable in practice: an HTTP request that
   * arrives before the scan finishes is told "unknown role" for a role the
   * library holds. Reads paper over it by rescanning; the write routes have no
   * such step, so they wait for the first scan when it is still in flight.
   *
   * @param id - the role id.
   * @returns the role, or undefined when the library has no such role.
   */
  const roleFor = async (id) => {
    const first = findRole(id)
    if (first !== undefined || libraryScanned) return first
    await libraryReady
    return findRole(id)
  }

  /**
   * Whether anything sits at a path, without caring why it does not.
   *
   * @param path - the path to look at.
   * @returns true when the path exists.
   */
  const exists = async (path) => await stat(path).then(() => true, () => false)

  /**
   * Persist the default role for subsequently created sessions.
   *
   * The default is this row's own volatile `defaultRole` field under the
   * `configKey` settings entry, so the settings page edits the same value
   * through the official configuration-form surface. A surface without a
   * config editor keeps the deployment default instead.
   *
   * @param id - the role id to make default.
   * @returns a short human-readable outcome.
   */
  const persistDefault = async (id) => {
    const settings = ctx.get('settings')
    if (settings === undefined) return 'this deployment has no settings surface; default unchanged'
    try {
      await settings.update(configKey, { defaultRole: id }, undefined)
      return `default for new sessions set to "${id}"`
    } catch (error) {
      return `default unchanged (${error?.message ?? String(error)})`
    }
  }

  /**
   * Read a JSON request body.
   *
   * Two failure modes are answered, not dropped. An oversized body used to
   * `req.destroy()` on the spot, which threw away the 400 the route was about to
   * send — the client saw a reset and could not tell "too big" from "the host
   * died". The body is therefore drained instead (the socket has to stay open for
   * the response) and reported as `undefined`. And the parsed value must be an
   * object: `null` or an array used to reach the route and crash it into a 500,
   * which reports a client mistake as a host fault.
   *
   * @param req - the raw request.
   * @param limit - the byte ceiling; 1 MiB by default. Artwork uploads carry
   * base64 in a JSON field, so they raise it rather than switching to a
   * multipart parser this plugin has no other use for.
   * @returns the parsed body, or undefined when unreadable, oversized or not an object.
   */
  const readBody = (req, limit = 1024 * 1024) =>
    new Promise((resolve) => {
      const chunks = []
      let size = 0
      let settled = false
      const done = (value) => {
        if (settled) return
        settled = true
        resolve(value)
      }
      req.on('data', (chunk) => {
        if (settled) return
        size += chunk.length
        if (size > limit) {
          // Drop what was read and let the rest run into the sink: destroying the
          // request here would also destroy the socket the 400 has to be written to.
          chunks.length = 0
          req.resume()
          done(undefined)
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => {
        if (size > limit) return done(undefined)
        let parsed
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          return done(undefined)
        }
        done(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : undefined)
      })
      req.on('error', () => done(undefined))
    })

  /**
   * Send one JSON response.
   * @param res - the raw response.
   * @param status - the HTTP status code.
   * @param payload - the JSON payload.
   */
  const sendJson = (res, status, payload) => {
    if (res.writableEnded === true) return
    const body = JSON.stringify(payload)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(body)
  }

  /**
   * Handle one role-library API request.
   * @param req - the raw request.
   * @param res - the raw response.
   * @param url - the parsed request URL.
   * @param prefix - the registered route prefix.
   */
  const handleRequest = async (req, res, url, prefix) => {
    const pathname = url.pathname
    const tail = pathname.slice(prefix.length).replace(/^\/+|\/+$/g, '')
    const method = (req.method ?? 'GET').toUpperCase()

    if (tail === 'roles' && method === 'GET') {
      await sync()
      // The map is re-read on every catalogue request rather than compared by
      // timestamp: file timestamps are coarse enough that an edit made in the
      // same millisecond as the previous read goes unnoticed, and "I changed the
      // file and nothing happened" is the one failure this file must not have.
      // It is a few hundred bytes on the path that already rescans the library.
      // A reload that changed anything also moves the revision counter: the
      // browser hears about a hand edit through that counter and through nothing
      // else, so a silent reload would leave the edit in force on the host and
      // still invisible on screen.
      if (await reloadMascotMap()) bumpRevision()
      sendJson(res, 200, {
        ok: true,
        // Each row carries its artwork in the same response, so the browser
        // learns "who has a mascot, and how big is it" in one request instead of
        // probing every role. `null` is the whole contract: the client never
        // parses a file name or decides whether a box is usable by itself.
        roles: catalogue.map((role) => ({ ...role, mascot: mascotFor(role.id) })),
        warnings: libraryWarnings,
        // Sessions, not roles, carry a binding now; report how many are live so
        // the client can tell "role library loaded" from "role in force".
        sessionsWithRole: bindings.size
      })
      return
    }

    if (tail === 'role' && method === 'GET') {
      const id = url.searchParams.get('id') ?? ''
      // `roleFor`, not `findRole`: a read that lands while the first library
      // scan is still running must wait for it, or it reports a role that IS on
      // disk as unknown. Every other route taking a role id already did this.
      const role = await roleFor(id)
      if (role === undefined) {
        sendJson(res, 404, { ok: false, error: `unknown role "${id}"` })
        return
      }
      sendJson(res, 200, { ok: true, role })
      return
    }

    if (tail === 'role' && method === 'POST') {
      const body = await readBody(req)
      if (body === undefined) {
        sendJson(res, 400, { ok: false, error: 'invalid or oversized JSON body' })
        return
      }
      const id = typeof body.id === 'string' ? body.id.trim() : ''
      const invalid = validateRoleId(id)
      if (invalid !== undefined) {
        sendJson(res, 400, { ok: false, error: invalid })
        return
      }
      const name = typeof body.name === 'string' && body.name.trim() !== '' ? body.name.trim() : id
      const description = typeof body.description === 'string' ? body.description.trim() : ''
      const persona = typeof body.persona === 'string' ? body.persona.trim() : ''
      if (persona === '') {
        sendJson(res, 400, { ok: false, error: 'the role persona must not be empty' })
        return
      }
      if (persona.length > ROLE_PERSONA_MAX_CHARS) {
        sendJson(res, 400, {
          ok: false,
          error: `the role persona is too long (${persona.length} characters; the limit is ${ROLE_PERSONA_MAX_CHARS})`
        })
        return
      }
      // `createOnly` makes the library, not the form, the authority on a new id.
      // The settings page checks existence against the snapshot it loaded, so
      // without this a second tab — or any other client — silently overwrites a
      // role it never saw. The scan also catches a role whose front-matter id
      // lives in a differently named directory, which the derived paths miss.
      if (body.createOnly === true) {
        await sync()
        const paths = rolePaths(dir, id)
        const taken =
          findRole(id) !== undefined ||
          roleSources.has(id) ||
          (await exists(paths.bundleFile)) || (await exists(paths.bundleDir)) || (await exists(paths.flatFile))
        if (taken) {
          sendJson(res, 409, { ok: false, error: `the role "${id}" already exists` })
          return
        }
      }
      try {
        let targetFile
        if (body.createOnly !== true) {
          // Updating an existing role writes back to the exact file the
          // scanner read it from. Creating <dir>/<id>/ROLE.md beside a
          // differently named bundle would leave two files claiming this id.
          await sync()
          const source = roleSources.get(id)
          if (source !== undefined) targetFile = source
        }
        const derived = targetFile === undefined
        if (derived) targetFile = join(dir, id, 'ROLE.md')
        await mkdir(dirname(targetFile), { recursive: true })
        // Through the replacement helper like the state file: `writeFile` truncates
        // first, so a failure mid-write left a half-written ROLE.md that the next
        // scan reads as "a role with no body" — a role that silently vanished.
        await writeFileAtomic(targetFile, serializeRole({ id, name, description, persona }))
        if (derived) await rm(join(dir, `${id}.md`), { force: true })
        await sync()
        sendJson(res, 200, { ok: true, role: { id, name, description, persona } })
      } catch (error) {
        sendJson(res, 500, { ok: false, error: `write failed: ${error?.message ?? String(error)}` })
      }
      return
    }

    if (tail === 'role' && method === 'DELETE') {
      const id = url.searchParams.get('id') ?? ''
      const role = await roleFor(id)
      if (role === undefined) {
        sendJson(res, 404, { ok: false, error: `unknown role "${id}"` })
        return
      }
      // The catalogue is built from files a person can place by hand, and this
      // route DELETES RECURSIVELY. A role file declaring `id: ../..` would
      // otherwise aim that removal at the role library's parent. A catalogue id
      // is therefore re-validated here before it is ever joined onto a path.
      if (!isSafeSegment(id)) {
        logger.warn(`[persona-switcher] refusing to delete role ${JSON.stringify(id)}: unusable id`)
        sendJson(res, 400, { ok: false, error: 'that role id cannot be used as a path' })
        return
      }
      try {
        // Delete every scanned file that declared this id, not one rebuilt from
        // the id. The catalogue shows the first duplicate, while hidden
        // duplicates would resurface after a rescan; deleting the wrong one (or
        // an id-named path belonging to another role) is how a delete either
        // lied with a 409 or removed something the user never saw.
        const sources = [...(allRoleSources.get(id) ?? [])]
        const winner = roleSources.get(id)
        if (winner !== undefined && !sources.includes(winner)) sources.push(winner)
        for (const source of sources) {
          await rm(source, { force: true })
          const folder = dirname(source)
          const inside = relativePath(dir, folder)
          if (folder !== dir && inside !== '' && !inside.startsWith('..')) {
            await rm(folder, { recursive: true, force: true })
          }
        }
        await sync()
        if (findRole(id) !== undefined) {
          logger.warn(`[persona-switcher] role ${id} survived its delete; refusing to report success`)
          sendJson(res, 409, { ok: false, error: `role "${id}" is still in the library` })
          return
        }
        // A deleted default leaves this row's volatile default pointing at
        // nothing; clear it so new sessions fall back to the deployment value.
        const settingsSurface = settings()
        if (defaultRoleOn() === id && settingsSurface !== undefined) {
          try {
            await settingsSurface.mutate(configKey, [{ op: 'unset', path: ['defaultRole'] }])
          } catch {
            // The default slot belongs to the settings surface; a failure to
            // clear it is cosmetic, not fatal to the deletion.
          }
        }
        sendJson(res, 200, { ok: true, deleted: id })
      } catch (error) {
        sendJson(res, 500, { ok: false, error: `delete failed: ${error?.message ?? String(error)}` })
      }
      return
    }

    /* MASCOT-ROUTES */
    if (tail === 'revision' && method === 'GET') {
      // The cheap question the on-screen mascot polls: "has anything I draw
      // changed?" One integer, no disk read, no await. It exists because a
      // `/role` switch cannot be pushed to the browser (nothing is broadcast),
      // and polling the role itself would carry the role's whole prose on every
      // cycle. A 404 here is how an older build of this plugin is detected: the
      // browser then falls back to its slow poll.
      sendJson(res, 200, { ok: true, revision })
      return
    }

    if (tail === 'session' && method === 'GET') {
      const id = url.searchParams.get('session') ?? ''
      // Every rendered session asks this route on a timer, which makes it the one
      // place that is guaranteed to notice a settings change — whatever the loader
      // did or did not announce. One string comparison when nothing changed.
      ensureDefaultSettled()
      await stateReady
      // The file is the truth; this map is its cache. Somebody editing
      // `sessions.json` (or a second process holding an older copy) must be seen
      // before we answer, or we would answer from, and later save over, a stale map.
      await state.refresh().catch(() => {})
      await mascotReady
      // Both "switched back to the deployment persona" (`NO_ROLE`) and "this
      // plugin remembers nothing about that session" read as no role, which is
      // exactly the display rule: a mascot needs a role, not merely a session.
      // The explicit `?? null` matters: `JSON.stringify` drops `undefined`
      // values, so a bare `state.get(...)` would answer `{}` here and the
      // browser would read `undefined` where it expects `null`.
      const roleId = id === '' ? null : (state.get(id) ?? null)
      // Two different questions, kept apart on purpose. `roleId` is the memory
      // (what outlives the agent); `liveRoleId` is the role in force right now,
      // which is what the browser's `/role` picker ticks. They can disagree — a
      // session that inherited the configured default carries a role its memory
      // never recorded — so the picker reads the binding, not the memory.
      //
      // A session the memory knows nothing about has never spoken: its role is the
      // default **in force now**, read here instead of copied into that memory when
      // the session appeared. Copying was a mistake worth spelling out: it pinned
      // an empty session to whatever the default was the moment it was created, so
      // changing the default and clicking New chat handed back the old role — the
      // memory outlived the setting it was copied from. Reading live also answers
      // for an empty session the plugin never watched being created, and it stops
      // mattering the moment the session speaks, because speaking writes its role.
      // An explicit `/role none` is recorded as `null`, which is not `undefined`,
      // so the opt-out still answers "none" here.
      const remembered = id === '' ? undefined : state.get(id)
      const wanted = defaultRoleOn()
      // A default naming a role the library does not hold answers nothing here: a
      // phantom id would reach the picker and the mascot as a role that cannot be
      // applied. (The prompt path reports that misconfiguration in the log.)
      const fallbackRoleId = wanted !== '' && catalogue.some((role) => role.id === wanted) ? wanted : null
      // A `blank` entry is a role that was inherited, not chosen: the session it
      // belongs to has never been spoken in, so the default in force now answers for
      // it and its own entry stays untouched. This is what keeps old empty sessions
      // — which earlier versions pinned to the default of the day — from answering
      // with a role the settings no longer name, without rewriting anybody's memory.
      //
      // The marker is only written where the plugin watched the session appear. A
      // session that was already there before this version, or one whose
      // announcement the harness never made, is answered by the log itself: a
      // session whose log still holds nothing but its own header has never been
      // spoken in either. Unreadable is unknown, and unknown keeps the role.
      //
      // An explicit pick is the exception, and it is the whole reason `chosen`
      // exists: picking a role in a conversation that has not started yet is a
      // decision about a session that is genuinely empty, so "empty" must not
      // answer for it. Without this, the capsule and the mascot kept showing the
      // default role right after a switch that had already been applied to the
      // prompt.
      const chosen = id !== '' && state.isChosen(id)
      const marked = id !== '' && state.isBlank(id)
      // An opt-out answers nothing, empty or not: `/role none` says this session runs
      // no role, and the default is not entitled to speak for it just because the
      // conversation has not started. (An opt-out is written `chosen`, so this is a
      // second fence — the first is that `chosen` already blocks the branch below.)
      const optingOut = id !== '' && state.get(id) === NO_ROLE
      const blank = !chosen && !optingOut && (marked || (id !== '' && (await isBlankOnDisk(id)) === true))
      // Order matters, and it is the whole point of this block: a live binding is
      // the strongest evidence of what a *conversation* is speaking in, but a
      // session nothing has been said in has no conversation to speak for — its
      // binding was installed by whichever default was configured when the harness
      // opened it. So "empty" is asked first, and only a session with a real
      // conversation is answered from its binding or its memory.
      const liveRoleId = blank
        ? fallbackRoleId
        : bindings.roleIdOfSession(id) ?? (remembered !== undefined ? remembered : fallbackRoleId)
      // Record the finding so the next model step of that session agrees with what
      // the picker just showed — speaking clears the marker again. What is written
      // is the role the route just *answered* (`fallbackRoleId`, the default in
      // force), never `remembered`: the memory is precisely the stale value this
      // marker exists to replace, and writing it back undid a default change every
      // time a browser polled a session that had not spoken yet. Never over an
      // explicit pick either: that entry is a decision, and marking it inherited is
      // how the next model step came to overwrite it.
      if (blank && !marked && !chosen && remembered !== undefined && remembered !== NO_ROLE && fallbackRoleId !== null) {
        void state.set(id, fallbackRoleId, { blank: true }).catch(() => {})
      }
      sendJson(res, 200, { ok: true, roleId, liveRoleId })
      return
    }

    if (tail === 'mascot' && method === 'POST') {
      const id = url.searchParams.get('role') ?? ''
      const role = await roleFor(id)
      if (role === undefined) {
        sendJson(res, 404, { ok: false, error: `unknown role "${id}"` })
        return
      }
      // The stored file name is built from this id, and the id comes from a role
      // file a person can hand-write. Every other id-to-path join in this file is
      // re-validated (the delete route, the artwork reaper); this one has to be
      // too, or `id: ../..` writes outside the artwork directory. Checked after the
      // lookup so an unknown id still answers 404: the status describes the role,
      // not the spelling.
      if (!isSafeSegment(id)) {
        logger.warn(`[persona-switcher] refusing artwork for ${JSON.stringify(id)}: unusable id`)
        sendJson(res, 400, { ok: false, error: 'that role id cannot be used as a path' })
        return
      }
      const body = await readBody(req, MASCOT_MAX_BODY_BYTES)
      if (body === undefined) {
        sendJson(res, 400, { ok: false, error: 'invalid or oversized JSON body' })
        return
      }
      const image = decodeMascotUpload(body.image)
      if (image === undefined) {
        sendJson(res, 400, { ok: false, error: 'the artwork must be a png, jpeg or webp data URL within the size limit' })
        return
      }
      const box = mascotBoxText(body.box)
      if (box === undefined) {
        sendJson(res, 400, { ok: false, error: `box must be "WxH" within ${MASCOT_MIN_EDGE}..${MASCOT_MAX_EDGE}` })
        return
      }
      try {
        await mascotReady
        const stamp = randomUUID().replace(/-/g, '').slice(0, 12)
        const file = `${id}-${stamp}.${image.ext}`
        const mascotDir = resolveMascotDir()
        await mkdir(mascotDir, { recursive: true })
        await writeFile(join(mascotDir, file), image.bytes)
        await enqueueMap(async () => {
          const next = { ...mascotMap, [id]: { image: file, box } }
          await commitMascotMap(next)
          // Prune in the same critical section so a concurrent upload for the
          // same role cannot have its fresh file deleted by this older upload.
          await pruneMascotFiles(id, MASCOT_MAX_VERSIONS - 1, file)
        })
        sendJson(res, 200, { ok: true, mascot: mascotFor(id) })
      } catch (error) {
        sendJson(res, 500, { ok: false, error: `artwork write failed: ${error?.message ?? String(error)}` })
      }
      return
    }

    if (tail.startsWith('mascot-file/') && method === 'GET') {
      const name = tail.slice('mascot-file/'.length)
      // The name travels straight into a path, so it is checked here even though
      // every name this plugin writes is a single segment: a hand-edited map must
      // not be able to turn a read into a file read anywhere on disk. The check
      // is on the RESOLVED path, not the string — a string test only holds as long
      // as nothing upstream decodes the request, which is a coincidence to rely on.
      const target = resolveInside(resolveMascotDir(), name)
      if (target === undefined) {
        sendJson(res, 404, { ok: false, error: 'unknown artwork' })
        return
      }
      const ext = (name.split('.').pop() ?? '').toLowerCase()
      const type = MASCOT_TYPES.get(ext)
      if (type === undefined) {
        sendJson(res, 404, { ok: false, error: 'unknown artwork' })
        return
      }
      try {
        const body = await readFile(target)
        res.writeHead(200, {
          'content-type': type,
          'content-length': String(body.length),
          // The stored name carries a fresh stamp per upload, so the entity tag
          // can be derived from it: the same URL always answers the same bytes,
          // and different bytes always arrive under a different URL.
          etag: `"${name}"`,
          'cache-control': 'private, max-age=31536000, immutable'
        })
        res.end(body)
      } catch (error) {
        if (error?.code === 'ENOENT') {
          // The map named a file that is gone: report the miss as a miss, since
          // the browser will simply keep showing nothing.
          sendJson(res, 404, { ok: false, error: 'unknown artwork' })
          return
        }
        sendJson(res, 500, { ok: false, error: `artwork read failed: ${error?.message ?? String(error)}` })
      }
      return
    }

    if (tail === 'mascot' && method === 'DELETE') {
      const id = url.searchParams.get('role') ?? ''
      await mascotReady
      const role = await roleFor(id)
      if (role === undefined) {
        sendJson(res, 404, { ok: false, error: `unknown role "${id}"` })
        return
      }
      try {
        await enqueueMap(async () => {
          const next = { ...mascotMap }
          delete next[id]
          await commitMascotMap(next)
          await pruneMascotFiles(id, 0)
        })
        sendJson(res, 200, { ok: true, cleared: id })
      } catch (error) {
        sendJson(res, 500, { ok: false, error: `clear failed: ${error?.message ?? String(error)}` })
      }
      return
    }

    sendJson(res, 404, { ok: false, error: `unknown endpoint ${method} ${tail}` })
  }

  /**
   * Serve one request through `handleRequest`, containing every failure.
   *
   * Split out from the route registration so it can be tested against a fault:
   * no route below is reachable in a state that throws, which is exactly why
   * "the wrapper catches" needs its own seam. A decoration must never be able to
   * take the Host down, and a request must never be left hanging.
   *
   * @param req - the raw request.
   * @param res - the raw response.
   * @param run - the request handler (injectable for the fault test).
   * @param log - a warning sink (injectable for the fault test).
   */
  const serveRequest = (req, res, run = handleRequest, log = logger, prefix = mountedPrefix) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      void Promise.resolve()
        .then(() => run(req, res, url, prefix))
        .catch((error) => {
          const reason = error?.message ?? String(error)
          log.warn(`[persona-switcher] request failed: ${reason}`)
          sendJson(res, 500, { ok: false, error: 'request failed' })
        })
    } catch (error) {
      const reason = error?.message ?? String(error)
      log.warn(`[persona-switcher] request could not be parsed: ${reason}`)
      sendJson(res, 500, { ok: false, error: 'request failed' })
    }
  }

  ctx.inject(['webServer'], (scoped) => {
    const webServer = scoped.get('webServer')
    if (webServer === undefined) return
    scoped.effect(() => {
      const normalized = normalizeRoutePrefix(config.routePrefix)
      if (normalized === undefined) {
        // Refused on purpose: mounting at '' would make this plugin answer for
        // every unclaimed URL in the app. Nothing is registered, so the plugin
        // is inert and the app keeps its own routes.
        logger.warn(
          `[persona-switcher] routePrefix ${JSON.stringify(config.routePrefix)} is not a usable ` +
            'prefix (it must be one path segment, e.g. "/persona-switcher"); no routes were mounted'
        )
        return () => {}
      }
      mountedPrefix = normalized
      const dispose = webServer.register({
        kind: 'prefix',
        path: normalized,
        handler: (req, res) => serveRequest(req, res)
      })
      logger.info(`[persona-switcher] role library API mounted at ${normalized}`)
      return dispose
    }, 'persona-switcher.settings-route')
  })

  // This row owns the `configKey` settings entry, so it declares the
  // namespace as host-edited: the settings surface then exposes its volatile
  // fields (defaultRole, exposeTool) as runtime-editable configuration forms
  // instead of rejecting writes to them as overridden.
  ctx.inject(['settings'], (scoped) => {
    scoped.effect(() => {
      scoped.settings.configure({ auto: false }, ctx.fiber)
    }, 'persona-switcher.settings-configure')
  })

  /**
   * Render one session's remembered choice for a human.
   *
   * `null` is not "nothing": it is the deployment persona, chosen on purpose
   * with `/role none` — the one value a configured default role may not touch.
   */
  const describeRemembered = (remembered) => {
    if (remembered === undefined) return '(nothing remembered)'
    return remembered === NO_ROLE ? '(deployment persona, chosen with /role none)' : remembered
  }

  /**
   * Render the role roster for a human.
   * @param currentId - the role in force, when one is bound.
   * @returns a multi-line listing.
   */
  const renderRoster = (currentId) =>
    catalogue
      .map((role) => {
        const marker = role.id === currentId ? '*' : ' '
        const description = role.description === '' ? '' : ` — ${role.description}`
        return `${marker} ${role.id}${description}`
      })
      .join('\n')

  /**
   * Queue the role-change notice for one session's next model step.
   *
   * Every path that changes the persona in force for a live session goes
   * through here, `/role none` included: a session that goes *back* to the
   * deployment persona is exactly the case the notice exists for, because the
   * model's own earlier replies still demonstrate the role that was just
   * dismissed. Automatic rebinds that change nothing the session can read — the
   * same role reinstalled after a restart, or a configured default role applied
   * to a session that never chose one — deliberately stay silent.
   *
   * @param agent - the owning agent.
   * @param from - the role id that was in force, or null for the deployment persona.
   * @param to - the role id now in force, or null for the deployment persona.
   */
  const announceSwitch = (agent, from, to) => {
    if (!config.announceRoleChange) return
    const sessionId = agent?.session?.id
    if (typeof sessionId !== 'string' || sessionId === '') return
    const text = formatNotice(from, to)
    if (text !== '') {
      pendingNotices.set(sessionId, { from: from ?? '', to: to ?? '', text })
    }
  }

  /**
   * Switch one agent onto a role, or back to the deployment persona.
   *
   * Only the agent's persona input changes: the role's prose is registered as
   * this plugin's own agent-scoped `persona-switcher:persona` section, which
   * sits beside the deployment persona prefix rather than replacing it, so the
   * deployment's own identity line survives every switch. The session's
   * composition — and with it its tools, commands, skills and model route — is
   * never touched, so a switch cannot cost a session anything it already had.
   *
   * Binding is silent: every caller decides whether this particular change is
   * worth a notice, with `announceSwitch`.
   *
   * @param agent - the owning agent.
   * @param roleId - the requested role id.
   * @param options - `{ chosen = true }` records this as a person's pick. The
   *   restore path passes `false` when what it applies is the configured default
   *   to a session that never chose one: that role is an inheritance, and must
   *   stay replaceable by the next default.
   * @returns a small result describing what happened, including why the choice
   * could not be remembered when writing the session state failed.
   */
  const switchTo = async (agent, roleId, { chosen = true } = {}) => {
    const role = findRole(roleId)
    if (role === undefined) {
      throw new Error(
        `unknown role "${roleId}"; available: ${catalogue.map((r) => r.id).join(', ') || '(none)'}`
      )
    }
    const { changed, from } = bindings.install(agent, role)
    // What the on-screen mascot draws changed, and this is the moment it happens
    // (the memory write below is durability, not the display). Bumping here is
    // what lets the browser notice a `/role` switch within its fast poll.
    if (changed) bumpRevision()
    // The binding is what the model sees now; the memory is what outlives this
    // agent. A switch writes both, and a memory that cannot be written is
    // reported instead of being passed off as durable. It is written as a choice
    // (`chosen`): an explicit switch in a conversation that has not started yet
    // must survive the default role being applied to that same empty session.
    let rememberError
    try {
      await state.set(agent.session.id, role.id, { chosen })
    } catch (error) {
      rememberError = error?.message ?? String(error)
      logger.warn(`[persona-switcher] role "${role.id}" is bound but could not be remembered: ${rememberError}`)
    }
    return { role: role.id, changed, from, rememberError }
  }

  /**
   * Re-apply one session's role before a model step.
   *
   * Runs before the first step of every root agent, including the agent the
   * harness builds after a restart — that is what makes a switch durable. It
   * never throws: a session whose role cannot be restored still gets its step,
   * on the deployment persona, with the complaint in the log.
   *
   * @param agent - the owning agent.
   */
  const restoreRole = async (agent) => {
    const sessionId = agent?.session?.id
    if (typeof sessionId !== 'string' || sessionId === '') return
    try {
      await stateReady
      await state.refresh().catch(() => {})
      // A session with no conversation is "new" whenever it is opened, so it
      // answers — and speaks in — the default in force *now*, not the one that was
      // configured the moment the harness opened it. Opening a session also creates
      // its agent, and that agent binds and records a role, so without this a blank
      // session kept the old default for good: the binding and the memory both
      // outlive the setting they came from.
      //
      // The log answers "has this session spoken" while its agent is being built;
      // the `blank` marker answers the same question for a session whose role was
      // written down as inherited (see `markBlank`); the store on disk answers it
      // for a session the plugin never watched appear. Any of the three is enough:
      // the role recorded there was never a choice, so the default may replace it.
      //
      // A `/role none` decision still stands. It cannot be made without a message,
      // so a pristine session that carries one only has it from an older build;
      // honouring it is the conservative answer.
      const optedOut = state.get(sessionId) === NO_ROLE
      // A role somebody picked here is not an inheritance, whatever the log says
      // about how little has been said in this session yet: the empty-session rule
      // exists to undo defaults copied into a session by older builds, never to
      // undo a person's own pick. This is the second half of the `chosen` fix —
      // `/session` stops answering the default for such a session, and this stops
      // the next model step from replacing the role behind the browser's back.
      const chosen = state.isChosen(sessionId)
      // The probe is the only witness left: the announcement's sequence number was
      // never a usable one (a session holds four records the moment it is created,
      // so `seq <= 1` was false for every session there has ever been).
      const logBlank = !chosen && !optedOut && (await isBlankOnDisk(sessionId)) === true
      const pristine = !chosen && (logBlank || state.isBlank(sessionId)) && !optedOut
      // `isLive`, not `roleOf`: the table remembers what this session chose even
      // after the agent (and with it the registry holding the section) is gone. A
      // resumed session reads a fresh scope, and if the table alone answered, the
      // restore plan would say "already bound" and the model would run without a
      // persona while `/session` reported one.
      const bound = pristine ? undefined : bindings.isLive(agent) ? bindings.roleOf(agent) : undefined
      const remembered = pristine ? undefined : state.get(sessionId)
      const fallback = defaultRoleOn()
      // A session whose recorded role was never a choice, with no default configured,
      // must run the deployment persona — label *and* prompt. The plan below calls
      // that "already settled" (there is nothing to bind), which left the inherited
      // binding installed: the picker answered "none" while the model went on
      // speaking in the old role. Clearing is the only way the two agree.
      if (pristine && fallback === '') {
        const cleared = bindings.clear(agent)
        if (cleared.changed) bumpRevision()
        // Once it has actually been talking this way, that is its own state: keeping
        // the marker would hand a conversation that already exists to whatever
        // default is configured next.
        if (state.isBlank(sessionId) && !logBlank) await state.set(sessionId, NO_ROLE)
        // The model must be told positively that it runs no role; an absent section
        // reads as "pick one of the catalogued identities" (measured with `/role none`).
        if (bindings.roleOf(agent) === undefined) bindings.ensureNone(agent)
        return
      }
      // Only a decision that actually needs the catalogue reads it: an opt-out
      // is final (planRestore returns idle before consulting `has`), and a
      // session that already carries its persona is settled too. Without the
      // opt-out case here, `/role none` rescans the whole library on every
      // single step of that session.
      const needsLibrary = remembered !== NO_ROLE && (remembered !== undefined || fallback !== '')
      if (bound === undefined && needsLibrary) await sync()
      const plan = planRestore({
        bound,
        remembered,
        fallback,
        has: (id) => catalogue.some((role) => role.id === id)
      })
      if (plan.action === 'persist') {
        // Rewriting a role that is already in force must not quietly demote a
        // person's pick to an inheritance: that entry would be the first thing the
        // next empty-session pass overwrites.
        await state.set(sessionId, plan.role, { chosen })
        return
      }
      if (plan.action === 'forget' || plan.action === 'forget-and-bind') {
        await state.remove(sessionId)
        logger.warn(
          `[persona-switcher] remembered role "${remembered}" is no longer in ${dir}; ` +
            (plan.action === 'forget-and-bind'
              ? `role "${plan.role}" takes over for this session`
              : 'this session runs on the deployment persona')
        )
      }
      if (plan.action === 'bind' || plan.action === 'forget-and-bind') {
        // What the restore path applies is a choice only when it is the session's
        // own picked role coming back after a restart. A configured default handed
        // to a session that never chose one is an inheritance, and recording it as
        // chosen would freeze that session to the default of the day — the very
        // bug the empty-session rule exists to undo.
        const planChosen = !pristine && plan.action !== 'forget-and-bind' && state.isChosen(sessionId)
        await switchTo(agent, plan.role, { chosen: planChosen })
        // Two rebinds look alike here and must not be treated alike. Restoring
        // the role this session already carried (or applying the configured
        // default to a session that never chose one) changes nothing the model
        // can read, so it stays silent. A remembered role that vanished from the
        // library and handed the session to another one *is* a persona change
        // for this conversation, so it is announced — naming the role that is
        // gone, which is the side the model's own earlier replies demonstrate.
        if (plan.action === 'forget-and-bind') announceSwitch(agent, remembered, plan.role)
      }
      // A session that runs no role must still say so positively. Without this
      // section the model reads the role catalogue as a set of candidate
      // identities and can answer as one of them (measured: `/role none` came
      // back as whale-girl). This also covers a restart, when the in-memory
      // binding table is empty but the memory says "deployment persona".
      if (bindings.roleOf(agent) === undefined) bindings.ensureNone(agent)
    } catch (error) {
      logger.warn(`[persona-switcher] the session role could not be restored: ${String(error)}`)
    }
  }

  /**
   * Delegation depth on the DSH 0.4 shape.
   *
   * The Session header is authoritative and persists across resume; AgentOptions
   * may deepen it for the current runtime. The highest valid value identifies a
   * delegated child.
   * @param agent - the candidate agent.
   * @returns the highest finite depth declared by the agent.
   */
  const agentDelegationDepth = (agent) => {
    const depths = [
      agent?.session?.header?.delegationDepth,
      agent?.options?.subagentDepth
    ]
    return Math.max(
      0,
      ...depths.filter((value) => typeof value === 'number' && Number.isFinite(value))
    )
  }

  /**
   * Whether an agent is a root session.
   *
   * A delegated child inherits its parent's prompt and has its own scope, so
   * binding one there would fight the parent's identity.
   * @param agent - the candidate agent.
   * @returns true when the agent owns a root session.
   */
  const isRootAgent = (agent) => agentDelegationDepth(agent) === 0

  /**
   * Re-apply the default to every live session that still has no conversation.
   *
   * `restoreRole` settles a blank session when its agent is created, which is the
   * moment the harness opens it. Changing the default afterwards while such a
   * session sits open would otherwise leave the old role on screen and inside the
   * next prompt until the session is reopened — the exact "new chat still shows the
   * previous default" complaint, one click too late.
   */
  const resettleBlankAgents = async () => {
    let agents = []
    try {
      agents = agentService?.list?.() ?? []
    } catch {
      return
    }
    for (const agent of agents) {
      // Ask the log, not the announcement: the sequence number this used to read
      // could not tell a fresh session from a long one (four records exist before
      // the first word). The `blank` marker answers for a session the sweep has just
      // visited, and the log answers for one it has not.
      const sessionId = agent?.session?.id
      const blank =
        typeof sessionId === 'string' &&
        !state.isChosen(sessionId) &&
        (state.isBlank(sessionId) || (await isBlankOnDisk(sessionId)) === true)
      if (!isRootAgent(agent) || !blank) continue
      await restoreRoleAtCreation(agent)
    }
  }

  /**
   * Rewrite every empty session's remembered role to the default in force.
   *
   * `resettleBlankAgents` above only reaches sessions that are open and already
   * have an agent. A workspace keeps exactly one unused "new chat" around, and
   * clicking New again reuses it instead of creating another — so that session is
   * usually *not* open, has no agent, and nothing was ever going to look at it
   * again. Its memory went on naming the role it was created under, and its log
   * (which holds the four creation records, not just a header) looked like a
   * conversation to anyone counting records. The result was the reported one:
   * change the default, come back to the empty chat, and it still speaks the old
   * role.
   *
   * Two resolutions, deliberately kept apart:
   *
   * - an entry marked `blank` is an inheritance — rewrite it;
   * - any other entry is rewritten when the log proves nothing has been said in it,
   *   and that includes an explicit pick (`chosen`). A pick in a chat that never
   *   started is a wish about a session with no content of its own, and the person
   *   who just changed the default expects every empty chat to follow it — measured
   *   on a real profile: four workspaces kept the old role for exactly this reason,
   *   because a role had been picked in their unused "new chat". `/role none` is
   *   the exception: it says "no role here", which a default cannot answer.
   *
   * Memory only. The label and the next prompt already answer the default for a
   * session proven empty; this keeps the store from claiming otherwise, which is
   * what a restart, an upgrade or a hand-edit would otherwise read back.
   *
   * @param roleId - the default role now in force ('' when none is configured).
   * @returns how many sessions were rewritten.
   */
  const resettleBlankSessions = async (roleId) => {
    if (typeof roleId !== 'string' || roleId === '') return 0
    await stateReady
    // A default naming a role the library no longer holds must not be written into
    // anybody's memory: it would come back as a phantom id for the picker and the
    // mascot. The route answers nothing for it, and this leaves the entries alone.
    await libraryReady.catch(() => {})
    if (catalogue.some((role) => role.id === roleId) === false) return 0
    await state.refresh().catch(() => {})
    let changed = 0
    let visited = 0
    for (const [sessionId, entry] of state.entries()) {
      // An opt-out is a different axis and survives: `/role none` says this session
      // runs no role, and handing it a default would contradict it.
      if (entry.role === NO_ROLE) continue
      if (entry.role === roleId) continue
      // An empty session's memory is the only thing that can disagree with the
      // default here, and proving emptiness costs a decode — so yield between
      // sessions instead of holding the event loop through the whole store.
      if (++visited % 8 === 0) await new Promise((resolve) => setImmediate(resolve))
      // The log is asked first and the marker only answers when the log cannot: a
      // stale marker on a session that has spoken since (the plugin was off when it
      // spoke) would otherwise let this pass rewrite a conversation's role.
      const empty = await isBlankOnDisk(sessionId)
      const blank = empty === true || (empty === undefined && entry.blank === true)
      if (!blank) continue
      try {
        await state.set(sessionId, roleId, { blank: true })
        changed += 1
      } catch (error) {
        logger.warn(
          `[persona-switcher] empty session ${sessionId} could not take the new default: ${String(error)}`
        )
      }
    }
    if (changed > 0) bumpRevision()
    return changed
  }

  /**
   * The default role the memory was last reconciled against.
   *
   * `null` until the first reconciliation, so the value in force at load is settled
   * once even when nothing changed afterwards.
   */
  let settledDefault = null
  /** A reconciliation is in flight; further calls queue their target and return. */
  let settling = false
  /** The default a queued reconciliation still has to apply. */
  let pendingDefault = null

  /**
   * Bring every session that never chose a role onto the default in force.
   *
   * Driven by comparing the value, not by trusting an announcement. The loader
   * does emit `loader/volatile-update` for a volatile config field and this row
   * listens for it, but the sweep has to happen even when that announcement is
   * missed or arrives in a shape this build does not recognise — the reported
   * symptom was seven workspaces where one followed a new default and the rest
   * kept the old one, with nothing in the store showing a second pass ever ran.
   * A comparison on a route the browser polls anyway cannot miss a change.
   *
   * A call that arrives while a sweep is running is not dropped: the target is
   * queued and the running pass picks it up, so nothing depends on a later poll.
   *
   * @returns nothing; the work is queued.
   */
  const ensureDefaultSettled = () => {
    const roleId = defaultRoleOn()
    if (roleId === settledDefault) return
    pendingDefault = roleId
    if (settling) return
    settling = true
    void (async () => {
      try {
        await libraryReady.catch(() => {})
        while (pendingDefault !== null) {
          const target = pendingDefault
          pendingDefault = null
          if (target === settledDefault) continue
          // A default naming a role the library does not hold is not written into
          // anybody's memory: it would come back as a phantom id for the picker.
          // Recorded as settled all the same, so a misconfiguration cannot make
          // every poll re-run the scan; the next real change settles on its own.
          if (target !== '' && catalogue.some((role) => role.id === target) === false) {
            settledDefault = target
            continue
          }
          // Sessions first, then the agents that are open on them: the sweep is what
          // marks an empty session as inherited, and `resettleBlankAgents` consults
          // that marker — the other order left an open session's binding on the old
          // role until its next model step.
          await resettleBlankSessions(target)
          await resettleBlankAgents()
          settledDefault = target
          // Even when not one entry needed rewriting, a changed default changes what
          // an empty session is shown as. The composer's label only re-reads on a
          // revision change (otherwise once every 15 s), so bump it here rather than
          // leave a capsule naming the previous default for a quarter of a minute.
          bumpRevision()
        }
      } catch (error) {
        logger.warn(`[persona-switcher] the new default could not be applied: ${String(error)}`)
        // Remember the attempt anyway: a store that cannot be written must not turn
        // every poll into another failure and another warning.
        settledDefault = pendingDefault ?? defaultRoleOn()
        pendingDefault = null
      } finally {
        settling = false
        // A default that changed while this sweep was running would otherwise wait
        // for the next poll before it was noticed.
        if (defaultRoleOn() !== settledDefault) ensureDefaultSettled()
      }
    })()
  }

  /**
   * Re-apply one session's remembered role while its agent is being created.
   *
   * This is the seam that reaches the *first* step. The harness assembles a
   * step's prompt before it runs `agent/pre-step`, so a role installed there is
   * one step late — after a restart the first reply of a resumed session ran on
   * the deployment persona. `agent/created` listeners are awaited inside the
   * creation transaction, before the harness releases the input queued for that
   * agent, so binding here lands in step one.
   *
   * A creation listener must not fail: a throwing listener rolls the whole
   * creation transaction back. This one is therefore total — `restoreRole`
   * already swallows its own errors, and the await is guarded again here so no
   * future edit inside it can turn a role problem into a session that cannot be
   * created.
   *
   * @param agent - the agent being created.
   */
  const restoreRoleAtCreation = async (agent) => {
    if (!isRootAgent(agent)) return
    try {
      await restoreRole(agent)
    } catch (error) {
      logger.warn(`[persona-switcher] the session role could not be restored at creation: ${String(error)}`)
    }
  }

  ctx.on('agent/created', ({ agent }) => restoreRoleAtCreation(agent), { global: true })

  /**
   * Mark a session nothing has been said in yet.
   *
   * The browser asks `/session` the moment a conversation is opened, and a brand
   * new conversation usually has no agent yet — so no `agent/created` has run and
   * the plugin's only chance to notice it is here, on the announcement the harness
   * makes for every session it creates, restores or opens.
   *
   * What is written is a marker, not a decision: the entry keeps the role the
   * session would otherwise show and gains `blank: true`, which tells every reader
   * (the `/session` route, the restore path) that this role was inherited rather
   * than chosen. A session that has spoken is left completely alone, and a `/role
   * none` opt-out is never touched, so nothing a person decided is rewritten.
   *
   * "Has it spoken" is asked of the log, not of the announcement's sequence number.
   * The sequence was the witness here until 0.4.9 and it never answered: creating a
   * session writes four records, so a brand new one arrives with `seq: 3` or `4`,
   * and `seq <= 1` was false for every session that ever existed. The marker was
   * therefore only ever written by the `/session` route, one poll late.
   *
   * @param session - the announced session.
   */
  const markBlank = async (session) => {
    // A child session inherits its parent's persona; marking it would make the
    // default claim a conversation that belongs to somebody else's role.
    if (session === null || typeof session !== 'object') return
    const header = session.header
    if (header === null || typeof header !== 'object') return
    if (header.parentSession != null) return
    if ((header.delegationDepth ?? 0) > 0 || header.origin === 'subagent') return
    const sessionId = session?.id
    if (typeof sessionId !== 'string' || sessionId === '') return
    await stateReady
    await state.refresh().catch(() => {})
    if (state.isBlank(sessionId) || state.isChosen(sessionId)) return
    // The log is the witness. Unknown (a brand new file the store has not written
    // yet, or one this plugin cannot read) is not "empty": the route marks it on the
    // first poll instead, so nothing is lost by staying quiet here.
    if ((await isBlankOnDisk(sessionId)) !== true) return
    const remembered = state.get(sessionId)
    if (remembered === NO_ROLE) return
    const wanted = remembered ?? defaultRoleOn()
    if (typeof wanted !== 'string' || wanted === '') return
    await state.set(sessionId, wanted, { blank: true })
  }

  ctx.on(
    'session/created',
    (session) => {
      // A listener here must not throw: the announcement is part of creating a
      // session, and a role problem is not worth failing that.
      void markBlank(session).catch((error) => {
        logger.warn(`[persona-switcher] a new session could not be marked as empty: ${String(error)}`)
      })
    },
    { global: true }
  )

  // Agents that are already live when this row loads — a hot reload, or a
  // session resumed before the row did — get the same treatment. The service is
  // kept so a change to the default can reach the sessions that are open now.
  let agentService
  ctx.inject(['agents'], (scoped) => {
    agentService = scoped.agents
    for (const agent of scoped.agents.list()) void restoreRoleAtCreation(agent)
  })

  ctx.effect(() => {
    libraryReady = (async () => {
      try {
        await sync()
      } catch (error) {
        logger.warn(`[persona-switcher] role library scan failed: ${String(error)}`)
      } finally {
        // Settled either way: a library that could not be read is a real answer,
        // and requests must not wait on it forever.
        libraryScanned = true
      }
    })()
  }, 'persona-switcher.library')

  const handleRoleCommand = async (invocation) => {
    const agent = invocation.agent
    if (agent === undefined) return { kind: 'error', text: 'The role command requires a session.' }

    const raw = typeof invocation.rawInput === 'string' ? invocation.rawInput.trim() : ''
    const newline = raw.indexOf('\n')
    const headLine = newline < 0 ? raw : raw.slice(0, newline)
    const [verb, ...rest] = headLine.split(/\s+/).filter((word) => word !== '')

    await sync()
    await stateReady
    if (catalogue.length === 0) {
      return { kind: 'error', text: `The role library at ${dir} holds no roles yet.` }
    }

    const currentRole = () => bindings.roleOf(agent)
    const defaultId = defaultRoleOn() === '' ? null : defaultRoleOn()
    const rememberedId = () => state.get(agent.session.id)

    const overview = () => {
      const current = currentRole()
      const lines = [
        `current session role: ${current ?? '(none bound — this session runs on the deployment persona)'}`,
        `remembered for this session: ${describeRemembered(rememberedId())}`,
        `default for new sessions: ${defaultId}`,
        '',
        `roles (${catalogue.length}):`,
        renderRoster(current)
      ]
      return lines.join('\n')
    }

    try {
      if (verb === undefined || verb === '') return { kind: 'success', text: overview() }

      if (verb === 'none' || verb === 'off') {
        // `clear` reports `{ changed, from }` like `install` does.
        const cleared = bindings.clear(agent)
        if (cleared.changed) bumpRevision()
        let memoryNote = ''
        try {
          // An opt-out is written, not erased: "this session wants the
          // deployment persona" is a decision of its own, and erasing it would
          // let the configured `defaultRole` claim the session again on its very
          // next model step. Marked `chosen` for the same reason a switch is: a
          // session nothing has been said in yet must not have this read back as
          // "inherited, so the default may replace it".
          await state.set(agent.session.id, NO_ROLE, { chosen: true })
        } catch (error) {
          const reason = error?.message ?? String(error)
          memoryNote = `\nNote: the choice could not be stored (${reason}); the deployment persona may not survive a restart.`
          logger.warn(`[persona-switcher] the deployment-persona choice could not be remembered: ${reason}`)
        }
        // Dismissing a role is a persona change like any other, and the one the
        // transcript argues hardest against: its earlier replies still speak in
        // the role's voice. It gets the same in-band notice.
        if (cleared.changed) announceSwitch(agent, cleared.from, null)
        return {
          kind: 'success',
          text:
            (cleared.changed
              ? `Role "${cleared.from}" removed; this session runs on the deployment persona again.`
              : 'This session already runs on the deployment persona.') +
            memoryNote +
            `\n\n${overview()}`
        }
      }

      if (verb === 'list') {
        return { kind: 'success', text: `roles (${catalogue.length}):\n${renderRoster(currentRole())}` }
      }

      if (verb === 'default') {
        const id = rest[0]
        if (id === undefined) return { kind: 'error', text: `Usage: /role default <id>\n\n${renderRoster(defaultId)}` }
        if (findRole(id) === undefined) {
          return { kind: 'error', text: `Unknown role "${id}".\n\n${renderRoster(currentRole())}` }
        }
        const outcome = await persistDefault(id)
        return { kind: 'success', text: outcome }
      }

      const target = findRole(verb)
      if (target === undefined) {
        return { kind: 'error', text: `Unknown role "${verb}".\n\n${renderRoster(currentRole())}` }
      }
      const result = await switchTo(agent, target.id)
      // `/role <id>` is a deliberate persona change, so it is announced from
      // whichever side the session came — including the deployment persona,
      // which is the `from` side whenever the session carried no role.
      if (result.changed) announceSwitch(agent, result.from ?? null, target.id)
      const headline = result.changed
        ? `Switched this session from "${result.from ?? '(none)'}" to "${target.id}" (${target.name}).`
        : `This session already runs as "${target.id}" (${target.name}).`
      const memory =
        result.rememberError === undefined
          ? ''
          : `\nThis choice could not be stored (${result.rememberError}); it will be gone after a restart.`
      return { kind: 'success', text: `${headline}${memory}\n\n${overview()}` }
    } catch (error) {
      return { kind: 'error', text: `Role switch failed: ${error?.message ?? String(error)}` }
    }
  }

  ctx.effect(function* () {
    yield ctx.commands.register({
      name: 'role',
      description:
        'Switch the model persona for this session (only the persona changes), or set the default for new sessions',
      input: { hint: '[<id>|list|default <id>|none]' },
      handler: handleRoleCommand
    })
  }, 'persona-switcher.command')

  // Two responsibilities ride the same pre-step seam, in this order:
  //
  // 1. Role restoration. The library is scanned lazily and a role is installed
  //    as this agent's scoped persona section before this step: the one the
  //    session used before a restart (from its durable memory), or the
  //    configured default for a session that never chose one. A role that an
  //    older build bound in memory only is written here too, so an upgrade
  //    keeps the persona a running session already had. A session that chose the
  //    deployment persona with `/role none` is left alone: the memory records
  //    that decision, so the default cannot reclaim the session.
  //    The harness assembles a step's prompt *before* this hook runs, so the
  //    seam that reaches a session's first step is `agent/created` above; this
  //    one keeps every step after it reconciled.
  // 2. The role-change notice. It is injected through `decision.messages`, the
  //    same channel `dsh-tool-skill` and `dsh-agent-instructions` use, so it is
  //    an ordinary durable user message in the log rather than forged state.
  ctx.on(
    'agent/pre-step',
    async ({ agent, messages }, next) => {
      // Root sessions only — the same guard the creation seam uses.
      if (isRootAgent(agent)) await restoreRole(agent)

      const decision = await next()

      const pending = pendingNotices.get(agent.session.id)
      if (pending === undefined) return decision
      pendingNotices.delete(agent.session.id)
      if (decision.kind === 'reject') return decision
      if (decision.messages.some((message) => message.source?.kind === NOTICE_SOURCE)) return decision

      // The notice travels as a user message so it stays a first-class, durable
      // log entry.
      const notice = {
        role: 'user',
        content: [{ type: 'text', text: pending.text }],
        source: { kind: NOTICE_SOURCE, form: 'role-change', from: pending.from ?? '', to: pending.to },
        id: randomUUID()
      }
      const lastClaimed = decision.messages.findLastIndex((message) => messages.includes(message))
      return { ...decision, messages: decision.messages.toSpliced(lastClaimed + 1, 0, notice) }
    },
    { global: true }
  )

  ctx.effect(
    () =>
      ctx.systemPrompt.section({
        name: NOTE_SECTION,
        order: NOTE_ORDER,
        text: () => {
          if (catalogue.length === 0) return ''
          const table = catalogue
            .map((role) => `- ${role.id}: ${role.name}${role.description === '' ? '' : ` — ${role.description}`}`)
            .join('\n')
          return `Available model roles (switch with the /role command):\n${table}`
        }
      }),
    'persona-switcher.catalogue'
  )

  const registerRoleProbe = () =>
    ctx.tools.register(
      defineTool({
        name: 'role_probe',
        description:
          'Diagnostic: report the session system-prompt nodes and the current role binding. Pass a slash ' +
          'command line (for example "/role list") to execute it as a human would.',
        parameters: {
          command: { type: 'string', description: 'Optional slash-command line to execute, e.g. "/role list".' }
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              report: { type: 'string', required: true }
            }
          },
          render: (_args, value) => [{ type: 'text', text: value.report }]
        },
        async execute(args, exec) {
          const session = exec.agent?.session
          if (session === undefined) throw new Error('role_probe requires an owning agent session')
          await stateReady
          const nodes = []
          for (const seq of session.surface.nodes) {
            const event = session.eventAt(seq)
            if (event?.type !== 'system/message') continue
            const blocks = event.data?.message?.content ?? []
            const text = blocks.map((block) => (block?.type === 'text' ? (block.text ?? '') : '')).join('')
            nodes.push(`seq ${seq}: ${text.length} chars op=${JSON.stringify(event.surfaceOp)}`)
          }
          const bound = bindings.roleOf(exec.agent)
          // The composition is reported as evidence, not as plumbing: a switch
          // must leave the session's preset exactly where it was.
          let composition
          try {
            composition = JSON.stringify(ctx.get('agentPresets')?.composedPreset?.(exec.agent.ctx) ?? null)
          } catch (error) {
            composition = `unavailable (${error?.message ?? String(error)})`
          }
          const lines = [
            `role bound: ${JSON.stringify(bound ?? null)}`,
            `remembered for this session: ${describeRemembered(state.get(session.id))}`,
            `session state: ${state.size} entr${state.size === 1 ? 'y' : 'ies'} in ${state.file}`,
            'deployment persona prefix in force: yes (this plugin never shadows it)',
            `role persona section: ${
              bound === undefined ? '(none — the persona is empty)' : `persona-switcher:persona (${bound})`
            }`,
            `default role: ${JSON.stringify(defaultRoleOn() === '' ? null : defaultRoleOn())}`,
            // `list()` is the public, Remote-facing discovery API; do not reach
            // into `view()`, which was TS-private in earlier host lines. Same
            // effective set, descriptors instead of a Map.
            `registered commands: ${JSON.stringify(ctx.commands.list(exec.agent).map((definition) => definition.name).sort())}`,
            `agent composition preset: ${composition}`,
            `surface nodes: ${session.surface.nodes.length}`,
            `system nodes:`,
            ...nodes.map((line) => `  ${line}`),
            `contentGeneration: ${session.surface.contentGeneration}`
          ]

          try {
            // The authoritative answer to "what may the model call" is the
            // request header the loop actually sent, not the registry view:
            // the view is computed for this probe's own reading scope, while
            // the header is what went on the wire. Report the header.
            const header = session.requestHeader?.()
            const sent = (header?.tools ?? []).map((tool) => tool.name).sort()
            lines.push(
              'a role carries no tools; the line below is what this session kept across any switch',
              sent.length > 0
                ? `model-facing tools (${sent.length}) from the last request header: ${JSON.stringify(sent)}`
                : 'model-facing tools: no request/header recorded yet'
            )
          } catch (error) {
            lines.push(`tool report failed: ${error?.message ?? String(error)}`)
          }

          const line = typeof args?.command === 'string' ? args.command.trim() : ''
          if (line !== '') {
            try {
              const controller = new AbortController()
              const settled = await ctx.commands.execute(exec.agent, line, [], controller.signal)
              lines.push(
                '',
                `command ${JSON.stringify(line)}:`,
                settled === undefined
                  ? '  unresolved (unknown name or syntax)'
                  : `  kind=${settled.result.kind}\n  text=${settled.result.text ?? '(none)'}`
              )
            } catch (error) {
              lines.push('', `command ${JSON.stringify(line)} threw: ${error?.message ?? String(error)}`)
            }
          }

          return { report: lines.join('\n') }
        }
      })
    )

  /** Withdraw the live tool registration, when there is one. */
  let withdrawRoleProbe
  /**
   * Register or withdraw the diagnostic tool.
   *
   * `exposeTool` is volatile: the loader commits a new value into this running
   * fiber WITHOUT remounting it, then announces the change on
   * `loader/volatile-update`. Deciding once at load would leave the settings
   * switch promising "off" while the process kept serving the tool until the
   * next start.
   */
  const syncToolExposure = () => {
    if (withdrawRoleProbe !== undefined) {
      withdrawRoleProbe()
      withdrawRoleProbe = undefined
    }
    if (!exposeToolOn()) return
    withdrawRoleProbe = ctx.effect(registerRoleProbe, 'persona-switcher:role-probe')
  }
  syncToolExposure()
  // One reconciliation at load, for the state this plugin cannot fix later: a
  // workspace reuses its single unused "new chat", so empty sessions pile up
  // pinned to the default of the day they were created, and an upgrade (or a
  // default changed while DSH was closed) never gets another chance to look at
  // them. The same comparison runs after this on every `/session` read, so the
  // settings edit reaches them even if the loader's announcement does not.
  ensureDefaultSettled()
  ctx.on('loader/volatile-update', (paths) => {
    // The payload is a list of paths, each an array of keys. Both an array of
    // arrays and a flat list of names are accepted: a build that announces
    // `['defaultRole']` instead of `[['defaultRole']]` must not silently skip the
    // sweep, which is exactly the failure mode this hook is here to avoid.
    const changed = (Array.isArray(paths) ? paths : []).map((path) => (Array.isArray(path) ? path : [path]))
    const touches = (name) => changed.some((path) => path.includes(name))
    if (touches('exposeTool')) syncToolExposure()
    // Empty sessions answer `GET /session` with this value, and speak in it, so a
    // settings edit has to reach the browser and every session that is blank right
    // now — otherwise the New chat button and the next prompt keep the old default.
    if (touches('defaultRole')) {
      bumpRevision()
      ensureDefaultSettled()
    }
  })

  logger.info(`[persona-switcher] mounted; role library resolved to ${dir}`)

  // A seam for the verification harness, not a public API: no route is reachable
  // in a state that throws, so "the request wrapper contains every failure" can
  // only be tested by handing it a handler that does. The prefix normalizer is
  // here for the same reason — an empty prefix must never be mounted, and that is
  // only checkable by calling it. The Host ignores whatever `apply` returns.
  return { serveRequest, normalizeRoutePrefix }
}
