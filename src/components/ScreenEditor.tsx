import { useState } from 'react';
import type { ScreenBlock, ScreenBlockType, ScreenSpec } from '../domain/ui-screen';
import { newScreenBlock } from '../content/ui-screen-examples.mjs';
import { screenBlockTypes, validateScreen } from '../content/ui-screen-contract.mjs';
import { Button } from './ui';
import { t } from '../i18n/locale';

export const screenBlockLabel = (type: ScreenBlockType) => t(({ text: 'Объяснение', editor: 'Редактор Python', console: 'Консоль', diagram: 'Схема', tests: 'Проверка кода', quiz: 'Вопрос', chart: 'График', trace: 'Пошаговое выполнение', miniapp: 'Мини-приложение', interface: 'Практика интерфейса' })[type]);
export function ScreenEditor({ initial, busy, onSave }: { initial: ScreenSpec; busy: boolean; onSave: (spec: ScreenSpec) => void }) {
  const [draft, setDraft] = useState<ScreenSpec>(() => structuredClone(initial));
  const [selected, setSelected] = useState(0), [type, setType] = useState<ScreenBlockType>('text'), [error, setError] = useState('');
  const block = draft.blocks[selected];
  function update(patch: Partial<ScreenBlock>) { setDraft({ ...draft, blocks: draft.blocks.map((item, index) => index === selected ? { ...item, ...patch } : item) }); setError(''); }
  function add() {
    if (draft.blocks.length >= 12) { setError(t('На экране уже 12 блоков. Удали ненужный блок перед добавлением нового.')); return; }
    const next = newScreenBlock(type, 'block-' + crypto.randomUUID().slice(0,8)) as ScreenBlock;
    if (type === 'console' || type === 'tests') {
      const editor = draft.blocks.find(item => item.type === 'editor');
      if (!editor) { setError(t('Сначала добавь редактор Python для связанной консоли или проверки.')); return; }
      next.target = editor.id;
    }
    setSelected(draft.blocks.length); setDraft({ ...draft, blocks: [...draft.blocks, next] }); setError('');
  }
  function move(position: number, delta: number) {
    const blocks = [...draft.blocks], other = position + delta;
    [blocks[position], blocks[other]] = [blocks[other], blocks[position]];
    setDraft({ ...draft, blocks }); setSelected(other);
  }
  function remove(position: number) {
    const candidate = draft.blocks[position];
    if (draft.blocks.length <= 1) { setError(t('Оставь на экране хотя бы один блок.')); return; }
    if (draft.blocks.some(item => item.target === candidate.id)) { setError(t('На этот редактор ссылаются другие блоки. Сначала измени их связь.')); return; }
    setDraft({ ...draft, blocks: draft.blocks.filter((_, index) => index !== position) }); setSelected(Math.max(0, position - 1)); setError('');
  }
  return <form className="screen-edit-form" onSubmit={event => { event.preventDefault(); try { onSave(validateScreen(draft) as ScreenSpec); } catch (problem) { setError((problem as Error).message); } }}>
    <fieldset disabled={busy}><legend>{t('Оформление экрана')}</legend>
      <label>{t('Название экрана')}<input maxLength={150} required value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
      <label>{t('Описание экрана')}<textarea aria-label={t('Описание экрана')} maxLength={1000} value={draft.summary} onChange={event => setDraft({ ...draft, summary: event.target.value })} /></label>
      <label>{t('Расположение блоков')}<select aria-label={t('Расположение блоков')} value={draft.layout} onChange={event => setDraft({ ...draft, layout: event.target.value as ScreenSpec['layout'] })}><option value="lesson">{t('Условие и практика')}</option><option value="dashboard">{t('Карточки рядом')}</option><option value="focus">{t('Одна колонка')}</option></select></label>
      <ol className="screen-edit-blocks">{draft.blocks.map((item, index) => <li key={item.id}>
        <button type="button" aria-current={selected === index ? 'true' : undefined} onClick={() => setSelected(index)}>{index + 1}. {item.title}<span>{screenBlockLabel(item.type)}</span></button>
        <div><button type="button" aria-label={t('Поднять блок: ') + item.title} disabled={!index} onClick={() => move(index,-1)}>↑</button><button type="button" aria-label={t('Опустить блок: ') + item.title} disabled={index >= draft.blocks.length - 1} onClick={() => move(index,1)}>↓</button><button type="button" aria-label={t('Удалить блок: ') + item.title} onClick={() => remove(index)}>×</button></div>
      </li>)}</ol>
      <div className="screen-edit-add"><label>{t('Компонент')}<select value={type} onChange={event => setType(event.target.value as ScreenBlockType)}>{screenBlockTypes.map(value => <option key={value} value={value}>{screenBlockLabel(value as ScreenBlockType)}</option>)}</select></label><Button type="button" variant="secondary" onClick={add}>{t('Добавить блок')}</Button></div>
    </fieldset>
    {block && <fieldset disabled={busy}><legend>{t('Выбранный блок: ')}{block.title}</legend>
      <label>{t('Заголовок блока')}<input maxLength={150} required value={block.title} onChange={event => update({ title: event.target.value })} /></label>
      <label>{t('Текст блока')}<textarea aria-label={t('Текст блока')} maxLength={3000} value={block.text} onChange={event => update({ text: event.target.value })} /></label>
      {['editor','tests','trace','miniapp','interface'].includes(block.type) && <label>{t(block.type === 'tests' ? 'Эталон Python для проверки до принятия экрана' : 'Начальный код блока')}<textarea className="screen-source-input" maxLength={12000} value={block.code} onChange={event => update({ code: event.target.value })} /></label>}
      {block.type === 'miniapp' && <><label>HTML<textarea className="screen-source-input" maxLength={12000} value={block.markup} onChange={event => update({ markup: event.target.value })} /></label><label>CSS<textarea className="screen-source-input" maxLength={6000} value={block.style} onChange={event => update({ style: event.target.value })} /></label></>}
      {['diagram','tests','quiz','chart','interface'].includes(block.type) && <label>{t('Элементы — по одному на строке')}<textarea value={block.items.join('\n')} onChange={event => update({ items: event.target.value === '' && block.type !== 'tests' ? [] : event.target.value.split('\n'), ...(block.type === 'interface' ? { values: [] } : {}) })} /></label>}
      {(['chart','quiz'].includes(block.type) || block.type === 'interface' && !block.items.length) && <label>{t('Числа через запятую')}<input key={block.id} defaultValue={block.values.join(', ')} onBlur={event => update({ values: event.target.value.split(',').map(value => Number(value.trim())) })} /></label>}
      {['console','tests'].includes(block.type) && <label>{t('Связанный редактор')}<select aria-label={t('Связанный редактор')} value={block.target} onChange={event => update({ target: event.target.value })}>{draft.blocks.filter(item => item.type === 'editor').map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
    </fieldset>}
    {error && <p role="alert">{error}</p>}<p>{t('Сохраняется новая версия экрана. Прежние версии и отдельные черновики кода остаются доступны.')}</p>
    <Button type="submit" disabled={busy}>{t(busy ? 'Проверяем экран настоящим Python…' : 'Сохранить версию экрана')}</Button>
  </form>;
}
