import { describe, expect, it } from 'vitest';
import { brightnessFromWheelPointer, colorFromHsv, hsvFromWheelPointer } from '../appearance/color-wheel';

describe('custom accent wheel coordinates', () => {
  const rect = { left: 10, top: 20, width: 200, height: 200 };
  it('maps the exact center to neutral saturation and the edge to full saturation', () => {
    const base = { h: 180, s: 1, v: 1 };
    expect(hsvFromWheelPointer(110, 120, rect, base)).toMatchObject({ s: 0, v: 1 });
    expect(hsvFromWheelPointer(210, 120, rect, base).s).toBe(1);
    expect(hsvFromWheelPointer(160, 120, rect, base).s).toBeCloseTo(.5, 3);
    expect(colorFromHsv(180, hsvFromWheelPointer(110, 120, rect, base).s, 1)).toBe('#ffffff');
  });
  it('uses normalized coordinates and clamps outside the wheel', () => {
    const wide = { left: 0, top: 0, width: 240, height: 120 };
    expect(hsvFromWheelPointer(120, 60, wide, { h: 0, s: 1, v: 1 }).s).toBe(0);
    expect(hsvFromWheelPointer(400, 60, wide, { h: 0, s: 1, v: 1 }).s).toBe(1);
  });
  it('darkens linearly and reaches black at the bottom', () => {
    const top = brightnessFromWheelPointer(20, { top: 20, height: 200 });
    const middle = brightnessFromWheelPointer(120, { top: 20, height: 200 });
    const bottom = brightnessFromWheelPointer(220, { top: 20, height: 200 });
    expect(top).toBe(1);
    expect(brightnessFromWheelPointer(21, { top: 20, height: 200 })).toBe(1);
    expect(middle).toBeLessThan(top);
    expect(bottom).toBeLessThan(middle);
    expect(bottom).toBe(0);
    expect(brightnessFromWheelPointer(219, { top: 20, height: 200 })).toBe(0);
    expect(brightnessFromWheelPointer(999, { top: 20, height: 200 })).toBe(0);
  });
});
