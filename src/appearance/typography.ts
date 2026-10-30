import { t } from "../i18n/locale";
export const interfaceFonts = {
  system: { get title() { return t("Системный"); }, stack: '"Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif' },
  manrope: { title: 'Manrope', stack: '"CodePath Manrope", sans-serif' },
  golos: { title: 'Golos Text', stack: '"CodePath Golos Text", sans-serif' },
  comfortaa: { title: 'Comfortaa', stack: '"CodePath Comfortaa", sans-serif' },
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
    headingFont: input?.headingFont && (input.headingFont === 'inherit' || Object.hasOwn(interfaceFonts, input.headingFont)) ? input.headingFont : 'inherit',
    bodyWeight: [400, 450, 500].includes(input?.bodyWeight ?? 0) ? input!.bodyWeight! : 400,
    headingWeight: (input?.headingWeight ?? 0) > 900 ? 900 : headingWeights.includes(input?.headingWeight as typeof headingWeights[number]) ? input!.headingWeight! : 650,
  };
}
export function typographyTokens(input?: Partial<TypographyPreferences>) {
  const value = typographyPreferences(input);
  const headingFont = value.headingFont === 'inherit' ? value.font : value.headingFont;
  const maximumWeight = headingFont === 'comfortaa' ? 700 : headingFont === 'manrope' ? 800 : 900;
  return {
    '--font-sans': interfaceFonts[value.font].stack,
    '--font-heading': interfaceFonts[value.headingFont === 'inherit' ? value.font : value.headingFont].stack,
    '--font-body-weight': String(value.bodyWeight),
    '--font-heading-weight': String(Math.min(value.headingWeight, maximumWeight)),
  };
}
