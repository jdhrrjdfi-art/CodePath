export const interfaceSelectors = ['.screen-title','.screen-action','.screen-block','.screen-block-heading','.screen-block-grid','.screen-prose','.screen-canvas-heading'];
const pixelLimits = { 'border-radius':[0,48], 'font-size':[12,48], padding:[0,48], gap:[0,48], 'line-height':[16,72], 'border-width':[0,6], 'letter-spacing':[0,4] };
const choices = { 'font-weight':['300','400','500','600','700','800','900'], 'text-align':['left','center','right'], 'font-family':['system-ui','monospace','serif','sans-serif'], 'border-style':['solid','dashed','dotted'], 'grid-template-columns':['1fr','1fr 1fr','1fr 1fr 1fr','1fr 2fr','2fr 1fr'], 'grid-column':['auto','1 / -1'] };
const colors = new Set(['color','background-color','border-color']);
export function interfaceProperty(property, value) {
  if (typeof property !== 'string' || typeof value !== 'string') throw new Error('Неизвестное свойство CSS.');
  const normalized = value.trim().replace(/\s+/g,' ');
  if (Object.hasOwn(pixelLimits,property)) {
    const match = /^(\d{1,2}(?:\.\d{1,2})?)px$/.exec(normalized), [minimum,maximum] = pixelLimits[property];
    if (match && Number(match[1]) >= minimum && Number(match[1]) <= maximum) return normalized;
  } else if (Object.hasOwn(choices,property) && choices[property].includes(normalized)) return normalized;
  else if (colors.has(property) && /^(?:#[a-fA-F0-9]{3}(?:[a-fA-F0-9]{3})?|var\(--(?:accent|text|panel|bg|muted)\))$/.test(normalized)) return normalized;
  throw new Error('Используй поддерживаемое свойство с допустимым значением: ' + property.slice(0,40));
}
export function interfaceChecks(items) {
  if (!Array.isArray(items) || !items.length || items.length > 8) throw new Error('Нужно от 1 до 8 проверок CSS.');
  return items.map(item => {
    const parts = typeof item === 'string' ? item.split('|').map(part=>part.trim()) : [];
    if (parts.length !== 3 || !interfaceSelectors.includes(parts[0])) throw new Error('Проверка CSS: селектор|свойство|значение.');
    const [selector,property,value] = parts;
    if (property === 'columns') {
      if (selector !== '.screen-block-grid' || !/^[1-3]$/.test(value)) throw new Error('Для columns выбери .screen-block-grid и число от 1 до 3.');
    } else {
      if (property === 'grid-template-columns') throw new Error('Число колонок проверяется через columns.');
      interfaceProperty(property,value);
    }
    return {selector,property,value};
  });
}
export function compileInterfaceCss(source,rootId) {
  if (typeof source !== 'string' || source.length > 6000 || !/^[a-zA-Z0-9_-]+$/.test(rootId)) throw new Error('Слишком большой стиль или неизвестный экран.');
  const clean = source.replace(/\/\*[\s\S]*?\*\//g,' ').trim();
  const rule = /\s*(\.[a-z-]+)\s*\{([^{}]*)\}\s*/gy;
  const rules = []; let position = 0;
  while (position < clean.length) {
    rule.lastIndex = position; const match = rule.exec(clean);
    if (!match || !interfaceSelectors.includes(match[1])) throw new Error('Используй только доступные CSS-селекторы учебного экрана.');
    const declarations = match[2].split(';').map(value=>value.trim()).filter(Boolean);
    if (!declarations.length) throw new Error('В правиле нет свойств.');
    const properties = declarations.map(declaration => {
      const colon = declaration.indexOf(':');
      if (colon < 1) throw new Error('Свойство записывается как имя: значение.');
      const property = declaration.slice(0,colon).trim(), value = interfaceProperty(property,declaration.slice(colon+1));
      return property + ':' + value;
    });
    rules.push('#' + rootId + ' ' + match[1] + '{' + properties.join(';') + '}'); position = rule.lastIndex;
  }
  if (!rules.length) throw new Error('Напиши хотя бы одно правило CSS.');
  return rules.join('\n');
}
