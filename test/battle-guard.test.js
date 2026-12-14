import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { battleMark, battleOf, checkBattle } from '../scripts/battle-guard.js'

/** A scratch repo with a web/battle folder; `commit` adds a commit and returns its sha. */
function scratchRepo () {
  const root = mkdtempSync(join(tmpdir(), 'battle-guard-'))
  const battleRoot = join(root, 'web', 'battle')
  mkdirSync(battleRoot, { recursive: true })
  const git = (/** @type {string[]} */ ...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
  git('init', '--quiet', '-b', 'main')
  git('config', 'user.email', 'test@example.invalid')
  git('config', 'user.name', 'test')
  let n = 0
  const commit = () => {
    writeFileSync(join(battleRoot, 'page.html'), `version ${++n}`)
    git('add', '-A')
    git('commit', '--quiet', '-m', `version ${n}`)
    return git('rev-parse', 'HEAD')
  }
  return { root, battleRoot, git, commit }
}

describe('the battle page guard', () => {
  /** @type {ReturnType<typeof scratchRepo>} */
  let repo
  beforeEach(() => { repo = scratchRepo() })
  afterEach(() => rmSync(repo.root, { recursive: true, force: true }))

  it('reads back the battle commit a publish message records', () => {
    const sha = 'a'.repeat(40)
    expect(battleOf(`Publish site from 1234567, ${battleMark(sha)}`)).toBe(sha)
    expect(battleOf('Publish site from 1234567')).toBeNull()
  })

  it('lets a build of the live commit or a later one through, and returns its commit', () => {
    const live = repo.commit()
    expect(checkBattle({ battleRoot: repo.battleRoot, live })).toBe(live)
    const later = repo.commit()
    expect(checkBattle({ battleRoot: repo.battleRoot, live })).toBe(later)
  })

  it('refuses a checkout behind what is live, the stale build that once undid published changes', () => {
    const old = repo.commit()
    const live = repo.commit()
    repo.git('checkout', '--quiet', '--detach', old)
    expect(() => checkBattle({ battleRoot: repo.battleRoot, live })).toThrow(/does not contain the live battle commit/)
  })

  it('refuses a branch that went another way, missing the live commit', () => {
    const base = repo.commit()
    const live = repo.commit()
    repo.git('checkout', '--quiet', '-b', 'other', base)
    repo.commit()
    expect(() => checkBattle({ battleRoot: repo.battleRoot, live })).toThrow(/does not contain/)
  })

  it('refuses when the live commit is unknown to the checkout', () => {
    repo.commit()
    expect(() => checkBattle({ battleRoot: repo.battleRoot, live: 'b'.repeat(40) })).toThrow(/is not in that repo/)
  })

  it('refuses uncommitted changes to the battle page, so what is live is always a commit', () => {
    const live = repo.commit()
    writeFileSync(join(repo.battleRoot, 'page.html'), 'edited, not committed')
    expect(() => checkBattle({ battleRoot: repo.battleRoot, live })).toThrow(/uncommitted changes/)
  })

  it('allows an older build only as a deliberate rollback, and when nothing is recorded yet', () => {
    const old = repo.commit()
    const live = repo.commit()
    repo.git('checkout', '--quiet', '--detach', old)
    expect(checkBattle({ battleRoot: repo.battleRoot, live, allowRollback: true })).toBe(old)
    expect(checkBattle({ battleRoot: repo.battleRoot, live: null })).toBe(old)
  })
})
