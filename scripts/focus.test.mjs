import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./focus.mjs', import.meta.url))
const find = term => execFileSync(process.execPath, [script, 'find', term], { encoding: 'utf8' })

test('Russian theme request finds source and regression spec in bounded output', () => {
  const result = find('переключение темы')
  assert.match(result, /Темы, фон и анимации/)
  assert.match(result, /src\/appearance\/palette-transition\.ts/)
  assert.match(result, /tests\/appearance-color-transition\.spec\.ts/)
  assert.ok(result.trim().split('\n').length <= 17)
})

test('includes public entry points and root config', () => {
  for (const path of ['public/startup-theme.js', 'vitest.config.ts']) assert.ok(find(path).includes(path))
})

test('literal file matches outrank mentions in other modules', () => {
  assert.match(find('color-wheel'), /Code: \d+\r?\nsrc\/appearance\/color-wheel\.ts/)
})

test('no results for an unknown literal', () => {
  const result = find(['absent', 'identifier', '85176'].join('_'))
  assert.match(result, /Code: 0/)
  assert.match(result, /Tests: 0/)
})

test('account search skips historical inventory and prioritizes the account module', () => {
  const result = find('вход')
  assert.doesNotMatch(result, /версия `0\.8\.5`/)
  assert.match(result, /Аккаунты и вход/)
  assert.match(result, /server\/accounts\.mjs/)
})

test('rules emits the requested section only', () => {
  const result = execFileSync(process.execPath, [script, 'rules', 'движение'], { encoding: 'utf8' })
  assert.match(result, /Движение и ввод/)
  assert.doesNotMatch(result, /Сброс данных|Аккаунты и импорт/)
})
