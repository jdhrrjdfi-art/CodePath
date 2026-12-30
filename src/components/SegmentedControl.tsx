import { useRef, type ReactNode } from 'react';
import { useSelectionMotion } from '../appearance/motion';

export function SegmentedControl({ label, value, className, children }: {
  label: string; value: string; className: string; children: ReactNode;
}) {
  const group = useRef<HTMLDivElement>(null);
  useSelectionMotion(group, value, true);
  return <div className={className + ' segmented-control'} ref={group} role="group" aria-label={label}>
    <span aria-hidden="true" className="segment-indicator" />
    {children}
  </div>;
}
