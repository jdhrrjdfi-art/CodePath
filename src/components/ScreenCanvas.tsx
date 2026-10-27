import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { ScreenFacts, ScreenSpec } from '../domain/ui-screen';
import { ScreenBlockContent } from './ScreenBlocks';
import { ScreenExecutionProvider } from './ScreenExecution';

export function ScreenCanvas({ spec, screenId, toolbar, onFact, styleReset = 0 }: { spec: ScreenSpec; screenId: string; toolbar?: ReactNode; onFact: (kind: keyof ScreenFacts, passed?: boolean) => void; styleReset?: number }) {
  const rootId = 'learning-screen-' + screenId;
  const [styles, setStyles] = useState<Record<string, string>>({});
  useEffect(() => { setStyles({}); }, [styleReset]);
  const css = useCallback((id: string, source: string) => setStyles(previous => previous[id] === source ? previous : { ...previous, [id]: source }), []);
  return <ScreenExecutionProvider onCheck={passed => onFact('checks', passed)}>
    <section id={rootId} className="screen-canvas" data-screen-layout={spec.layout} aria-label={spec.title}>
      <style>{Object.values(styles).join('\n')}</style>
      <header className="screen-canvas-heading"><div><h1 className="screen-title">{spec.title}</h1><p>{spec.summary}</p></div>{toolbar && <div className="screen-canvas-tools">{toolbar}</div>}</header>
      <div className="screen-block-grid">{spec.blocks.map(block => <section key={block.id} className={'panel screen-block screen-block-' + block.type} data-motion-item={['text','diagram','quiz','chart'].includes(block.type) ? '' : undefined} data-screen-block={block.id} aria-label={block.title}>
        <h2 className="screen-block-heading">{block.title}</h2><ScreenBlockContent block={block} screenId={screenId} rootId={rootId} onCss={css} onFact={onFact} styleReset={styleReset} />
      </section>)}</div>
    </section>
  </ScreenExecutionProvider>;
}
