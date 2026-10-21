import { expect, it } from 'vitest';
import { hasContradictoryNumericComparison } from './numeric-claims.mjs';
it('rejects the contradictory comparison observed in actual local model responses', () => {
  expect(hasContradictoryNumericComparison('Поэтому `15 / 6 / 2` не равно `15 / (6 * 2)`.')).toBe(true);
  expect(hasContradictoryNumericComparison('`15 / 6 / 2` равно `15 / 6`.')).toBe(true);
});
it('preserves correct literal arithmetic claims, precedence, decimal tolerance and unary signs', () => {
  for (const text of ['`15 / 6 / 2` не равно `15 / 6`.', '`15 / 6 / 2` = `15 / (6 * 2)`', '`0.1 + 0.2` равно `0.3`', '`-2 * (3 + 4)` != `-12`']) expect(hasContradictoryNumericComparison(text)).toBe(false);
});
it('does not evaluate arbitrary code or claim that unrecognized prose has been fact-checked', () => {
  for (const text of ['Просто объяснение.', '`unknown()` равно `2`', '`1 / 0` равно `2`', '`' + '('.repeat(20) + '1' + ')'.repeat(20) + '` равно `1`']) expect(hasContradictoryNumericComparison(text)).toBe(false);
});
