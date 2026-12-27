import type { ReactNode } from 'react';

const forms = {
  home: <path d="M3.5 10.5 12 3l8.5 7.5V19a2 2 0 0 1-2 2H15v-7H9v7H5.5a2 2 0 0 1-2-2Z"/>,
  path: <path d="M12 6Q8 3.5 2.5 4.5v15Q8 18.5 12 21q4-2.5 9.5-1.5v-15Q16 3.5 12 6v15"/>,
  code: <path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>,
  stats: <path d="M5 20v-6m7 6V9m7 11V4"/>,
  settings: <>
    <path d="M10 2h4l.6 2.6 2.5 1.45 2.55-.8 2 3.5L19.7 10.6v2.8l1.95 1.85-2 3.5-2.55-.8-2.5 1.45L14 22h-4l-.6-2.6-2.5-1.45-2.55.8-2-3.5L4.3 13.4v-2.8L2.35 8.75l2-3.5 2.55.8 2.5-1.45Z"/>
    <circle cx="12" cy="12" r="3.5"/>
  </>,
};

function glyph(form: ReactNode) {
  return function NavigationGlyph({size}: {size: number}) {
    return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="nav-glass"
      stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round"><g fill="none">{form}</g></svg>;
  };
}

export const HomeGlyph = glyph(forms.home);
export const PathGlyph = glyph(forms.path);
export const CodeGlyph = glyph(forms.code);
export const StatsGlyph = glyph(forms.stats);
export const SettingsGlyph = glyph(forms.settings);
