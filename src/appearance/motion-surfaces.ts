import { motionTiming } from './motion-presets';
import { motionTiles, surfaceMotion } from './motion';

// Observe product surfaces, never editor mutations or individual keystrokes.
const surfaces = motionTiles + ', [data-motion-item], .settings-section, .interest-home-heading, .statistics-section, .attempt-row, .empty-state, .dynamic-entry, .chapter-row, .program-outline > li';
const excluded = '.monaco-editor, .monaco-container, .interaction-feedback-layer, .app-backdrop, [data-motion-ignore]';
export function installMotionSurfaces() {
  const pending = new Set<Element>(), seen = new WeakSet<Element>();
  const disclosures = new Map<HTMLDetailsElement, { opening: boolean; finish: () => void }>();
  let disposed = false;
  const eligible = () => !disposed && !document.hidden && document.documentElement.dataset.motion === 'on' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const intersection = new IntersectionObserver(entries => {
    const root = document.documentElement.dataset;
    const timing = motionTiming(root.motionLevel, root.motionStyle, root.motionSpeed);
    let index = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      intersection.unobserve(entry.target); pending.delete(entry.target);
      // The parent animates the whole grid during the step change.
      if (!eligible() || entry.target.closest('main.setup-main[inert], [data-glass-held]')) continue;
      const delay = timing.minimal ? 0 : Math.min(index++ * (timing.rich ? .12 : .09), .48) * timing.duration;
      surfaceMotion(entry.target, 'item', delay);
      const fill = entry.target.querySelector('.path-course-progress > span, .accuracy-track > span');
      if (fill) surfaceMotion(fill, 'progress', delay + timing.duration * .3);
    }
  // Start just outside the viewport, including the area revealed as mobile
  // browser chrome retracts. A negative bottom margin made visible tiles jump.
  }, { threshold: 0, rootMargin: "72px 0px 140px 0px" });
  function scan(node: Element) {
    if (node.closest(excluded)) return;
    const elements = [...(node.matches(surfaces) ? [node] : []), ...node.querySelectorAll(surfaces)];
    for (const element of elements) {
      if (seen.has(element) || element.closest(excluded) || element.parentElement?.hasAttribute('data-motion-list')) continue;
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
    // Measure both endpoints before paint. On a reversal the current height,
    // rather than either endpoint, is the start of the next leg.
    const from = parseFloat(getComputedStyle(element).height);
    previous?.finish();
    element.open = true;
    const originalOverflow = element.style.overflow;
    const style = getComputedStyle(element);
    const full = parseFloat(style.height);
    const closed = summary!.offsetHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
      + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    const to = opening ? full : closed;
    const root = document.documentElement.dataset;
    const timing = motionTiming(root.motionLevel, root.motionStyle, root.motionSpeed);
    const distance = Math.min(1, Math.abs(to - from) / Math.max(1, full - closed));
    if (!Number.isFinite(distance) || Math.abs(to - from) < .5) { element.open = opening; return; }
    element.style.overflow = 'hidden';
    const animation = element.animate([{ height: from + 'px' }, { height: to + 'px' }], {
      duration: timing.duration * (element.matches('.path-module') ? 1.32 : 1) * Math.max(.38, Math.sqrt(distance)),
      easing: timing.easing,
    });
    animation.id = 'codepath-disclosure';
    const finish = () => {
      if (disclosures.get(element)?.finish !== finish) return;
      disclosures.delete(element);
      animation.cancel();
      element.style.overflow = originalOverflow;
      element.open = opening;
    };
    disclosures.set(element, { opening, finish });
    void animation.finished.then(finish, finish);
  }
  document.addEventListener('click', disclosure);
  const toggle = (event: Event) => {
    if (event.target instanceof HTMLDetailsElement && event.target.open && !disclosures.has(event.target) && eligible()) surfaceMotion(event.target, 'reveal');
  };
  document.addEventListener('toggle', toggle, true);
  const finishDisclosures = () => { for (const effect of [...disclosures.values()]) effect.finish(); };
  const preference = new MutationObserver(finishDisclosures);
  preference.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-motion-level'] });
  const visibility = () => { if (document.hidden) finishDisclosures(); };
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  document.addEventListener('visibilitychange', visibility); media.addEventListener('change', finishDisclosures);
  return () => { disposed = true; observer.disconnect(); preference.disconnect(); intersection.disconnect(); pending.clear(); finishDisclosures(); document.removeEventListener('click', disclosure); document.removeEventListener('toggle', toggle, true); document.removeEventListener('visibilitychange', visibility); media.removeEventListener('change', finishDisclosures); };
}
