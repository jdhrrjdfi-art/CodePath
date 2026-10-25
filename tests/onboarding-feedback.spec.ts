import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { selectDesignOption } from './select-helpers';

test('visible choice surfaces animate over time without moving touch targets or retaining deselected borders', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).choiceAnimations = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = original.apply(this, args);
      (window as any).choiceAnimations.push({ target: this, animation }); return animation;
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Группа: Веб-разработка', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  const captures = [];
  for (const level of ['minimal', 'standard', 'rich']) {
    await page.goto('/#/settings');
    await selectDesignOption(page, 'Выразительность анимаций', level);
    await page.goto('/#/onboarding');
    const checkbox = page.getByRole('checkbox', { name: 'Python', exact: true });
    const card = page.locator('[data-interest="language:python"]');
    await page.evaluate(() => document.getAnimations().forEach(animation => animation.finish()));
    await checkbox.check();
    const sample = await page.evaluate(() => {
      const entry = (window as any).choiceAnimations.findLast((item: any) => item.target.matches('.choice-card') && !item.animation.id && item.animation.effect.getKeyframes().some((frame: Keyframe) => frame.boxShadow));
      const element = entry.target as HTMLElement, animation = entry.animation as Animation;
      for (const other of element.getAnimations()) if (other !== animation) other.finish();
      const duration = Number(animation.effect!.getTiming().duration);
      animation.pause(); animation.currentTime = duration * .1;
      const first = getComputedStyle(element).boxShadow, before = element.getBoundingClientRect().toJSON();
      animation.currentTime = duration * .7;
      const second = getComputedStyle(element).boxShadow, after = element.getBoundingClientRect().toJSON();
      animation.play(); return { first, second, before, after, duration, target: element.className };
    });
    expect(sample.first).not.toBe(sample.second); expect(sample.before).toEqual(sample.after); expect(sample.target).toContain('choice-card');
    captures.push({ level, ...sample });
    await checkbox.uncheck();
    await expect(card).toHaveCSS('box-shadow', 'none');
  }
  expect(captures.map(item => item.duration)).toEqual([110, 240, 360].map(duration => duration * .65));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const before = await page.evaluate(() => (window as any).choiceAnimations.length);
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  expect(await page.evaluate(() => (window as any).choiceAnimations.length)).toBe(before);
  await writeFile('test-results/choice-motion-frames.json', JSON.stringify(captures, null, 2));
});

test('three real audio presets render stronger finite signals, keep voice headroom and obey mute', async ({ page }) => {
  await page.goto('/'); const captures = [];
  for (const preset of ['soft', 'glass', 'arcade']) {
    await page.evaluate(async preset => {
      const module = await import('/src/audio/interface-sounds.ts?audio-proof=' + preset);
      const offline = new OfflineAudioContext(1, 44100, 44100);
      window.AudioContext = class {
        state = 'running'; currentTime = 0; destination = offline.destination;
        createGain() { return offline.createGain(); }
        createBuffer(channels: number, length: number, rate: number) { return offline.createBuffer(channels, length, rate); }
        createBufferSource() { return offline.createBufferSource(); }
        sampleRate = offline.sampleRate;
      } as any;
      const button = document.createElement('button'); button.id = 'audio-proof'; button.textContent = 'Audio proof';
      button.style.cssText = 'position:fixed;left:10px;top:10px;z-index:1000';
      button.onclick = async () => {
        await module.prepareSound({ enabled: true, volume: 1, preset, interactions: true, learning: true });
        const first = module.playSound('preview'), second = module.playSound('lesson'), third = module.playSound('skill');
        module.playSound('selection');
        const blocked = module.playSound('selection');
        module.configureSound({ enabled: false, volume: 1, preset, interactions: true });
        const muted = module.playSound('selection');
        module.configureSound({ enabled: true, volume: 1, preset, interactions: true });
        const samples = (await offline.startRendering()).getChannelData(0);
        let peak = 0, energy = 0, active = 0;
        for (const sample of samples) { peak = Math.max(peak, Math.abs(sample)); energy += sample * sample; if (Math.abs(sample) > .0001) active++; }
        (window as any).audioProof = { preset, first, second, third, blocked, muted, peak, rms: Math.sqrt(energy / Math.max(1, active)) };
      }; document.body.append(button);
    }, preset);
    await page.locator('#audio-proof').click(); await page.waitForFunction(() => (window as any).audioProof);
    const result = await page.evaluate(() => { const value = (window as any).audioProof; delete (window as any).audioProof; document.getElementById('audio-proof')!.remove(); return value; });
    expect(result).toMatchObject({ first: true, second: true, third: true, blocked: false, muted: false });
    expect(result.peak).toBeLessThan(.93); expect(result.rms).toBeGreaterThan(.02); captures.push(result);
  }
  await writeFile('test-results/audio-headroom.json', JSON.stringify({ captures, physicalAndroidSpeakers: 'User device test pending' }, null, 2));
});
