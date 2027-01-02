import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('toolbar switches the resolved system theme and ignores taps in the gap', async ({page}) => {
  await page.emulateMedia({colorScheme:'dark'});
  await seedSyntheticProfile(page,{theme:'system'});
  await page.goto('/#/');
  const toggle = page.locator('.topbar button[data-palette-control]');
  await expect(toggle).toHaveAccessibleName('Включить светлую тему');
  await expect(page.locator('meta[name=darkreader-lock]')).toHaveCount(1);
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  const wave = page.locator('.home-palette');
  await wave.evaluate(el => el.getAnimations()[0].pause());
  await page.locator('.topbar-actions').dispatchEvent('pointerdown');
  await expect(wave).toHaveCount(1);
  await wave.evaluate(el => el.getAnimations()[0].finish());
  await expect(wave).toHaveCount(0);
  await expect(page.locator('h1').first()).toHaveCSS('color','rgb(34, 43, 54)');
});

test('light glass stays light under browser auto-darkening', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'Auto-dark emulation uses CDP');
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setAutoDarkModeOverride', {enabled:true});
  await seedSyntheticProfile(page, {theme:'light'});
  await page.goto('/#/');
  await expect(page.locator('.home-advice-card').first()).toBeVisible();
  await expect(page.locator('html')).toHaveCSS('color-scheme', /^(light only|only light)$/);
  // Auto-dark changes painted pixels even when the computed CSS colours match.
  const png = await page.screenshot({clip:{x:0,y:0,width:48,height:24}});
  const mean = await page.evaluate(async data => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.drawImage(image,0,0,1,1);
    const [r,g,b] = ctx.getImageData(0,0,1,1).data;
    return (r + g + b) / 3;
  }, png.toString('base64'));
  expect(mean).toBeGreaterThan(150);
  expect(mean).toBeLessThan(235);
});

test('light icon lenses and elastic card backgrounds work across sections', async ({page}) => {
  await seedSyntheticProfile(page, {theme:'light'});
  await page.setViewportSize({width:1440,height:920});
  await page.goto('/#/');
  for (const selector of ['.nav-item .nav-glass','.sidebar-limit-heading svg']) {
    await expect(page.locator(selector).first()).toHaveCSS('backdrop-filter', 'none');
  }
  for (const selector of ['.topbar .icon-button','.interest-home-icon','.advice-symbol','.advice-dismiss']) {
    await expect(page.locator(selector).first()).toHaveCSS('backdrop-filter', /cp-glass-icon/);
  }
  for (const [path, selector] of [
    ['', '.home-advice-card'], ['', '.sidebar-hour-limit'], ['learn', '.path-personal-program'],
    ['progress', '.statistics-intro,.statistics-card'], ['settings', '.settings-section:not(.onboarding-ai-settings)']
  ]) {
    if (path) await page.goto('/#/' + path);
    const tile = page.locator(selector).first();
    await tile.hover({position:{x:16,y:16}});
    const rect = (await tile.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(rect.x + 100, rect.y + 18, {steps:6});
    await expect(tile).toHaveAttribute('data-glass-pull', '');
    await expect.poll(() => tile.evaluate(e => parseFloat(getComputedStyle(e).translate))).toBeGreaterThan(4);
    await page.mouse.up();
    await expect(tile).not.toHaveAttribute('data-glass-held','');
  }
});

test('dragging cards and ordinary buttons stretches them without exposing the hidden action', async ({ page }) => {
  await seedSyntheticProfile(page, { theme: 'dark' });
  await page.goto('/#/');
  const card = page.locator('.interest-home-card').first();
  const action = card.locator('.card-progress > button');
  await expect(action).toBeEnabled();
  const initial = page.url();
  for (const control of [card, page.locator('.profile-identity').first()]) {
    await control.hover();
    const rect = (await control.boundingBox())!;
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    await page.mouse.down();
    await page.mouse.move(x + rect.width / 2 + 50, y, { steps: 8 });
    await expect(control).toHaveAttribute('data-glass-pull', '');
    await expect.poll(async () => (await control.boundingBox())!.width).toBeGreaterThan(rect.width + 5);
    await expect.poll(async () => parseFloat(await control.evaluate(e => getComputedStyle(e).translate))).toBeGreaterThan(6);
    await expect(action).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(action).toHaveCSS('transform', 'none');
    await page.mouse.up();
    await expect.poll(async () => Math.abs((await control.boundingBox())!.width - rect.width)).toBeLessThan(.5);
    await expect(page.locator('[data-glass-held],[data-glass-pull]')).toHaveCount(0);
    expect(page.url()).toBe(initial);
  }
});

test('glass follows a reversal, settles after release and refits the new viewport', async ({ page }) => {
  await seedSyntheticProfile(page, { theme: 'dark' });
  await page.goto('/#/');
  const card = page.locator('.interest-home-card').first();
  await expect(card.locator('feDisplacementMap')).toHaveCount(1);
  await expect(card.locator('feComposite')).toHaveCount(0);
  const fitted = () => card.evaluate(el => {
    const filter = el.querySelector('filter')!;
    const image = new Image();
    image.src = filter.querySelector('feImage')!.getAttribute('href')!;
    return image.decode().then(() => getComputedStyle(el).backdropFilter.includes(filter.id) &&
      image.naturalWidth === Math.ceil((el as HTMLElement).offsetWidth / 2) &&
      image.naturalHeight === Math.ceil((el as HTMLElement).offsetHeight / 2));
  });
  await card.hover();
  await expect.poll(fitted).toBe(true);
  const rect = (await card.boundingBox())!;
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
  const translation = () => card.evaluate(el => parseFloat(getComputedStyle(el).translate) || 0);
  await page.mouse.down();
  await page.mouse.move(x + 130, y, { steps: 4 });
  await expect.poll(translation).toBeGreaterThan(7);
  await page.mouse.move(x - 130, y, { steps: 4 });
  await expect.poll(translation).toBeLessThan(-7);
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await expect.poll(translation).toBe(0);
  await expect(card).not.toHaveAttribute('data-glass-pull', '');
  await page.setViewportSize({ width: 390, height: 820 });
  await expect.poll(fitted).toBe(true);
});

test('glass tracks the pressed tile, releases on cancellation and respects reduced motion', async ({ page }) => {
  await page.goto('/#/onboarding?welcome=1');
  await page.getByRole('button', { name: 'Начать настройку' }).click();
  const tile = page.locator('.language-group-card').first();
  await expect(tile).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-welcome-transition', 'true');
  await tile.hover();
  const bounds = (await tile.boundingBox())!;
  const left = bounds.x + 20, y = bounds.y + bounds.height / 2;
  await page.mouse.move(left, y);
  // Hover must not continuously repaint the tile or move a spotlight.
  await page.mouse.move(left, y + 16);
  expect(await tile.evaluate(el => el.style.getPropertyValue('--glass-contact'))).toBe('');
  await page.mouse.down();
  await expect(tile).toHaveAttribute('data-glass-held', '');
  await expect.poll(async () => (await tile.boundingBox())!.width).toBeGreaterThan(bounds.width + 1);
  const first = await tile.evaluate(el => getComputedStyle(el).getPropertyValue('--glass-contact'));
  await page.mouse.move(left + 70, y + 8);
  await expect.poll(() => tile.evaluate(el => getComputedStyle(el).getPropertyValue('--glass-contact'))).not.toBe(first);
  await expect.poll(() => tile.evaluate(el => getComputedStyle(el).getPropertyValue('--glass-light'))).toBe('4%');
  await tile.dispatchEvent('pointercancel', { isPrimary: true });
  await expect(page.locator('[data-glass-held]')).toHaveCount(0);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await tile.boundingBox())!.width - bounds.width)).toBeLessThan(.5);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tile.hover();
  expect(await tile.evaluate(el => el.style.getPropertyValue('--glass-contact'))).toBe('');
  await page.mouse.down();
  await expect(page.locator('[data-glass-held]')).toHaveCount(0);
  expect(await tile.evaluate(el => el.getAnimations().some(a => a.id === 'codepath-press'))).toBe(false);
  await page.mouse.up();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
});

test('glass stays on the background in both themes and fits a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/?preview=home#/');
  const card = page.locator('.home-advice-card').first();
  await expect(card).toBeVisible();
  for (const theme of ['dark', 'light']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) {
      await page.locator('.topbar [data-palette-control]').first().click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    }
    await expect(card).toHaveCSS('backdrop-filter', /blur\(.+cp-glass-rim/);
    await expect(card).toHaveCSS('filter', 'none');
    await expect(card).toHaveCSS('background-image', /radial-gradient/);
    for (const selector of ['.home-advice-card','.nav-item','.sidebar-hour-limit']) {
      const rim = await page.locator(selector).first().evaluate(el => getComputedStyle(el, '::before').content);
      expect(rim).toBe('none');
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await expect(page.locator('#cp-glass-rim feDisplacementMap')).toHaveCount(1);
});

test('home glass remains visible during a theme change and loading stays inside its own card', async ({ page }) => {
  await seedSyntheticProfile(page, {theme: 'dark'});
  await page.goto('/#/');
  const card = page.locator('.interest-home-card').first();
  await expect(card).toBeVisible();
  await page.locator('.topbar [data-palette-control]').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.palette-ui-group')).toHaveCount(0);
  await expect(card).toHaveCSS('backdrop-filter', /cp-glass-rim/);
  await expect(page.locator('html')).not.toHaveAttribute('data-home-reveal', 'true');
  await expect(page.locator('.app-shell')).toHaveCSS('opacity','1');
  const toggle = page.locator('.topbar [data-palette-control]').first();
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).not.toHaveAttribute('data-home-reveal', 'true');
  await expect(page.locator('.app-shell')).toHaveCSS('opacity','1');
  // Recreate the loading layout without a model call or changes to user data.
  const sizes = await card.evaluate(el => {
    const grid = el.parentElement!;
    grid.classList.remove('single-interest');
    const peer = el.cloneNode(true) as HTMLElement;
    peer.querySelector('svg[focusable=false] defs')?.parentElement?.remove();
    grid.append(peer);
    const before = peer.offsetHeight;
    el.querySelector('.card-progress')!.insertAdjacentHTML('beforeend',
      '<section class="generation-progress"><div class="lesson-progress-loading"><p role="status">Модель создаёт материал</p></div><button class="button">Остановить</button></section>');
    return [before,peer.offsetHeight,el.querySelector('.generation-progress')!.getBoundingClientRect().height];
  });
  expect(sizes[1]).toBe(sizes[0]);
  expect(sizes[2]).toBeLessThan(80);
});

test('glass matches home on path, courses, playground, progress and settings', async ({ page }) => {
  await seedSyntheticProfile(page, {theme:'dark'});
  const surface = async (selector: string) => page.locator(selector).first().evaluate(el => {
    const style = getComputedStyle(el);
    return [style.backgroundColor,style.borderTop,style.borderRadius,style.boxShadow,style.backdropFilter.split(' ')[0]];
  });
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:844});
    await page.goto('/#/');
    // A viewport change can replace a running transition. Wait for the live card to settle.
    await expect.poll(() => page.locator('.interest-home-card').first().evaluate(el =>
      el.getAnimations().filter(a => a instanceof CSSTransition && a.playState === 'running').length
    )).toBe(0);
    const home = await surface('.interest-home-card');
    for (const [path, selector] of [
      ['learn','.path-personal-program'], ['learn/courses/web-workshop','.course-header-card'],
      ['playground','.playground-choice'], ['progress','.statistics-intro,.statistics-card'],
      ['settings','.settings-section:not(.onboarding-ai-settings)']
    ]) {
      await page.goto('/#/' + path);
      await expect.poll(() => surface(selector), {message: selector}).toEqual(home);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        {message: path + ' at ' + width}).toBeLessThanOrEqual(0);
    }
    if (width === 1440) {
      await page.goto('/#/');
      await page.locator('.topbar [data-palette-control]').first().click();
      await expect(page.locator('html')).toHaveAttribute('data-theme','light');
      await expect(page.locator('.home-palette')).toHaveCount(0);
    }
  }
});

test('theme wave keeps the header fixed and the keyboard shortcut out of the frame', async ({page}) => {
  await seedSyntheticProfile(page,{theme:'dark'});
  await page.goto('/#/');
  const skip = page.locator('.skip-link');
  const header = page.locator('.topbar');
  await expect(header).toBeVisible();
  const y = (await header.boundingBox())!.y;
  for (const theme of ['light','dark']) {
    await page.locator('.topbar button[data-palette-control]').first().click();
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    await expect(page.locator('.home-palette')).toHaveCount(1);
    expect(await skip.evaluate(el => el.getBoundingClientRect().height)).toBe(0);
    expect((await header.boundingBox())!.y).toBe(y);
    await expect(page.locator('.home-palette')).toHaveCount(0);
    expect((await header.boundingBox())!.y).toBe(y);
  }
  await skip.focus();
  await expect(skip).toBeInViewport();
  await skip.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  expect(await skip.evaluate(el => el.getBoundingClientRect().height)).toBe(0);
});

test('glass over a striped background stays blurred ahead of the theme wave', async ({page}) => {
  await seedSyntheticProfile(page,{theme:'light'});
  // Clear glass defaults to 0%. Verify the setting before measuring actual blur.
  await page.locator('.glass-details summary').click();
  const blur=page.locator('#glass-blur');
  await expect(blur).toHaveValue('0');
  await blur.press('PageUp');
  await blur.press('PageUp');
  await blur.press('PageUp');
  await expect(blur).toHaveValue('30');
  await page.goto('/#/');
  const card = page.locator('.home-advice-card').first();
  await expect(card).toBeVisible();
  await page.addStyleTag({content:`
    .app-backdrop::after {
      content:"";position:absolute;inset:0;z-index:4;
      background:repeating-linear-gradient(70deg,#101010 0 12px,#fff 12px 25px);
    }
  `});
  await card.evaluate(async el => {
    await Promise.all(el.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity)
      .map(a => a.finished.catch(() => {})));
  });
  const box = (await card.boundingBox())!;
  const sample = async () => {
    const shot = await page.screenshot({scale:'css',clip:{x:box.x+28,y:box.y+10,width:box.width-56,height:6}});
    return page.evaluate(async png => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + png;
      await image.decode();
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.canvas.width = image.width;
      ctx.drawImage(image,0,0);
      const row = ctx.getImageData(0,3,image.width,1).data;
      let contrast = 0;
      for(let i=4;i<row.length;i+=4) contrast += (row[i]-row[i-4])**2;
      return Math.sqrt(4*contrast/row.length);
    },shot.toString('base64'));
  };
  // Wait for the SVG displacement image to decode after injecting the stripes.
  await expect.poll(sample).toBeLessThan(28);
  const before = await sample();
  await page.locator('.topbar button[data-palette-control]').click();
  await page.locator('.home-palette').evaluate(el => {
    const a = el.getAnimations()[0];
    a.pause();
    a.currentTime = Number(a.effect!.getTiming().duration)*.2;
  });
  const during = await sample();
  expect(before).toBeLessThan(28);
  expect(before).toBeGreaterThan(2);
  expect(Math.abs(during-before)).toBeLessThan(3);
});

test('theme wave keeps the old wallpaper colours until the edge passes in both directions', async ({page}) => {
  await page.addInitScript(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {
      const shadow = attach.call(this,options);
      if (this.classList.contains('home-palette')) Object.assign(this,{testScene:shadow});
      return shadow;
    };
  });
  await seedSyntheticProfile(page,{theme:'light'});
  await page.goto('/#/');
  const button = page.locator('.topbar button[data-palette-control]');
  await expect(button).toBeVisible();
  for (const theme of ['dark','light']) {
    const sample = await button.evaluate(toggle => {
      const live = document.querySelector<HTMLCanvasElement>('.app-backdrop-canvas')!;
      // Integrated opacity measures the ink of the moving bands independently
      // of where the particles and curves happen to be on the screen.
      const ink = (canvas: HTMLCanvasElement) => {
        const pixels = canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
        let sum = 0;
        for(let i=3;i<pixels.length;i+=4) sum += pixels[i];
        return sum;
      };
      const before = ink(live);
      (toggle as HTMLButtonElement).click();
      const layer = document.querySelector<HTMLElement & {testScene:ShadowRoot}>('.home-palette')!;
      const outside = layer.testScene.querySelector<HTMLCanvasElement>('.app-backdrop > canvas')!;
      return {before, outside:ink(outside), inside:ink(live),
        coversLive:layer.parentElement === document.body && Number(getComputedStyle(layer).zIndex) > 0,
        clipped:layer.getAnimations().some(a => a.effect instanceof KeyframeEffect && !!a.effect.getKeyframes()[0].clipPath)};
    });
    expect(sample.coversLive && sample.clipped).toBe(true);
    // Separate GPU surfaces can differ slightly in edge antialiasing.
    expect(Math.abs(sample.outside/sample.before - 1)).toBeLessThan(.02);
    expect(Math.abs(sample.inside/sample.before - 1)).toBeGreaterThan(.2);
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    await expect(page.locator('.home-palette')).toHaveCount(0);
  }
});

test('theme wave keeps motion visible on the outgoing side and preserves the live wallpaper', async ({page}) => {
  await seedSyntheticProfile(page,{theme:'dark'});
  await page.goto('/#/');
  const toggle = page.locator('.topbar button[data-palette-control]');
  await expect(toggle).toBeVisible();
  const wallpaper = await page.locator('.app-backdrop-canvas').elementHandle();
  await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:10px;top:210px;width:20px;height:20px;z-index:9999;background:rgb(255,0,0)';
    document.querySelector('.app-shell')!.append(probe);
    probe.animate([{transform:'translateX(0px)'},{transform:'translateX(100px)'}],
      {duration:1000,iterations:Infinity});
  });
  await toggle.click();
  // Hold just the wave for a deterministic sample, leaving the probe running.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      const effect = animation.effect;
      if (effect instanceof KeyframeEffect && effect.getKeyframes()[0]?.clipPath) {
        animation.pause();
        animation.currentTime = Number(effect.getTiming().duration) * .3;
      }
    }
  });
  const redPosition = async () => {
    const shot = await page.screenshot({scale:'css',clip:{x:0,y:216,width:145,height:6}});
    return page.evaluate(async png => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + png;
      await image.decode();
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.drawImage(image,0,0);
      const data = ctx.getImageData(0,2,145,1).data;
      for (let i=0;i<data.length;i+=4) if (data[i]>245 && data[i+1]<10 && data[i+2]<10) return i/4;
      return -1;
    },shot.toString('base64'));
  };
  const first = await redPosition();
  expect(first).toBeGreaterThan(0);
  await expect.poll(async () => {
    const next = await redPosition();
    return next > 0 && Math.abs(next-first)>8;
  }).toBe(true);
  await expect(page.locator('.home-palette')).toHaveCount(1);
  expect(await wallpaper!.evaluate(el => el.isConnected && el.dataset.animation === 'running')).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('.home-palette')).toHaveCount(0);
});

test('rapid toolbar reversals preserve previous wave radii across sections', async ({page}) => {
  await seedSyntheticProfile(page,{theme:'dark'});
  for (const path of ['','learn','progress','settings','playground']) {
    await page.goto('/#/' + path);
    const toggle = page.locator('.topbar button[data-palette-control]');
    await toggle.click();
    const result = await toggle.evaluate(button => {
      const live = document.querySelector('.home-palette')!.getAnimations().find(a =>
        a.effect instanceof KeyframeEffect && a.effect.getKeyframes()[0]?.clipPath)!;
      live.currentTime = 0;
      const rect = button.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width/2 + 5,rect.y + rect.height/2);
      if (!button.contains(hit)) throw new Error('First frame blocks the second click');
      const hosts = new Set<Element>();
      const fronts = [];
      for (let i = 0; i < 6; i++) {
        const host = document.querySelector('.home-palette')!;
        hosts.add(host);
        const animation = host.getAnimations()[0];
        const effect = animation.effect as KeyframeEffect;
        const frames = effect.getKeyframes();
        const first = String(frames[0].clipPath);
        fronts.push((first.match(/M/g) ?? []).length);
        if (i === 5) break;
        // Press twice before the first frame and verify the fronts don't cancel.
        if (i === 1 && new Set(first.match(/M\s*-?[\d.]+/g)).size !== 2) throw new Error('Coincident fronts');
        animation.currentTime = i === 0 ? 0 : Number(effect.getTiming().duration) / 8;
        (button as HTMLButtonElement).click();
      }
      return {fronts, copies:hosts.size};
    });
    // Odd counts include the outer viewport rectangle in the even-odd path.
    expect(result, path).toEqual({fronts:[2,2,4,4,6,6],copies:1});
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await expect(page.locator('.home-palette')).toHaveCount(0);
  }
});

test('glass bends a stripe at the rim while the middle stays aligned', async ({ page }) => {
  await page.goto('/#/onboarding?welcome=1');
  await page.locator('#cp-glass-wide').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    const host = document.createElement('div');
    host.className = 'app-shell';
    host.style.cssText = `display:block;position:fixed;inset:0 auto auto 0;z-index:2147483646;
      width:360px;height:152px;min-height:0;padding:0;
      background:linear-gradient(90deg,#4285d1 32px,#ffba12 32px 52px,#4285d1 52px 170px,#ffba12 170px 190px,#4285d1 190px)`;
    host.innerHTML = '<div style="height:16px;background:var(--tile-face)"></div>' +
      '<div class="motion-preview-card" style="position:absolute;left:20px;top:20px;width:320px;height:112px;animation:none"></div>';
    document.body.append(host);
    // Keep the same frost on both stripes, with displacement only on the card.
    const reference = host.firstElementChild as HTMLElement;
    reference.style.backdropFilter = getComputedStyle(host.lastElementChild!).backdropFilter.split(' ')[0];
  });
  // Only refraction brings the bright yellow band to x=27.
  await expect.poll(async () => {
    const png = await page.screenshot({ scale: 'css', clip: { x: 0, y: 0, width: 360, height: 152 } });
    return page.evaluate(async data => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const source = ctx.getImageData(0, 8, 200, 1).data;
      const row = ctx.getImageData(0, 76, 200, 1).data;
      const red = (x: number) => row[4 * x];
      const unchanged = (x: number) => [0, 1, 2].every(c => Math.abs(row[4 * x + c] - source[4 * x + c]) <= 2);
      return unchanged(80) && unchanged(180) && red(27) - red(80) > 95 &&
        red(175) - red(165) > 100 && red(175) - red(195) > 100;
    }, png.toString('base64'));
  }).toBe(true);
});
