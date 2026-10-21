function calculate(source) {
  const tokens = source.match(/\d+(?:\.\d+)?|[()+*/-]/g) ?? [];
  if (!tokens.length || tokens.length > 60 || tokens.join('') !== source.replace(/\s/g, '')) throw new Error('Unsupported arithmetic');
  let cursor = 0;
  function sum(depth) {
    let value = product(depth);
    while (tokens[cursor] === '+' || tokens[cursor] === '-') { const operator = tokens[cursor++]; const right = product(depth); value = operator === '+' ? value + right : value - right; }
    return value;
  }
  function product(depth) {
    let value = atom(depth);
    while (tokens[cursor] === '*' || tokens[cursor] === '/') { const operator = tokens[cursor++]; const right = atom(depth); value = operator === '*' ? value * right : value / right; }
    return value;
  }
  function atom(depth) {
    if (depth > 12) throw new Error('Arithmetic nesting limit');
    const token = tokens[cursor++];
    if (token === '-') return -atom(depth + 1);
    if (token === '+') return atom(depth + 1);
    if (token === '(') { const value = sum(depth + 1); if (tokens[cursor++] !== ')') throw new Error('Invalid parentheses'); return value; }
    if (typeof token !== 'string' || !/^\d+(?:\.\d+)?$/.test(token)) throw new Error('Not a literal number');
    return Number(token);
  }
  const value = sum(0);
  if (cursor !== tokens.length || !Number.isFinite(value) || Math.abs(value) > 1e12) throw new Error('Unsupported numeric value');
  return value;
}
export function hasContradictoryNumericComparison(text) {
  const pattern = /`([0-9+*/().\s-]{1,120})`\s*(не\s+равно|не\s+равны|не\s+равен|равно|равны|равен|!=|≠|==|=)\s*`([0-9+*/().\s-]{1,120})`/giu;
  for (const match of text.matchAll(pattern)) {
    try {
      const left = calculate(match[1]), right = calculate(match[3]);
      const equal = Math.abs(left - right) <= Math.max(1, Math.abs(left), Math.abs(right)) * 1e-12;
      const claimsDifference = /^(не|!=|≠)/iu.test(match[2]);
      if (equal === claimsDifference) return true;
    } catch {}
  }
  return false;
}
