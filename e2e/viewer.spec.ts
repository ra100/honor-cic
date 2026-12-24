import { expect, test, type Page } from '@playwright/test';
import { firstFrame, openBattle, setState, state, stubFonts, watchErrors } from './helpers';

test.beforeEach(async ({ page }) => stubFonts(page));

async function settledRenderCount(page: Page): Promise<number> {
  let previous = -1;
  let unchanged = 0;
  await expect.poll(async () => {
    const current = await page.evaluate(() => window.__honorCic!.renderCount());
    unchanged = current === previous ? unchanged + 1 : 0;
    previous = current;
    return unchanged;
  }, { intervals: [100, 200, 300], timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  return previous;
}

/** Waits for a render after `baseline`, then for rendering to stop. Under a busy software GPU the first frame can lag the input. */
async function wokeAndSettled(page: Page, baseline: number): Promise<number> {
  await expect.poll(() => page.evaluate(() => window.__honorCic!.renderCount()), { timeout: 15_000 }).toBeGreaterThan(baseline);
  return settledRenderCount(page);
}

test('training replay plays and scrubs to the end without errors', async ({ page }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'training');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const scrub = page.getByRole('slider', { name: 'Battle time' });
  await scrub.focus();
  await page.keyboard.press('End');
  await expect(page.locator('.clock-t')).toHaveText('T+20:00');
  await page.keyboard.press('Home');
  await expect(page.locator('.clock-t')).toHaveText('T+0:00');
  await expect(page.locator('#log li').first()).toBeAttached();
  expect(errors).toEqual([]);
});

test('Basilisk replays the grav lance strike without errors', async ({ page }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'basilisk');
  await setState(page, { t: 8163, scale: 'engagement' });
  await expect(page.locator('.clock-t')).toHaveText('T+2:16:03');
  await expect(page.locator('#log')).toContainText('grav lance');
  expect(errors).toEqual([]);
});

test('Manticore opens in the director inside the Site A console', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  await expect(page.locator('.ident h1')).toHaveText('Battle of Manticore');
  await expect(page.getByRole('button', { name: 'Director', exact: true })).toHaveClass(/\bon\b/);
  await expect(page.locator('#caption .shot-no')).toContainText('Shot 1.1');
  await expect(page.locator('.tallies .k').first()).toHaveText(/Missiles in space/i);
  if (!isMobile) {
    await expect(page.locator('#forces')).toContainText('Home Fleet');
    await expect(page.locator('#forces')).toContainText('Inside limit');
  }
  await setState(page, { t: 120 });
  if (isMobile) await page.locator('#hudToggles').getByRole('button', { name: 'Log' }).click();
  await expect(page.locator('#log li').first()).toBeVisible();
  await page.locator('#log li').first().click();
  expect(await state<number>(page, 't')).toBeLessThan(120);
  expect(errors).toEqual([]);
});

test('the log works from the keyboard and its header stays inside the panel', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboard');
  await openBattle(page, 'basilisk');
  await setState(page, { t: 6000 });
  await expect(page.locator('#side')).toBeVisible();
  const panel = (await page.locator('#side').boundingBox())!;
  const count = (await page.locator('.log-tools .num').boundingBox())!;
  expect(count.x + count.width).toBeLessThanOrEqual(panel.x + panel.width);
  await expect(page.locator('#log [tabindex="0"]')).toHaveCount(1);
  await page.locator('#log [tabindex="0"]').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#log li').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await state<number>(page, 't')).toBeLessThan(6000);
  await expect(page.locator('#log li').first()).toBeFocused();
});

test('log search finds a later moment and jumps to it', async ({ page, isMobile }) => {
  await openBattle(page, 'basilisk');
  await setState(page, { t: 100 });
  if (isMobile) await page.locator('#hudToggles').getByRole('button', { name: 'Log' }).click();
  else await page.keyboard.press('/');
  const box = page.getByRole('searchbox', { name: 'Search the log of the whole battle' });
  if (!isMobile) await expect(box).toBeFocused();
  await box.fill('port decoy');
  await expect(page.locator('.log-tools .num')).toHaveText('2 found');
  await expect(page.locator('#log li.ahead')).toHaveCount(2);
  await page.locator('#log li').first().click();
  expect(await state<number>(page, 't')).toBe(5007);
  await expect(page.locator('#log li.ahead')).toHaveCount(1);
  await box.press('Escape');
  await expect(box).toHaveValue('');
  await expect(page.locator('.log-tools .num')).not.toContainText('found');
});

test('decoys and jamming can be switched off and the readout says what the target sees', async ({ page }) => {
  await openBattle(page, 'manticore');
  await setState(page, { t: 3985, scale: 'engagement' });
  await expect(page.locator('#readout .ew')).toContainText('78,208 contacts, 62,208 real');
  await setState(page, { menu: 'layers' });
  await page.getByLabel('Decoys and jamming').uncheck();
  await expect(page.locator('#readout .ew')).toBeHidden();
});

test('phone: the start card leaves the view tabs and the transport free', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout');
  await openBattle(page, 'manticore');
  for (const height of [839, 640]) {
    await page.setViewportSize({ width: 412, height });
    const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
    await expect.poll(async () => { const tabs = await box('[role="tablist"]'); return (await box('#intro')).y - tabs.y - tabs.height; }).toBeGreaterThanOrEqual(0);
    const card = await box('#intro');
    expect(card.y + card.height).toBeLessThanOrEqual((await box('#transport')).y);
  }
});

test('sound is off until asked for and plays without errors', async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openBattle(page, 'basilisk');
  expect(await state<boolean>(page, 'sound')).toBe(false);
  if (isMobile) {
    await setState(page, { menu: 'layers' });
    await page.getByRole('checkbox', { name: /^Sound/ }).check();
  } else await page.getByRole('button', { name: 'Sound', exact: true }).click();
  expect(await state<boolean>(page, 'sound')).toBe(true);
  // Each frame plays at most a quarter second, and a machine without a graphics card may draw one every two seconds.
  await setState(page, { t: 5500, speed: 60, playing: true });
  await expect.poll(() => state<number>(page, 't'), { timeout: 20_000 }).toBeGreaterThan(5540);
  if (!isMobile) {
    await page.keyboard.press('m');
    expect(await state<boolean>(page, 'sound')).toBe(false);
  }
  expect(errors).toEqual([]);
});

test('battle charts take the replay to the moment clicked and stay open', async ({ page, isMobile }) => {
  await openBattle(page, 'manticore');
  if (isMobile) {
    await page.getByRole('button', { name: 'Shots' }).click();
    await page.getByRole('button', { name: 'Battle charts' }).click();
  } else await page.getByRole('button', { name: 'Charts', exact: true }).click();
  const plot = page.locator('[data-chart="missiles"] .chart-plot');
  const box = (await plot.boundingBox())!;
  await plot.click({ position: { x: box.width / 2, y: 20 } });
  expect(Math.abs((await state<number>(page, 't')) - 2700)).toBeLessThan(30);
  await expect(page.locator('#menu-charts')).toBeVisible();
  await expect(page.locator('.charts-when')).toContainText('LAC strike');
});

test('a what-if says it is not canon and sets its losses beside canon', async ({ page }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  await page.locator('#intro').getByRole('link', { name: 'Eighth Fleet arrives without Apollo' }).click();
  // Canon's own start card says "not canon" over its list of what-ifs, so wait for the line only a what-if has.
  await expect(page.locator('.whatif-line')).toBeVisible();
  await firstFrame(page);
  await expect(page.locator('#intro')).toContainText('not canon');
  await setState(page, { t: 5399.5, playing: true });
  await expect(page.getByRole('row', { name: /^Fifth Fleet Admiral Chin/ })).toContainText('canon 79');
  await expect(page).toHaveURL(/what=no-apollo/);
  await page.locator('#debrief').getByRole('link', { name: 'Back to canon' }).click();
  await expect(page.locator('.whatif-line')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the start card offers two ways in and goes away on input', async ({ page }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  const intro = page.locator('#intro');
  await expect(intro).toBeVisible();
  await intro.getByRole('button', { name: 'Take the controls' }).click();
  await expect(intro).toBeHidden();
  expect(await state(page, 'camera')).toBe('free');
  expect(await state(page, 'scale')).toBe('engagement');
  // A reload would come back to this moment; the catalog's plain link starts the battle afresh.
  await page.getByRole('link', { name: 'Catalog' }).click();
  await page.locator('[data-pack="manticore"]').getByRole('link', { name: 'Open replay' }).click();
  await page.locator('#intro').getByRole('button', { name: 'Watch the battle' }).click();
  await expect(intro).toBeHidden();
  expect(await state(page, 'camera')).toBe('director');
  expect(await state(page, 'playing')).toBe(true);
  expect(errors).toEqual([]);
});

test('the camera switch and Resume Director say who holds the camera', async ({ page }) => {
  await openBattle(page, 'manticore');
  const director = page.getByRole('button', { name: 'Director', exact: true });
  const free = page.getByRole('button', { name: 'Free', exact: true });
  await free.click();
  await expect(free).toHaveAttribute('aria-pressed', 'true');
  await expect(director).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Resume Director' }).click();
  await expect(director).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Resume Director' })).toBeHidden();
});

test('a fleet that has not arrived offers a jump instead of a false follow', async ({ page, isMobile }) => {
  await openBattle(page, 'manticore');
  await page.getByRole('tab', { name: 'Engagement' }).click();
  if (isMobile) await page.locator('#hudToggles').getByRole('button', { name: 'Forces' }).click();
  await page.locator('#forces .fleet[data-unit="third-fleet"] .fleet-n').click();
  expect(await state(page, 'followUnit')).toBeNull();
  await expect(page.locator('#absent')).toContainText('Third Fleet is not in the system yet');
  await page.locator('#absent').getByRole('button', { name: /Jump to/ }).click();
  await expect(page.locator('#absent')).toBeHidden();
  await expect(page.locator('#caption .shot-no')).toHaveText('Free camera · following Third Fleet');
});

test('system presets leave the Engagement view following', async ({ page }) => {
  await openBattle(page, 'manticore');
  await page.getByRole('tab', { name: 'System' }).click();
  await expect(page.locator('#caption .shot-no')).toHaveText('Free camera');
  await page.getByRole('button', { name: 'Outer orbits' }).click();
  await page.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(page.locator('#caption .shot-no')).toContainText('following');
  await page.getByRole('button', { name: 'Outer orbits' }).click();
  await expect(page.locator('#caption .shot-no')).toHaveText('Free camera');
  await page.getByRole('tab', { name: 'Engagement' }).click();
  await expect(page.locator('#caption .shot-no')).toContainText('following');
});

test('the timeline names the phase under the pointer', async ({ page, isMobile }) => {
  test.skip(isMobile, 'hover needs a mouse');
  await openBattle(page, 'manticore');
  const box = (await page.locator('.scrub').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2);
  await expect(page.locator('.bubble')).toContainText('Apollo strike');
  await page.mouse.move(box.x + box.width / 2, box.y - 200);
  await expect(page.locator('.bubble')).toBeHidden();
});

test('phone: tapping a ship opens its card', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone project only');
  await openBattle(page, 'manticore');
  await page.getByRole('tab', { name: 'Engagement' }).click();
  await setState(page, { t: 300 });
  await settledRenderCount(page);
  // Ask the view where a ship is drawn, then tap there once: every extra tap redraws the plot, which is slow without a GPU.
  const at = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.plot')!;
    const r = canvas.getBoundingClientRect();
    const view = window.__honorCic!.view()!;
    for (let y = r.top + r.height * 0.3; y < r.bottom; y += 6) {
      for (let x = r.left + 20; x < r.right - 20; x += 6) {
        const hit = view.pick(((x - r.left) / r.width) * 2 - 1, -(((y - r.top) / r.height) * 2 - 1));
        if (hit !== null && document.elementFromPoint(x, y) === canvas) return { x, y };
      }
    }
    return null;
  });
  expect(at).not.toBeNull();
  await page.touchscreen.tap(at!.x, at!.y);
  await expect(page.locator('#inspector')).toBeVisible();
  await expect(page.locator('#inspector')).toContainText('0 hits taken');
  await page.locator('#inspector').getByRole('button', { name: 'Clear selection' }).click();
  await expect(page.locator('#side')).toBeHidden();
  expect(await state(page, 'drawer')).toBe('none');
});

test('a link and a reload come back to the same moment', async ({ page }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  await page.getByRole('tab', { name: 'Engagement' }).click();
  await setState(page, { t: 1260 });
  await page.locator('.plot').press('n');
  const followed = await state(page, 'followUnit');
  expect(followed).not.toBeNull();
  await expect(page).toHaveURL(new RegExp(`#/battle/manticore\\?t=1260&view=engagement.*follow=${followed}`));
  await page.reload();
  await page.locator('.viewer').waitFor({ state: 'visible', timeout: 90_000 });
  await expect(page.locator('.clock-t')).toHaveText('T+21:00');
  await expect(page.locator('#intro')).toBeHidden();
  expect(await state(page, 'scale')).toBe('engagement');
  expect(await state(page, 'followUnit')).toBe(followed);
  expect(errors).toEqual([]);
});

test('the shot list opens at the shot running now', async ({ page }) => {
  await openBattle(page, 'manticore');
  await setState(page, { t: 3700 });
  await page.getByRole('button', { name: 'Shots', exact: true }).click();
  await expect(page.locator('#menu-shots details[open]')).toHaveCount(1);
  await expect(page.locator('#menu-shots .mi.cur')).toBeInViewport();
});

test('terms explain themselves', async ({ page }) => {
  await openBattle(page, 'manticore');
  await page.locator('.tallies .term').first().click();
  await expect(page.getByRole('tooltip')).toContainText('Counter-missiles');
  await page.getByRole('button', { name: 'Key', exact: true }).click();
  await expect(page.getByRole('tooltip')).toBeHidden();
  await expect(page.locator('#menu-key .glossary')).toContainText('Hyper limit');
});

test('scale tabs switch between System, Engagement and Ship detail', async ({ page }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  for (const [name, scale] of [['Engagement', 'engagement'], ['Ship detail', 'ship'], ['System', 'system']] as const) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    expect(await state(page, 'scale')).toBe(scale);
    expect(await state(page, 'camera')).toBe('free');
  }
  await page.keyboard.press('2');
  expect(await state(page, 'scale')).toBe('engagement');
  expect(errors).toEqual([]);
});

test('the follow picker follows a fleet or a LAC group, and N cycles the target', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  await page.getByRole('tab', { name: 'Engagement' }).click();
  await setState(page, { t: 1860 });
  const picker = page.getByRole('combobox', { name: 'Follow target' });
  await expect(picker.locator('option[value="fifth-fleet"]')).toBeDisabled();
  await picker.selectOption('hf-lacs');
  expect(await state(page, 'followUnit')).toBe('hf-lacs');
  expect(await state(page, 'follow')).toBe(true);
  await expect(page.locator('#caption .shot-no')).toHaveText('Free camera · following Home Fleet LACs');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('n');
  expect(await state(page, 'followUnit')).toBe('sf-lacs');
  await expect(picker).toHaveValue('sf-lacs');
  await page.keyboard.press('Shift+N');
  expect(await state(page, 'followUnit')).toBe('hf-lacs');
  // On a phone Forces is a sheet over the context tools: open it to pick a fleet, then close it again.
  const forcesSheet = page.locator('#hudToggles').getByRole('button', { name: 'Forces' });
  if (isMobile) await forcesSheet.click();
  await page.locator('#forces .fleet[data-unit="second-fleet"] .fleet-n').click();
  expect(await state(page, 'followUnit')).toBe('second-fleet');
  if (isMobile) await forcesSheet.click();
  await expect(picker).toHaveValue('second-fleet');
  await picker.selectOption('');
  expect(await state(page, 'followUnit')).toBeNull();
  expect(errors).toEqual([]);
});

test('system presets frame the binary, the companion and the outer orbits', async ({ page }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  await page.getByRole('tab', { name: 'System' }).click();
  const before = await settledRenderCount(page);
  for (const [name, focus] of [['Binary & junction', 'binary'], ['Manticore-B', 'secondary'], ['Outer orbits', 'outer'], ['Manticore-A', 'primary']] as const) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('button', { name, exact: true })).toHaveClass(/\bactive\b/);
    expect(await state(page, 'systemFocus')).toBe(focus);
  }
  expect(await settledRenderCount(page)).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test('ship detail context tools drive the wedge demos', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  await page.getByRole('tab', { name: 'Ship detail' }).click();
  const classData = page.locator('#hudToggles').getByRole('button', { name: 'Class data' });
  if (isMobile) await classData.click();
  await expect(page.locator('.object-panel')).toBeVisible();
  await expect(page.locator('.object-panel .obj-title')).toContainText('Invictus');
  // On a phone the class sheet covers the demo tools until it is closed again.
  if (isMobile) await classData.click();
  await page.getByRole('button', { name: 'Belly-up roll' }).click();
  await expect(page.getByRole('button', { name: 'Belly-up roll' })).toHaveClass(/\bactive\b/);
  expect(await state(page, 'shipRoll')).toBe(true);
  await page.getByRole('button', { name: 'Transit sails' }).click();
  expect(await state(page, 'shipSails')).toBe(true);
  await page.getByRole('button', { name: 'Fire / defense demo' }).click();
  expect(await state(page, 'shipSails')).toBe(false);
  expect(await state(page, 'fireStartedAt')).not.toBeNull();
  await expect(page.locator('#readout')).not.toBeEmpty();
  const classes = page.getByRole('combobox', { name: 'Ship class' });
  const option = await classes.locator('option').nth(2).getAttribute('value');
  await classes.selectOption(option!);
  expect(await state(page, 'selectedClass')).toBe(option);
  expect(errors).toEqual([]);
});

test('menus: shots jump the director, layers change the picture and density, key opens notes', async ({ page }) => {
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  await page.getByRole('button', { name: 'Shots', exact: true }).click();
  await expect(page.locator('#menu-shots')).toBeVisible();
  const items = page.locator('#menu-shots .mi');
  expect(await items.count()).toBeGreaterThan(5);
  await items.nth(3).click();
  await expect(page.locator('#menu-shots')).toBeHidden();
  expect(await state(page, 'camera')).toBe('director');
  expect(await state<number>(page, 't')).toBeGreaterThan(0);

  await page.getByRole('tab', { name: 'Engagement' }).click();
  await setState(page, { menu: 'layers' });
  await expect(page.locator('#menu-layers')).toBeVisible();
  await page.locator('#menu-layers .seg button', { hasText: '1 : 16' }).click();
  expect(await state(page, 'density')).toBe(16);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu-layers')).toBeHidden();
  const view = page.getByRole('combobox', { name: 'Viewpoint' });
  await view.selectOption('sees:haven');
  expect(await state(page, 'perceived')).toEqual({ enabled: true, side: 'haven' });
  await view.selectOption('compare:alliance');
  expect(await state(page, 'perceived')).toEqual({ enabled: false, side: 'alliance' });
  expect(await state<{ commander: boolean }>(page, 'layers')).toMatchObject({ commander: true });
  await view.selectOption('actual');
  expect(await state<{ commander: boolean }>(page, 'layers')).toMatchObject({ commander: false });

  await page.getByRole('button', { name: 'Key', exact: true }).click();
  await expect(page.locator('#menu-key')).toContainText('Resonance zone');
  await page.getByRole('button', { name: 'Notes and sources' }).click();
  await expect(page.getByRole('dialog', { name: 'Notes and sources' })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});

test('paused rendering settles, then wakes for replay time and orbit input', async ({ page }) => {
  const errors = watchErrors(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openBattle(page, 'training');
  await setState(page, { camera: 'free' });
  const idle = await settledRenderCount(page);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__honorCic!.renderCount())).toBe(idle);
  await setState(page, { t: 300 });
  const afterScrub = await wokeAndSettled(page, idle);
  const box = (await page.locator('.plot').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  await wokeAndSettled(page, afterScrub);
  expect(errors).toEqual([]);
});

test('honours prefers-reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openBattle(page, 'training');
  expect(await state(page, 'reducedMotion')).toBe(true);
});

test('phone: Forces, the log and class data open as sheets and nothing scrolls sideways', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone project only');
  const errors = watchErrors(page);
  await openBattle(page, 'manticore');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#intro')).toBeHidden();
  await page.locator('#hudToggles').getByRole('button', { name: 'Forces' }).click();
  await expect(page.locator('#forces')).toBeVisible();
  await page.getByRole('button', { name: 'Close Forces' }).click();
  await expect(page.locator('#forces')).toBeHidden();
  await page.locator('#hudToggles').getByRole('button', { name: 'Log' }).click();
  await expect(page.locator('#side')).toBeVisible();
  await page.getByRole('tab', { name: 'Ship detail' }).click();
  await expect(page.locator('.object-panel')).toBeHidden();
  await page.locator('#hudToggles').getByRole('button', { name: 'Class data' }).click();
  await expect(page.locator('.object-panel')).toBeVisible();
  expect(errors).toEqual([]);
});

test('WebGL unavailable keeps the console usable', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      if (kind === 'webgl' || kind === 'webgl2' || kind === 'experimental-webgl') return null;
      return getContext.call(this, kind, options);
    } as HTMLCanvasElement['getContext'];
  });
  await openBattle(page, 'training', { webgl: false });
  await expect(page.locator('.notice')).toContainText('This viewer needs WebGL');
  await expect(page.locator('.plot')).toBeHidden();
  if (isMobile) await page.locator('#hudToggles').getByRole('button', { name: 'Forces' }).click();
  await expect(page.locator('#forces')).toContainText('Training squadron Red');
  await page.getByRole('link', { name: 'Catalog' }).click();
  await expect(page.locator('.catalog')).toBeVisible();
  expect(errors).toEqual([]);
});
