export function parseFormulaExpression(source, parameters, {maxParameters=3}={}) {
  if (!Number.isInteger(maxParameters) || maxParameters < 1 || maxParameters > 8) throw new Error('Invalid parameter bound');
  if (typeof source !== 'string' || source.length > 300 || !Array.isArray(parameters) || parameters.length < 1 || parameters.length > maxParameters) throw new Error('Invalid formula expression');
  const tokens = source.match(/[a-z][a-z0-9_]*|\d+|[()+*,-]/g) ?? [];
  if (tokens.length < 1 || tokens.length > 80 || tokens.join('') !== source.replace(/\s/g, '')) throw new Error('Unsupported formula syntax');
  let cursor = 0;
  const leaf = (op, value) => ({ op, value, left: null, right: null });
  const branch = (op, left, right) => ({ op, value: null, left, right });
  const take = expected => { if (tokens[cursor++] !== expected) throw new Error('Invalid formula syntax'); };
  function addition(depth) {
    let result = multiplication(depth);
    while (tokens[cursor] === '+' || tokens[cursor] === '-') {
      const operator = tokens[cursor++];
      result = branch(operator === '+' ? 'add' : 'subtract', result, multiplication(depth));
    }
    return result;
  }
  function multiplication(depth) {
    let result = atom(depth);
    while (tokens[cursor] === '*') { cursor++; result = branch('multiply', result, atom(depth)); }
    return result;
  }
  function atom(depth) {
    if (depth > 12) throw new Error('Formula nesting limit');
    const token = tokens[cursor++];
    if (token === '(') { const result = addition(depth + 1); take(')'); return result; }
    if (token === '-') {
      const result = atom(depth + 1);
      return result.op === 'constant' ? leaf('constant', -result.value) : branch('subtract', leaf('constant', 0), result);
    }
    if (token === 'min' || token === 'max') {
      if (tokens[cursor] === '(') { cursor++; const left = addition(depth + 1); take(','); const right = addition(depth + 1); take(')'); return branch(token, left, right); }
    }
    if (typeof token === 'string' && /^\d+$/.test(token)) {
      const value = Number(token);
      if (!Number.isSafeInteger(value) || value > 100) throw new Error('Formula constant limit');
      return leaf('constant', value);
    }
    const parameter = parameters.indexOf(token);
    if (parameter < 0) throw new Error('Unknown formula parameter');
    return leaf('arg', parameter);
  }
  const result = addition(0);
  if (cursor !== tokens.length) throw new Error('Unexpected formula syntax');
  return result;
}

export function formulaReference(parameters, expression) {
  function render(node) {
    if (node.op === 'arg') return parameters[node.value];
    if (node.op === 'constant') return String(node.value);
    const left = render(node.left), right = render(node.right);
    if (node.op === 'min' || node.op === 'max') return node.op + '(' + left + ', ' + right + ')';
    const operator = { add: '+', subtract: '-', multiply: '*' }[node.op];
    if (!operator) throw new Error('Unsupported formula operation');
    return '(' + left + ' ' + operator + ' ' + right + ')';
  }
  return 'def solve(' + parameters.join(', ') + '):\n    return ' + render(expression);
}
