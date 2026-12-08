import { useEffect, useRef, useState } from 'react';
import { loadDraft, loadSourceDraft, saveSourceDraft } from '../storage/database';
import { useLearning } from '../state/learning-context';
import { t } from '../i18n/locale';

export function useSourceDraft(languageId: string, id: string, starter: string) {
  const { notifyStorageError } = useLearning();
  const [source, setSource] = useState(starter);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState('Открываем черновик…');
  const revision = useRef(0);
  const currentSource = useRef(starter);
  useEffect(() => {
    let disposed = false;
    loadSourceDraft(languageId, id).then(async (draft) => {
      const legacy = !draft && languageId === 'javascript' && id === 'playground' ? await loadDraft('playground:javascript') : undefined;
      if (disposed) return;
      const restored = draft?.version === 1 && draft.languageId === languageId && typeof draft.source === 'string' ? draft.source : legacy?.javascript ?? starter;
      currentSource.current = restored;
      setSource(restored);
      setStatus('Все изменения сохранены');
      setLoaded(true);
    }).catch(() => {
      notifyStorageError();
      if (!disposed) { setStatus('Не удалось сохранить'); setLoaded(true); }
    });
    return () => { disposed = true; };
  }, [languageId, id, starter, notifyStorageError]);

  function update(value: string) {
    if (currentSource.current === value) return false;
    currentSource.current = value;
    setSource(value);
    const current = ++revision.current;
    setStatus('Сохраняем…');
    void saveSourceDraft(languageId, id, value).then(() => {
      if (current === revision.current) setStatus('Все изменения сохранены');
    }).catch(() => { if (current === revision.current) setStatus('Не удалось сохранить'); notifyStorageError(); });
    return true;
  }
  return { source, loaded, status: t(status), update };
}
