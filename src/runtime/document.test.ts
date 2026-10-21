import { describe, expect, it } from 'vitest';
import { buildDocument, isRuntimeReport } from './document';

describe('sandbox document', () => {
  it('cannot break out of the bootstrap through user source', () => {
    const document = buildDocument({ html: '</script><script>alert(1)</script>', css: '', javascript: "console.log('</script>')" }, [], 'run', 'nonce');
    expect(document.match(/<\/script>/g)).toHaveLength(1);
    expect(document).toContain('\\u003c/script\\u003e');
    expect(document).toContain("connect-src 'none'");
    expect(document).toContain("form-action 'none'");
  });
  it('rejects stale and malformed runtime messages', () => {
    expect(isRuntimeReport({ channel: 'codepath-runtime', runId: 'old', kind: 'ready' }, 'new')).toBe(false);
    expect(isRuntimeReport({ channel: 'codepath-runtime', runId: 'run', kind: 'results', results: [{ passed: 'yes' }] }, 'run')).toBe(false);
    expect(isRuntimeReport({ channel: 'codepath-runtime', runId: 'run', kind: 'ready' }, 'run')).toBe(true);
  });
});
