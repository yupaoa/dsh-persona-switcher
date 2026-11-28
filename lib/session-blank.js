/**
 * Answer "has anything been said in this session yet?" from the store on disk.
 *
 * A session that has never been spoken in holds no conversation, and the persona
 * it should show is the configured default — not the role an older build wrote
 * into its memory the moment the session appeared. Nothing in the process can say
 * which sessions are in that state before their agent exists, so the question is
 * answered from the session log itself.
 *
 * The log is one zstd-compressed JSONL file per session, under
 * `<dsh home>/sessions/<workspace group>/session-<id>/session.v4.jsonl.zstd`. A
 * session nobody has talked in holds only the records its creation writes — the
 * `session` header plus a permission preset, a sandbox mode and an approval policy
 * — and none of the types a conversation writes. Counting records was tried and
 * abandoned: the count depends on the build, and a session that was created but
 * never used has four. The question is answered by *what kind* of record is there,
 * so it keeps answering the same way when the store grows a fifth one. The file is
 * multi-frame — one zstd frame per append — so reading it means walking its frames
 * until a conversation record appears; see `logHoldsConversation`.
 *
 * Size is deliberately not a witness. Skipping files above a byte count used to be
 * the fast path, and it misjudged the one case that matters least often and hurts
 * most: a session where nothing has been said but a few hundred commands were run
 * (each command appends two records) grows past any threshold worth writing down,
 * and was then reported as "has a conversation" — the default never reached it.
 * Walking frames with an early exit is cheap for the files the shortcut was there
 * to protect: a session that has spoken holds its first conversation record in one
 * of its first few frames, so the walk stops after a few KB however large the log is.
 *
 * Two deliberate properties:
 *
 * - Every failure answers `undefined`, never `false`. "I could not tell" and "there
 *   is a conversation" lead to the same conservative behaviour (keep the role the
 *   session already has), while "it is empty" is only ever reported on evidence.
 * - The answer is cached per file identity (mtime plus size), so a route that is
 *   asked on every render does not decompress the log each time, and a log that
 *   grows invalidates its own entry.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

/** A session directory is the session id with a `session-` prefix. */
const directoryFor = (sessionId) => `session-${sessionId.replace(/^session-/, '')}`

/** The zstd frame magic number, little-endian: every frame starts with it. */
const FRAME_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])

/**
 * A record that only a conversation writes.
 *
 * A session nobody has talked in is not a header-only file: creating one writes
 * `permission/preset`, `sandbox/mode` and `approval/policy` next to the `session`
 * record (measured: four records, in this order, before the first word). Counting
 * records therefore answered "this session has a conversation" for every session
 * that merely existed — which is the state a workspace keeps its unused "new
 * chat" in — and the role it was created under stayed pinned in its memory.
 */
const CONVERSATION_TYPE = /^(?:user|assistant|turn|step|tool|request)\/|^session\/title/

/** Whether one decoded chunk holds at least one conversation record. */
const hasConversation = (text) => {
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '') continue
    // `type` is the first field the store writes on every record.
    const match = /"type"\s*:\s*"([^"]+)"/.exec(line)
    if (match !== null && CONVERSATION_TYPE.test(match[1])) return true
  }
  return false
}

/**
 * Read a session log and answer whether it holds a conversation.
 *
 * Two things are decoded here that a naive reader gets wrong:
 *
 * 1. The store appends one zstd frame per write rather than rewriting the file,
 *    and every entry point the runtime offers — `zstdDecompressSync` and a
 *    `createZstdDecompress()` stream alike — stops at the end of the *first*
 *    frame. A log holding twenty records therefore decoded to its `session`
 *    header alone: measured on 207 real logs, all of them multi-frame.
 * 2. "How many records" is not the question. A session that merely exists holds
 *    four records (see `CONVERSATION_TYPE`), so counting made every unused "new
 *    chat" look like a conversation and pinned it to the role it was created
 *    under. The question is whether any record was written by a conversation.
 *
 * Frames are split on the magic number and decoded one at a time, stopping at the
 * first conversation record. A frame that refuses to decode means the split is
 * wrong (a compressed payload that happens to contain the magic number, or a file
 * another tool wrote), and the whole file is handed to the decoder instead.
 *
 * @param buffer - the raw log.
 * @returns true when a conversation was found, false when the log is empty of
 * one, or undefined when the file cannot be decoded.
 */
const logHoldsConversation = (buffer) => {
  let frames = 0
  let offset = 0
  while (offset < buffer.length) {
    const start = buffer.indexOf(FRAME_MAGIC, offset)
    if (start < 0) break
    const next = buffer.indexOf(FRAME_MAGIC, start + FRAME_MAGIC.length)
    const end = next < 0 ? buffer.length : next
    const frame = buffer.subarray(start, end)
    let text
    try {
      text = zstdDecompressSync(frame).toString('utf8')
    } catch {
      try {
        return hasConversation(zstdDecompressSync(buffer).toString('utf8'))
      } catch {
        return undefined
      }
    }
    frames += 1
    if (hasConversation(text)) return true
    offset = end
  }
  if (frames > 0) return false
  // No frame boundary anywhere: not a log this probe understands. "I could not
  // tell" must not become "it is empty", or a file nobody can read would have its
  // role replaced by the default.
  try {
    return hasConversation(zstdDecompressSync(buffer).toString('utf8'))
  } catch {
    return undefined
  }
}

/**
 * Create the blankness probe.
 *
 * @param options - the probe options.
 * @param options.root - the store root, normally `<dsh home>/sessions`.
 * @returns an async `(sessionId) => boolean | undefined`.
 */
export function createBlankProbe({ root } = {}) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new Error('the blank probe needs a store root')
  }
  /** Session id -> the log path found for it. The id never moves once written. */
  const located = new Map()
  /** Log path -> the answer for one file identity. */
  const answers = new Map()

  const findLog = async (sessionId) => {
    const remembered = located.get(sessionId)
    if (remembered !== undefined) return remembered
    let groups
    try {
      groups = await readdir(root, { withFileTypes: true })
    } catch {
      // No store at all is not "everything is blank": it is a harness that keeps
      // its sessions somewhere we do not know, so the answer stays unknown.
      return undefined
    }
    // Only `session-<id>` is probed, and that is deliberate: a subagent's child
    // session is stored under the bare id (measured: `origin: "subagent"`,
    // `parentSession` set) and inherits its parent's persona, so answering "this
    // one is empty, use the default" would hand a delegated conversation the
    // default role. Unknown keeps whatever the child already carries.
    const directory = directoryFor(sessionId)
    for (const group of groups) {
      if (!group.isDirectory()) continue
      const candidate = join(root, group.name, directory, 'session.v4.jsonl.zstd')
      try {
        await stat(candidate)
        located.set(sessionId, candidate)
        return candidate
      } catch {
        // Not this workspace; keep looking.
      }
    }
    return undefined
  }

  return async (sessionId) => {
    if (typeof sessionId !== 'string' || sessionId === '') return undefined
    try {
      const file = await findLog(sessionId)
      if (file === undefined) return undefined
      const info = await stat(file)
      const stamp = `${info.mtimeMs}:${info.size}`
      const cached = answers.get(file)
      if (cached !== undefined && cached.stamp === stamp) return cached.blank
      // No size shortcut: the walk stops at the first conversation record, so a large
      // log that has been spoken in costs a few KB, and a large log that has not been
      // spoken in is exactly the case that must not be called a conversation.
      const spoken = logHoldsConversation(await readFile(file))
      if (spoken === undefined) return undefined
      const blank = !spoken
      answers.set(file, { stamp, blank })
      return blank
    } catch {
      return undefined
    }
  }
}
