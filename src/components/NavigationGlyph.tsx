import type { ReactNode } from 'react';

const forms = {
  home: <>
    <path d="M4 10v10q0 2 2 2h12q2 0 2-2V10l-8-6Z"/>
    <path className="facet" d="M2 11 12 2l10 9-2 2-8-7-8 7Z"/>
    <path className="cut" d="M10 21v-6h4v6"/>
  </>,
  path: <>
    <path d="M3 3q6 0 9 3 3-3 9-3v16q-6 0-9 3-3-3-9-3Z"/>
    <path className="facet" d="M12 6q3-3 9-3v16q-6 0-9 3Z"/>
    <path className="cut" d="M6 8l3 1m-3 3 3 1m6-4 3-1"/>
  </>,
  code: <>
    <rect x="2" y="4" width="20" height="16" rx="4"/>
    <path className="facet" d="M2 9V8q0-4 4-4h12q4 0 4 4v1Z"/>
    <path className="cut" d="m6 12 3 2.5L6 17m6 0h5"/>
  </>,
  stats: <>
    <rect x="2" y="13" width="5" height="8" rx="2"/>
    <rect x="9.5" y="8" width="5" height="13" rx="2"/>
    <rect className="facet" x="17" y="3" width="5" height="18" rx="2"/>
    <path className="cut" d="M3 8 10 3M7 3h3v3"/>
  </>,
  settings: <>
    <rect x="2" y="2" width="20" height="20" rx="6"/>
    <path className="facet" d="M3 7h18M3 13h18M3 18h18"/>
    <path className="cut" d="M4 7h4m4 0h8M4 13h9m4 0h3M4 18h2m4 0h10"/>
    <circle cx="10" cy="7" r="2" fill="var(--accent)"/>
    <circle cx="15" cy="13" r="2" fill="var(--accent)"/>
    <circle cx="8" cy="18" r="2" fill="var(--accent)"/>
  </>,
};

function glyph(form: ReactNode) {
  return function NavigationGlyph({size}: {size: number}) {
    return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="nav-glass"
      stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" strokeLinecap="round">{form}</svg>;
  };
}

export const HomeGlyph = glyph(forms.home);
export const PathGlyph = glyph(forms.path);
export const CodeGlyph = glyph(forms.code);
export const StatsGlyph = glyph(forms.stats);
export const SettingsGlyph = glyph(forms.settings);
