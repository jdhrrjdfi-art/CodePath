const titleGraphemes = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined;

export function AnimatedTitle({ text }: { text: string }) {
  let index = 0;
  return <span key={text} className="animated-title" aria-label={text}>
    {text.split(/(\s+)/u).map((word, wordIndex) => {
      if (!word.trim()) return word;
      const graphemes = titleGraphemes ? Array.from(titleGraphemes.segment(word), part => part.segment) : Array.from(word);
      return <span className="animated-title-word" key={wordIndex} aria-hidden="true">
        {graphemes.map((letter, letterIndex) => <span className="animated-title-letter"
          key={letterIndex} style={{ animationDelay: Math.min(index++ * 16, 320) + 'ms' }}>{letter}</span>)}
      </span>;
    })}
  </span>;
}
