import { t } from "../i18n/locale";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { useExitPresence } from '../appearance/use-exit-presence';

export interface SelectOption { value: string; label: string; disabled?: boolean }
export function Select({ label, value, options, onChange, disabled = false }: {
  label: string; value: string; options: SelectOption[]; onChange: (value: string) => void; disabled?: boolean;
}) {
  const id = useId(), trigger = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const present = useExitPresence(open, menu);
  const [position, setPosition] = useState({ left: 12, top: 12, width: 240, maxHeight: 280 });
  const search = useRef({ text: '', at: 0 });
  const available = options.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0);
  const selected = options.findIndex(option => option.value === value);
  function show(direction = 1) {
    if (disabled || !available.length) return;
    setActive(available.includes(selected) ? selected : direction > 0 ? available[0] : available[available.length - 1]);
    search.current.text = ''; setOpen(true);
  }
  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value); setOpen(false); trigger.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!present || !trigger.current || !menu.current) return;
    function place(event?: Event) {
    if (event?.target instanceof Node && menu.current?.contains(event.target)) return;
    if (!trigger.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const viewport = window.visualViewport;
    const height = viewport?.height ?? innerHeight, offsetTop = viewport?.offsetTop ?? 0;
    const bottom = height + offsetTop - rect.bottom - 12, above = rect.top - offsetTop - 12;
    const desired = Math.min(288, options.length * 44 + 12);
    const upwards = bottom < desired && above > bottom;
    const maxHeight = Math.max(44, Math.min(desired, upwards ? above : bottom));
    if (menu.current) menu.current.dataset.side = upwards ? 'above' : 'below';
    setPosition({ left: Math.max(12, Math.min(rect.left, innerWidth - Math.min(rect.width, innerWidth - 24) - 12)),
      top: upwards ? Math.max(offsetTop + 12, rect.top - maxHeight - 6) : rect.bottom + 6,
      width: Math.min(rect.width, innerWidth - 24), maxHeight });
    }
    place();
    menu.current.showPopover?.();
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      if (menu.current?.matches(':popover-open')) menu.current.hidePopover();
      window.removeEventListener('resize', place); document.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
    };
  }, [present, options.length]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !trigger.current?.contains(event.target) && !menu.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true); document.removeEventListener('focusin', outside, true);
    };
  }, [open]);
  useEffect(() => { if (open) menu.current?.querySelector('[data-highlighted="true"]')?.scrollIntoView({ block: 'nearest' }); }, [open, active]);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Tab') { setOpen(false); return; }
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); return; }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (!open) { show(event.key === 'ArrowUp' || event.key === 'End' ? -1 : 1); return; }
      const current = available.indexOf(active);
      setActive(event.key === 'Home' ? available[0] : event.key === 'End' ? available[available.length - 1]
        : available[(current + (event.key === 'ArrowDown' ? 1 : available.length - 1)) % available.length]); return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); if (open) choose(active); else show(); return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const now = performance.now();
      const prefix = open && now - search.current.at <= 700 ? search.current.text + event.key : event.key;
      // Opening resets the previous search, not the key that opened the list.
      if (!open) show();
      search.current = { text: prefix, at: now };
      const index = available.find(index => options[index].label.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase()));
      if (index !== undefined) setActive(index);
    }
  }
  return <span className="design-select">
    <button ref={trigger} type="button" role="combobox" aria-label={label} aria-controls={open ? id : undefined} aria-haspopup="listbox"
      aria-expanded={open} aria-activedescendant={open ? id + '-' + active : undefined} disabled={disabled}
      className="select-trigger" onKeyDown={keyDown} onClick={() => open ? setOpen(false) : show()}>
      <span>{options[selected]?.label ?? t("Выбери вариант")}</span><ChevronDown size={17} aria-hidden="true" />
    </button>
    {present && createPortal(<div ref={menu} id={id} role="listbox" aria-label={label} popover="manual"
      className="select-menu" style={position} inert={!open}>
      {options.map((option, index) => <div key={option.value} id={id + '-' + index} role="option"
        aria-selected={value === option.value} aria-disabled={option.disabled || undefined} data-highlighted={active === index} data-value={option.value}
        className="select-option" onPointerMove={() => { if (!option.disabled) setActive(index); }}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
        <span>{option.label}</span>{value === option.value && <Check size={16} aria-hidden="true" />}
      </div>)}
    </div>, trigger.current?.closest('dialog') ?? document.body)}
  </span>;
}
