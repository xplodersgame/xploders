// Guards publish:site against shipping an old battle page. The battle page is built in a private repo, and a
// publish once took a stale build from a checkout behind what was live, undoing published changes. So a publish
// names the battle build's commit in its gh-pages commit message ("battle <sha>"), and the next publish must be
// built from that commit or a later one: anything else is refused.
import { execFileSync } from 'node:child_process'

const MARK = /\bbattle ([0-9a-f]{40})\b/

/** @param {string} cwd @param {string[]} args */
const git = (cwd, args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/**
 * The battle commit a gh-pages commit message names, or null (a publish from before the guard).
 * @param {string} message
 */
export function battleOf (message) {
  return MARK.exec(message)?.[1] ?? null
}

/** @param {string} sha */
export const battleMark = (sha) => `battle ${sha}`

/**
 * Checks that the battle page's checkout can be published: nothing uncommitted in it, and its commit is the live
 * one or later. Returns the commit to record.
 * @param {{ battleRoot: string, live: string | null, allowRollback?: boolean }} opts
 *   battleRoot: the battle page's folder (web/battle in the private repo); live: the battle commit now published
 * @returns {string}
 */
export function checkBattle ({ battleRoot, live, allowRollback = false }) {
  const changed = git(battleRoot, ['status', '--porcelain', '--', '.'])
  if (changed !== '') {
    throw new Error(`publish-site: the battle page has uncommitted changes in ${battleRoot}; commit them first:\n${changed}`)
  }
  const head = git(battleRoot, ['rev-parse', 'HEAD'])
  if (live === null || live === head || allowRollback) return head
  try {
    git(battleRoot, ['merge-base', '--is-ancestor', live, head])
  } catch (err) {
    const status = /** @type {{ status?: number }} */ (err).status
    const why = status === 1
      ? `its commit ${head.slice(0, 7)} does not contain the live battle commit ${live.slice(0, 7)}`
      : `the live battle commit ${live.slice(0, 7)} is not in that repo (fetch it, or check BATTLE_DIR)`
    throw new Error(`publish-site: not publishing the battle page from ${battleRoot}: ${why}. ` +
      'Build from a checkout that has it (merge it in), or set ALLOW_BATTLE_ROLLBACK=1 for a deliberate rollback.', { cause: err })
  }
  return head
}
