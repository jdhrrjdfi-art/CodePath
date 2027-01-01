import { Component, cloneElement, createRef, type HTMLAttributes, type ReactElement } from 'react';
import { motionEnabled, trackLayoutMotion } from '../appearance/motion';
import { motionTiming } from '../appearance/motion-presets';

type Row = ReactElement<HTMLAttributes<HTMLElement>>;
type Props = Omit<HTMLAttributes<HTMLElement>, 'children'> & { as?: 'div' | 'nav'; swap?: boolean; children: Row[] };
type State = { rows: Row[] };
type Box = { x: number; y: number; width: number; height: number; opacity: string };

function positions(host: HTMLElement) {
  const base = host.getBoundingClientRect();
  const boxes = new Map<HTMLElement, Box>();
  for (const node of host.children) {
    if (!(node instanceof HTMLElement)) continue;
    const rect = node.getBoundingClientRect();
    boxes.set(node, {
      x: rect.x - base.x + host.scrollLeft - host.clientLeft,
      y: rect.y - base.y + host.scrollTop - host.clientTop,
      width: rect.width, height: rect.height, opacity: getComputedStyle(node).opacity,
    });
  }
  return boxes;
}

// Only keyed, native rows. Retain a removed row as inert presentation until
// its exit finishes. The remaining controls are already in their new tab order.
export class MotionList extends Component<Props, State, Map<HTMLElement, Box> | null> {
  private host = createRef<HTMLDivElement>();
  private moves = new Map<HTMLElement, Animation>();
  state: State = { rows: [] };

  static getDerivedStateFromProps({ children }: Props, { rows }: State): State {
    const keys = new Set(children.map(child => child.key));
    return { rows: [...children, ...rows.filter(row => !keys.has(row.key))] };
  }

  getSnapshotBeforeUpdate(previous: Props) {
    const rows = this.props.children;
    if (rows.length === previous.children.length && rows.every((row, i) => row.key === previous.children[i].key)) return null;
    return motionEnabled() ? positions(this.host.current!) : new Map<HTMLElement, Box>();
  }

  componentDidUpdate(_props: Props, _state: State, before: Map<HTMLElement, Box> | null) {
    if (!before) return;
    const host = this.host.current!;
    if (this.props.swap) host.dataset.replacing = '';
    const count = this.props.children.length;
    const rows = this.state.rows;
    if (!before.size && !motionEnabled()) {
      if (rows.length > count) this.setState({ rows: this.props.children });
      return;
    }
    const root = document.documentElement.dataset;
    const timing = motionTiming(root.motionLevel, root.motionStyle, root.motionSpeed);
    const nodes = Array.from(host.children) as HTMLElement[];
    // Interrupt only the rows that are coming back or changing position.
    for (const node of nodes.slice(0, count)) {
      this.moves.get(node)?.cancel();
      this.moves.delete(node);
    }
    const after = positions(host);
    const swap = this.props.swap && rows.length > count;
    const outgoing = nodes.slice(count).find(n=>n.dataset.swipeDirection);
    const direction = outgoing?.dataset.swipeDirection==='right' ? 1 : -1;
    const exitTime = Math.round(Math.min(430,Math.max(260,timing.duration*1.12)));
    nodes.forEach((node, i) => {
      const prev = before.get(node), next = after.get(node)!;
      const leaving = i >= count;
      const key = rows[i].key;
      let frames: Keyframe[], duration = timing.duration * 1.35;
      if (leaving && prev) {
        if (this.moves.get(node)?.id === 'codepath-list-exit') return;
        this.moves.get(node)?.cancel();
        const style = node.style;
        if (node.dataset.swipeDirection) style.translate='';
        style.setProperty('--row-x', prev.x + 'px');
        style.setProperty('--row-y', prev.y + 'px');
        style.setProperty('--row-w', prev.width + 'px');
        style.setProperty('--row-h', prev.height + 'px');
        frames = [{ opacity: prev.opacity, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px) scale(.985)' }];
        if (swap) {
          const sign=node.dataset.swipeDirection==='right'?1:-1;
          const remaining=node.dataset.swipeDirection ? Math.max(24,prev.width+12-sign*prev.x) : 72;
          frames = [{ opacity:prev.opacity, transform:'none' }, { opacity:0, transform:'translate3d('+sign*remaining+'px,0,0)' }];
        }
        duration = swap ? exitTime : timing.duration * .72;
      } else if (!prev) {
        frames = [{ opacity: 0, transform: 'translateY(9px) scale(.985)' }, { opacity: 1, transform: 'none' }];
      } else {
        const x = prev.x - next.x, y = prev.y - next.y;
        if (Math.hypot(x, y) < .5 && prev.opacity === '1') return;
        frames = [{ opacity: prev.opacity, transform: `translate(${x}px,${y}px)` }, { opacity: 1, transform: 'none' }];
      }
      const replacing = !prev && swap;
      if (replacing) {
        frames = [{opacity:0,transform:'translate3d('+(-direction*(outgoing?90:48))+'px,0,0)'},{opacity:1,transform:'none'}];
        duration = Math.min(500,Math.max(330,timing.duration*1.4));
      }
      const move = node.animate(frames, { duration, delay: replacing ? exitTime*.56 : 0, easing: swap ? 'cubic-bezier(.21,.66,.23,1)' : leaving ? 'ease-in' : timing.easing, fill: 'both' });
      move.id = leaving ? 'codepath-list-exit' : prev ? 'codepath-reorder' : 'codepath-list-enter';
      this.moves.set(node, move);
      trackLayoutMotion(move, () => {
        if (this.moves.get(node) !== move) return;
        this.moves.delete(node);
        move.cancel();
        if (leaving) this.setState(state => ({ rows: state.rows.filter(row => row.key !== key) }));
      });
    });
  }

  componentWillUnmount() {
    for (const move of this.moves.values()) move.cancel();
    this.moves.clear();
  }

  render() {
    const { as: Tag = 'div', children, swap: _swap, ...rest } = this.props;
    return <Tag {...rest} ref={this.host} data-motion-list="">
      {this.state.rows.map((row, i) => i < children.length ? row : cloneElement(row, { inert: true, 'aria-hidden': true }))}
    </Tag>;
  }
}
