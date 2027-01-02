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

function find(term) {
  const q = term.toLowerCase()
  const map = readFileSync(resolve(root, 'docs/PROJECT_MAP.md'), 'utf8').split(/\r?\n/)
  const rules = map.findIndex(l => l.startsWith('## Обязательные правила'))
  const rows = map.flatMap((l,i) => l.startsWith('|') && l.toLowerCase().includes(q)
    ? [String(i+1) + ' ' + l.slice(0, 300)] : [])
  const dirs = ['src', 'server', 'workers', 'tests', 'scripts', 'android', 'functions']
  const extensions = ['ts','tsx','js','jsx','mjs','cjs','css','kt','java']
  const patterns = dirs.flatMap(d => extensions.map(ext => d + '/*.' + ext))
  const files = git(['ls-files', '-z', '--', ...patterns]).split('\0').filter(Boolean)
  const hits = new Set(git(['grep', '-I', '-i', '-F', '-l', '-z', '-e', term, '--', ...patterns], true).split('\0'))
  const matches = files.filter(p => p.toLowerCase().includes(q) || hits.has(p))
  const score = p => p.split('/').pop().toLowerCase().includes(q) ? 0 : p.toLowerCase().includes(q) ? 1 : 2
  matches.sort((a,b) => score(a)-score(b))
  if (!rows.length && matches.length) {
    const folder = matches[0].slice(0, matches[0].lastIndexOf('/') + 1)
    map.forEach((l,i) => {
      if (l.startsWith('|') && l.includes('`' + folder + '`')) rows.push(String(i+1) + ' ' + l.slice(0, 300))
    })
  }
  console.log('Map:', rows.length)
  rows.slice(0, 3).forEach(l => console.log(l))
  console.log('Rules:', map.flatMap((l,i) => i > rules && l.startsWith('### ') ? [String(i+1)+' '+l.slice(4)] : []).join(' | '))
  for (const test of [false,true]) {
    const group = matches.filter(p => (/\.(test|spec)\./.test(p) || p.startsWith('tests/')) === test)
    console.log(test ? 'Tests:' : 'Code:', group.length)
    group.slice(0,5).forEach(p => console.log(p))
  }
}
const [mode,...args] = process.argv.slice(2)
if (mode === 'scope' && args.length) scope(args)
else if (mode === 'find' && args.length && args.join(' ').trim()) find(args.join(' ').trim())
else {
  console.error('node scripts/focus.mjs find <literal> | scope <file> ...')
  process.exitCode = 2
}
