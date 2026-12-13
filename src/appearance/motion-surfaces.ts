import { motionTiming } from './motion-presets';
import { surfaceMotion } from './motion';

// Observe product surfaces, never editor mutations or individual keystrokes.
const surfaces = '[data-motion-item], .settings-section, .interest-home-heading, .interest-home-card, .daily-card, .path-course-card, .statistics-card, .statistics-section, .course-card, .skill-card, .stat-card, .progress-summary, .attempt-row, .empty-state, .dynamic-entry, .chapter-row, .playground-choice, .learning-overview-card, .program-outline > li';
const excluded = '.monaco-editor, .monaco-container, .interaction-feedback-layer, .app-backdrop, [data-motion-ignore]';
export function installMotionSurfaces() {
  const pending = new Set<Element>(), seen = new WeakSet<Element>();
  const disclosures = new Map<HTMLDetailsElement, { opening: boolean; finish: () => void }>();
  let disposed = false;
  const eligible = () => !disposed && !document.hidden && document.documentElement.dataset.motion === 'on' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const intersection = new IntersectionObserver(entries => {
    let index = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      intersection.unobserve(entry.target); pending.delete(entry.target);
      if (!eligible()) continue;
      const level = document.documentElement.dataset.motionLevel;
      const delay = level === 'minimal' ? 0 : Math.min(index++ * (level === 'rich' ? 68 : 42), 240);
      surfaceMotion(entry.target, 'item', delay);
      const fill = entry.target.querySelector('.path-course-progress > span, .accuracy-track > span');
      if (fill) surfaceMotion(fill, 'progress', delay + 90);
    }
  // Start just outside the viewport, including the area revealed as mobile
  // browser chrome retracts. A negative bottom margin made visible tiles jump.
  }, { threshold: 0, rootMargin: "72px 0px 140px 0px" });
  function scan(node: Element) {
    if (node.closest(excluded)) return;
    const elements = [...(node.matches(surfaces) ? [node] : []), ...node.querySelectorAll(surfaces)];
    for (const element of elements) {
      if (seen.has(element) || element.closest(excluded)) continue;
      seen.add(element);
      // Content is visible without JS and remains immediately usable during entry.
      pending.add(element); intersection.observe(element);
    }
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.target instanceof Element && record.target.closest(excluded)) continue;
      for (const node of record.addedNodes) if (node instanceof Element) scan(node);
    }
    for (const element of pending) if (!element.isConnected) { intersection.unobserve(element); pending.delete(element); }
    for (const [element, effect] of disclosures) if (!element.isConnected) effect.finish();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  scan(document.body);
  function disclosure(event: MouseEvent) {
    if (event.defaultPrevented || !(event.target instanceof Element) || !eligible() || document.documentElement.dataset.motionLevel === 'minimal') return;
    const summary = event.target.closest('summary'), element = summary?.parentElement;
    if (!(element instanceof HTMLDetailsElement) || element.closest('[inert], [data-motion-ignore]') || event.target.closest('a, button, input, select')) return;
    // Editor-containing disclosures use native layout; moving their viewport harms hit testing.
    if (element.querySelector('iframe, .monaco-editor, .monaco-container')) return;
    event.preventDefault();
    const previous = disclosures.get(element), opening = !(previous?.opening ?? element.open);
    const from = element.getBoundingClientRect().height;
    previous?.finish();
    element.open = true;
    const originalOverflow = element.style.overflow;
    let frame = 0, animation: Animation | undefined;
    const finish = () => {
      cancelAnimationFrame(frame); animation?.cancel();
      element.style.overflow = originalOverflow; element.open = opening;
      if (disclosures.get(element)?.finish === finish) disclosures.delete(element);
    };
    disclosures.set(element, { opening, finish });
    frame = requestAnimationFrame(() => {
      if (!element.isConnected || !eligible()) { finish(); return; }
      const root = document.documentElement, timing = motionTiming(root.dataset.motionLevel, root.dataset.motionStyle, root.dataset.motionSpeed);
      const to = opening ? element.getBoundingClientRect().height : summary!.getBoundingClientRect().height + parseFloat(getComputedStyle(element).paddingTop || '0') + parseFloat(getComputedStyle(element).paddingBottom || '0') + parseFloat(getComputedStyle(element).borderTopWidth || '0') + parseFloat(getComputedStyle(element).borderBottomWidth || '0');
      element.style.overflow = 'hidden';
      animation = element.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: timing.duration * (element.matches('.path-module') ? 1.55 : 1), easing: timing.easing });
      animation.id = 'codepath-disclosure';
      void animation.finished.then(finish, () => {});
    });
  }
  document.addEventListener('click', disclosure);
  const toggle = (event: Event) => {
    if (event.target instanceof HTMLDetailsElement && event.target.open && !disclosures.has(event.target) && eligible()) surfaceMotion(event.target, 'reveal');
  };
  document.addEventListener('toggle', toggle, true);
  const finishDisclosures = () => { for (const effect of [...disclosures.values()]) effect.finish(); };
  const preference = new MutationObserver(finishDisclosures);
  preference.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-motion-level', 'data-motion-style', 'data-motion-speed'] });
  const visibility = () => { if (document.hidden) finishDisclosures(); };
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  document.addEventListener('visibilitychange', visibility); media.addEventListener('change', finishDisclosures);
  return () => { disposed = true; observer.disconnect(); preference.disconnect(); intersection.disconnect(); pending.clear(); finishDisclosures(); document.removeEventListener('click', disclosure); document.removeEventListener('toggle', toggle, true); document.removeEventListener('visibilitychange', visibility); media.removeEventListener('change', finishDisclosures); };
}
