export type WorkbenchLayout = 'study' | 'columns';
export interface WorkbenchPreferences { version: 1; layout: WorkbenchLayout }

export function workbenchPreferences(value?: unknown): WorkbenchPreferences {
  const stored = value && typeof value === 'object' ? value as Partial<WorkbenchPreferences> : undefined;
  return { version: 1, layout: stored?.version === 1 && stored.layout === 'columns' ? 'columns' : 'study' };
}
