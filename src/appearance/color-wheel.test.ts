import { describe, expect, it } from 'vitest';
import { brightnessFromWheelPointer, colorFromHsv, hsvFromColor, hsvFromWheelPointer } from './color-wheel';

const rect = { left: 10, top: 20, width: 200, height: 200 } as DOMRect;

describe('custom accent color controls', () => {
  it('keeps the center neutral and maps the hue wheel geometry consistently', () => {
    const center = hsvFromWheelPointer(110, 120, rect, { h: 180, s: 1, v: 1 });
    expect(center.s).toBe(0);
    expect(colorFromHsv(center.h, center.s, center.v)).toBe('#ffffff');
    const nearCenter = hsvFromWheelPointer(112, 120, rect, center);
    const channels = colorFromHsv(nearCenter.h, nearCenter.s, 1).slice(1).match(/../g)!.map(value => parseInt(value, 16));
    expect(Math.min(...channels)).toBeGreaterThan(245);
    expect(hsvFromWheelPointer(210, 120, rect, center).h).toBe(90);
    expect(hsvFromWheelPointer(110, 20, rect, center).h).toBe(0);
  });

  it('preserves neutral and primary colors through HSV conversion', () => {
    for (const hex of ['#ffffff', '#fefeff', '#ff0000', '#00ff00', '#0000ff', '#a020f0', '#ffff00', '#000000']) {
      const hsv = hsvFromColor(hex);
      expect(colorFromHsv(hsv.h, hsv.s, hsv.v)).toBe(hex);
    }
  });

  it('darkens monotonically across the entire track without an abrupt black snap', () => {
    const values = [0, .2, .4, .6, .8, 1].map(position => brightnessFromWheelPointer(rect.top + rect.height * position, rect));
    expect(values[0]).toBe(1);
    expect(values[5]).toBeCloseTo(.015, 5);
    expect(values.every((value, index) => index === 0 || value < values[index - 1])).toBe(true);
    expect(values[2]).toBeLessThan(.65);
    expect(values[4]).toBeGreaterThan(values[5]);
  });
});
