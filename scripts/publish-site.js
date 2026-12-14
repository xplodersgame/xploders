// Builds site/ and commits it to the gh-pages branch, through a temporary git
// worktree so the current checkout is untouched. Never pushes: push with
//   git push origin gh-pages
// The battle page must be named (BATTLE_DIR, its dist/ folder in the private repo): it is rebuilt here from that
// checkout, which must hold no uncommitted changes and contain the battle commit already live (scripts/battle-guard.js).
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { battleMark, battleOf, checkBattle } from './battle-guard.js'

const git = (args, opts = {}) => execFileSync('git', args, { encoding: 'utf8', ...opts }).trim()

if (!process.env.BATTLE_DIR) {
  throw new Error('publish-site: set BATTLE_DIR to the battle page build (web/battle/dist in a checkout of the private repo at its current main)')
}
const battleRoot = dirname(resolve(process.env.BATTLE_DIR))
// the battle commit now live: the newest publish that names one (origin's, if it can be fetched)
try { git(['fetch', '--quiet', 'origin', 'gh-pages']) } catch { console.warn('publish-site: could not fetch origin/gh-pages; checking the local branch') }
let published = 'origin/gh-pages'
try { git(['rev-parse', '--verify', '--quiet', published]) } catch { published = 'gh-pages' }
const live = battleOf(git(['log', '--format=%B', published]))
const battle = checkBattle({ battleRoot, live, allowRollback: process.env.ALLOW_BATTLE_ROLLBACK === '1' })
if (live === null) console.warn('publish-site: no earlier publish names its battle commit; this one starts the record')
execFileSync('npm', ['run', 'build'], { cwd: battleRoot, stdio: 'inherit', env: { ...process.env, XPLODERS: process.cwd() } })
execFileSync(process.execPath, ['scripts/build-site.js'], { stdio: 'inherit' })
if (!existsSync('site/battle.min.js')) {
  throw new Error('publish-site: the site has no battle page (build it in its private repo, or set BATTLE_DIR); not publishing a site without it')
}

const source = git(['rev-parse', '--short', 'HEAD'])
const dirty = git(['status', '--porcelain']) !== ''
const dir = mkdtempSync(join(tmpdir(), 'xploders-gh-pages-'))
const exists = git(['branch', '--list', 'gh-pages']) !== ''

try {
  if (exists) git(['worktree', 'add', dir, 'gh-pages'])
  else git(['worktree', 'add', '--orphan', '-b', 'gh-pages', dir])
  const inTree = (args) => git(['-C', dir, ...args])
  for (const name of readdirSync(dir)) if (name !== '.git') rmSync(join(dir, name), { recursive: true, force: true })
  cpSync('site', dir, { recursive: true })
  inTree(['add', '--all'])
  // an unchanged site is still committed when its battle commit is not the one recorded, to keep the record true
  if (inTree(['status', '--porcelain']) === '' && live === battle) {
    console.log('gh-pages already matches the site; nothing to commit')
  } else {
    inTree(['commit', '--quiet', '--allow-empty', '-m', `Publish site from ${source}${dirty ? ' (with uncommitted changes)' : ''}, ${battleMark(battle)}`])
    console.log(`gh-pages updated: ${inTree(['log', '--oneline', '-1'])}`)
    console.log('Push it with: git push origin gh-pages')
  }
} finally {
  git(['worktree', 'remove', '--force', dir])
}
