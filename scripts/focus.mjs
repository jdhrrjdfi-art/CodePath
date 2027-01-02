import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
function git(args, allowMiss = false) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 << 20 })
  if (r.error) throw r.error
  if (r.status !== 0 && !(allowMiss && r.status === 1)) throw Error(r.stderr || 'git failed')
  return r.stdout
}

function scope(paths) {
  const expected = new Set(paths.map(p => relative(root, resolve(root, p)).split(sep).join('/')))
  const edits = ['--cached', null].flatMap(stage =>
    git(['diff', ...(stage ? [stage] : []), '--no-renames', '--name-only', '-z']).split('\0'))
  const files = new Set([...edits, ...git(['ls-files', '-o', '--exclude-standard', '-z']).split('\0')].filter(Boolean))
  const extra = [...files].filter(p => !expected.has(p))
  console.log('Changed:', files.size, 'Outside scope:', extra.length)
  extra.slice(0, 12).forEach(p => console.log(JSON.stringify(p)))
  if (extra.length) process.exitCode = 1
}

function section(heading) {
  const lines = readFileSync(resolve(root, 'docs/PROJECT_MAP.md'), 'utf8').split(/\r?\n/)
  const start = lines.indexOf('## ' + heading)
  if (start < 0) throw Error('Missing PROJECT_MAP section: ' + heading)
  const end = lines.findIndex((line,i) => i > start && line.startsWith('## '))
  return lines.slice(0, end < 0 ? undefined : end).map((line,i) => i > start ? line : '')
}

function rules(query) {
  const sections = section('Обязательные правила по областям').join('\n').trim().split(/(?=^### )/m)
  const title = s => s.split('\n',1)[0].slice(4)
  const matches = sections.filter(s => title(s).toLowerCase().includes(query.toLowerCase()))
  if (query && matches.length === 1) console.log(matches[0].trim())
  else {
    console.log(sections.map(title).join(' | '))
    if (query) process.exitCode = 1
  }
}

// Expand common Russian UI requests only for ranking paths, never as shell input.
const topics = [
  [/^тем(?:а|у|ы|е|ой|ах)?$/u, ['palette-transition', 'appearance-color-transition', 'startup-theme', 'palette-waves', 'appearance']],
  [/^(?:вход|войти|логин|авторизац|аккаунт)/u, ['google-login', 'accounts', 'login', 'account']],
  [/^(?:анимац|движен)/u, ['motion', 'animation']],
  [/^(?:навигац|меню)/u, ['navigation', 'shell']],
  [/^(?:генерац|генерир)/u, ['generation-jobs', 'generation', 'generator']],
  [/^(?:редактор|монако)/u, ['editor', 'monaco']],
  [/^(?:прогресс|курс)/u, ['progress', 'course', 'my-path']],
  [/^(?:фон|снег)/u, ['background', 'snow']],
]

function find(term) {
  const q = term.toLowerCase()
  const words = q.split(/[^а-яёa-z0-9]+/u).filter(Boolean)
  const hints = topics.filter(([re]) => words.some(w => re.test(w))).flatMap(([,names]) => names)
  const map = section('Где что находится')
  const patterns = 'ts tsx js jsx mjs cjs css kt java gradle xml sql html ps1'.split(' ').map(ext => '*.' + ext)
  patterns.push('package.json', '.github/workflows/*.yml')
  const files = git(['ls-files', '-z', '--', ...patterns]).split('\0').filter(Boolean)
  const hits = new Set(git(['grep', '-I', '-i', '-F', '-l', '-z', '-e', term, '--', ...patterns], true).split('\0'))
  function score(path) {
    const p = path.toLowerCase()
    const name = p.split('/').pop()
    if (p === q || name === q) return 0
    if (name.includes(q)) return 1
    if (p.includes(q)) return 2
    if (p === 'scripts/focus.mjs' || p === 'scripts/focus.test.mjs') return Infinity
    const exact = hints.indexOf(name.split('.')[0])
    if (exact >= 0) return 3 + exact / hints.length
    const i = hints.findIndex(key => name.includes(key))
    if (i >= 0) return 4 + i
    if (hints.some(key => p.includes(key))) return 4 + hints.length
    return hits.has(path) ? 5 + hints.length : Infinity
  }
  const matches = files.map(p => [p, score(p)]).filter(([,s]) => Number.isFinite(s))
    .sort((a,b) => a[1]-b[1]).map(([p]) => p)
  const rows = map.flatMap((l,i) => l.startsWith('|') && l.toLowerCase().includes(q)
    ? [String(i+1) + ' ' + l.slice(0, 240)] : [])
  if (!rows.length && matches.length) {
    const folder = matches[0].slice(0, matches[0].lastIndexOf('/') + 1)
    map.forEach((l,i) => {
      if (folder && l.startsWith('|') && l.includes('`' + folder + '`')) rows.push(String(i+1) + ' ' + l.slice(0, 240))
    })
  }
  if (hints.length) console.log('Related:', hints.slice(0,5).join(', '))
  rows.slice(0, 2).forEach(l => console.log(l))
  for (const test of [false,true]) {
    const group = matches.filter(p => (/\.(test|spec)\./.test(p) || p.startsWith('tests/')) === test)
    console.log(test ? 'Tests:' : 'Code:', group.length)
    group.slice(0,5).forEach(p => console.log(p))
  }
}
const [mode,...args] = process.argv.slice(2)
if (mode === 'scope' && args.length) scope(args)
else if (mode === 'rules') rules(args.join(' ').trim())
else if (mode === 'find' && args.length && args.join(' ').trim()) find(args.join(' ').trim())
else {
  console.error('node scripts/focus.mjs find <term> | rules [heading] | scope <file> ...')
  process.exitCode = 2
}
