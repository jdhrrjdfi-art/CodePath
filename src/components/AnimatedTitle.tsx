import type { CSSProperties } from 'react';

export function AnimatedTitle({ text }: { text: string }) {
  return <span className="animated-title" key={text}>
    <span className="sr-only">{text}</span>
    <span aria-hidden="true">{text.split(/(\s+)/u).map((part, index) =>
      index % 2 ? part : <span key={index} className="animated-title-word animated-title-letter"
        style={{ '--word': Math.min(index / 2, 7) } as CSSProperties}>{part}</span>
    )}</span>
  </span>;
}
