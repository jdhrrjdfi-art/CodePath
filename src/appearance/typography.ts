import { t } from "../i18n/locale";
export const interfaceFonts = {
  system: { get title() { return t("Системный"); }, stack: '"Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif' },
  manrope: { title: 'Manrope', stack: '"CodePath Manrope", sans-serif' },
  golos: { title: 'Golos Text', stack: '"CodePath Golos Text", sans-serif' },
  comfortaa: { title: 'Comfortaa', stack: '"CodePath Comfortaa", sans-serif' },
  serif: { get title() { return t('С засечками'); }, stack: 'Georgia, "Noto Serif", serif' },
  mono: { get title() { return t('Моноширинный'); }, stack: '"JetBrains Mono", "Cascadia Mono", monospace' },
  custom: { get title() { return t('Свой шрифт'); }, stack: '"CodePath Custom Font", "Segoe UI", sans-serif' },
};
export type InterfaceFont = keyof typeof interfaceFonts;
export const headingWeights = [500, 600, 650, 700, 800, 900] as const;
export interface TypographyPreferences {
  font: InterfaceFont;
  headingFont: InterfaceFont | 'inherit';
  bodyWeight: number;
  headingWeight: number;
}
export function typographyPreferences(input?: Partial<TypographyPreferences>): TypographyPreferences {
  return {
    font: input?.font && Object.hasOwn(interfaceFonts, input.font) ? input.font : 'system',
    headingFont: 'inherit',
    bodyWeight: 400,
    headingWeight: input?.font === 'golos' ? 650 : 900,
  };
}
export function typographyTokens(input?: Partial<TypographyPreferences>) {
  const value = typographyPreferences(input);
  return {
    '--font-sans': interfaceFonts[value.font].stack,
    '--font-heading': interfaceFonts[value.font].stack,
    '--font-body-weight': String(value.bodyWeight),
    '--font-heading-weight': String(value.headingWeight),
  };
}
