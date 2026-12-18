import { afterEach, describe, expect, it, vi } from 'vitest';
import { askDeviceAssistant } from './android-assistant';

describe('Android lesson assistant request lifetime', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('cancels a lesson request that never completes and ignores a late reply', async () => {
    vi.useFakeTimers();
    const documentElement = { toggleAttribute: vi.fn() };
    const channel: { onmessage: ((event: MessageEvent<string>) => void) | null; postMessage: (message: string) => void } = {
      onmessage: null,
      postMessage: vi.fn(),
    };
    vi.stubGlobal('window', { CodePathDeviceAssistant: channel, setTimeout, clearTimeout });
    vi.stubGlobal('document', { documentElement });
    const receive = vi.fn();

    const cancel = askDeviceAssistant('Explain loops', '{}', true, receive, { lesson: true, timeoutMs: 1000 });
    const request = JSON.parse((channel.postMessage as ReturnType<typeof vi.fn>).mock.calls[0][0] as string) as { id: string };
    channel.onmessage?.({ data: JSON.stringify({ id: request.id, state: 'generating', progress: 26 }) } as MessageEvent<string>);
    await vi.advanceTimersByTimeAsync(1000);

    expect(receive).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: request.id, state: 'error', error: 'Время ожидания ответа истекло. Попробуй ещё раз.' }));
    expect(documentElement.toggleAttribute).toHaveBeenLastCalledWith('data-device-generating', false);
    expect(channel.postMessage).toHaveBeenLastCalledWith(JSON.stringify({ id: request.id, action: 'cancel' }));

    channel.onmessage?.({ data: JSON.stringify({ id: request.id, state: 'complete', text: 'late material' }) } as MessageEvent<string>);
    expect(receive).toHaveBeenCalledTimes(2);
    cancel();
  });
});
