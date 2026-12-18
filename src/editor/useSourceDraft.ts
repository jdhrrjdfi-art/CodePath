import { useEffect, useMemo, useRef, useState } from 'react';
import { loadDraft, loadSourceDraft, saveBoundSourceDraft, SourceDraftConflict } from '../storage/database';
import { useLearning } from '../state/learning-context';
import { t, useInterfaceLanguage } from '../i18n/locale';

type DraftStatus = 'opening' | 'saved' | 'saving' | 'write-failed' | 'temporary' | 'conflict';
interface DraftBinding {
  source: string;
  status: DraftStatus;
  revision: number;
  stored?: string;
  writes: Promise<void>;
}

const snapshot = (binding: DraftBinding) => ({ binding, source: binding.source, status: binding.status });

export function useSourceDraft(languageId: string, id: string, starter: string) {
  const { notifyStorageError, profile } = useLearning();
  const owner=profile.settings.cloudSyncAccountId;
  const scope=owner ? 'account:'+owner : 'guest';
  const locale = useInterfaceLanguage();
  const binding = useMemo<DraftBinding>(() => ({ source: starter, status: 'opening', revision: 0, writes: Promise.resolve() }), [languageId, id, starter, scope]);
  const active = useRef<DraftBinding | null>(null);
  const [view, setView] = useState(() => snapshot(binding));
  const visible = view.binding === binding ? view : snapshot(binding);

  useEffect(() => {
    let disposed = false;
    active.current = binding;
    loadSourceDraft(languageId, id).then(async draft => {
      if (draft !== undefined && (draft?.version !== 1 || draft.languageId !== languageId || typeof draft.source !== 'string')) {
        throw new Error('Unreadable source draft');
      }
      const legacy = draft === undefined && languageId === 'javascript' && id === 'playground' ? await loadDraft('playground:javascript') : undefined;
      if (legacy !== undefined && typeof legacy?.javascript !== 'string') throw new Error('Unreadable legacy source draft');
      if (disposed) return;
      binding.stored = draft?.source;
      binding.source = draft?.source ?? legacy?.javascript ?? starter;
      binding.status = 'saved';
      setView(snapshot(binding));
    }).catch(() => {
      if (disposed) return;
      // A read error is not an empty draft. The editor can still be used as
      // scratch space, but this binding cannot write over an unread record.
      binding.status = 'temporary';
      setView(snapshot(binding));
    });
    return () => {
      disposed = true;
      if (active.current === binding) active.current = null;
    };
  }, [binding, languageId, id, starter]);

  function update(value: string) {
    // During a switch, neither a previous editor callback nor a new editor
    // waiting for its own draft may submit a write for the wrong binding.
    if (active.current !== binding || binding.status === 'opening' || binding.source === value) return false;
    binding.source = value;
    if (binding.status === 'temporary' || binding.status === 'conflict') {
      setView(snapshot(binding));
      return true;
    }
    const revision = ++binding.revision;
    binding.status = 'saving';
    setView(snapshot(binding));
    binding.writes = binding.writes.then(async () => {
      if (binding.status === 'conflict') return;
      await saveBoundSourceDraft(languageId, id, value, binding.stored, scope);
      binding.stored = value;
      if (active.current !== binding || binding.revision !== revision) return;
      binding.status = 'saved';
      setView(snapshot(binding));
    }).catch((error:unknown) => {
      if (error instanceof SourceDraftConflict) {
        binding.status = 'conflict';
        if (active.current === binding) setView(snapshot(binding));
        return;
      }
      if (binding.revision !== revision) return;
      if (active.current === binding) {
        binding.status = 'write-failed';
        setView(snapshot(binding));
      }
      notifyStorageError();
    });
    return true;
  }

  const status = visible.status === 'conflict'
    ? locale === 'en'
      ? 'Draft changed in another tab. Your edits are temporary; copy them before reloading.'
      : 'Черновик изменён в другой вкладке. Твои правки временные; скопируй их перед перезагрузкой.'
    : visible.status === 'temporary'
    ? locale === 'en'
      ? 'Could not open the saved draft. Edits are temporary; copy them before reloading.'
      : 'Не удалось открыть сохранённый черновик. Правки временные; скопируй их перед обновлением.'
    : t({ opening: 'Открываем черновик…', saved: 'Все изменения сохранены', saving: 'Сохраняем…', 'write-failed': 'Не удалось сохранить' }[visible.status]);
  return { source: visible.source, loaded: visible.status !== 'opening', status, update };
}
