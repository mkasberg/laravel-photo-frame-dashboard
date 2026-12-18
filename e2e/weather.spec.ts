import { expect, test } from './fixtures';

// The Weather screen, with New York's forecast for Wednesday June 10, 2026 at 3:18 PM
// (tests/fixtures/open-meteo-new-york.json).

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('weather');
});

test('now, today and tomorrow say what to expect', async ({ dashboard }) => {
    const view = dashboard.view;

    await expect(view.locator('.w-now-temp')).toHaveText('59°');
    await expect(view.locator('.w-now')).toContainText('Feels like 56°');
    await expect(view.locator('.w-say').first()).toHaveText('Rain from 4 PM. Grab a rain jacket.');

    const [today, tomorrow] = [view.locator('.w-day').nth(0), view.locator('.w-day').nth(1)];
    await expect(today.locator('.label')).toHaveText('Today · Wednesday');
    await expect(today.locator('.w-day-row')).toHaveText('63°46°');
    await expect(today.locator('.w-line')).toHaveText([
        'Rain 4 – 8 PM · 90% · 0.62 in',
        'Wind NE 14 mph, gusts 23 · UV 4',
    ]);
    await expect(today.locator('.w-say')).toHaveText('Sunset at 8:27 PM.');

    await expect(tomorrow.locator('.label')).toHaveText('Tomorrow · Thursday');
    await expect(tomorrow.locator('.w-day-row')).toHaveText('72°46°');
    await expect(tomorrow.locator('.w-line').first()).toHaveText('Dry all day');
    await expect(tomorrow.locator('.w-say')).toHaveText('9° warmer than today.');
});

test('the next 24 hours run into tomorrow, with the night shaded', async ({ dashboard }) => {
    const hours = dashboard.view.locator('.w-hr');

    await expect(hours).toHaveCount(24);
    await expect(hours.first()).toContainText('Now59°');
    await expect(hours.nth(1)).toContainText('4p57°80%');
    await expect(hours.last()).toContainText('2p72°');
    await expect(dashboard.view.locator('.w-hr.is-night')).toHaveCount(8);
    await expect(dashboard.view.locator('.w-legend')).toHaveText(
        'Shaded hours are night · Sunset 8:27 PM · Sunrise 5:25 AM',
    );
});

test('the hours move on as time passes', async ({ dashboard }) => {
    for (let passed = 0; passed < 45 * 60_000; passed += 50_000) {
        await dashboard.view.locator('.weather').dispatchEvent('pointerdown');
        await dashboard.advance(50_000);
    }

    await expect(dashboard.view.locator('.w-hr').first()).toContainText('Now57°');
    await expect(dashboard.view.locator('.w-hr').last()).toContainText('3p72°');
});

test('the week ahead shows each day’s high, low and chance of rain', async ({ dashboard }) => {
    const days = dashboard.view.locator('.w-wd');

    await expect(days).toHaveCount(7);
    await expect(days.first()).toHaveText('WedToday90%63°46°');
    await expect(days.nth(1)).toHaveText('ThuJune 1172°46°');
    await expect(days.nth(4)).toHaveText('SunJune 1460%79°63°');
});

test('weather icons are coloured: yellow sun, blue rain', async ({ dashboard, page }) => {
    const colour = (selector: string) =>
        page
            .locator(selector)
            .first()
            .evaluate((icon) => getComputedStyle(icon).color);
    const rain = 'rgb(31, 111, 235)';
    const sun = 'rgb(242, 169, 0)';

    await expect(dashboard.view.locator('.w-hr .wx--rain')).toHaveCount(4);
    expect(await colour('.weather .wx--rain')).toBe(rain);
    expect(await colour('.weather .wx--sun')).toBe(sun);
    expect(
        await page
            .locator('.weather .wx--partly .i-sun')
            .first()
            .evaluate((sun) => getComputedStyle(sun).stroke),
    ).toBe(sun);

    await dashboard.go('Today');
    expect(await colour('.h-hr .wx--rain')).toBe(rain);
});
