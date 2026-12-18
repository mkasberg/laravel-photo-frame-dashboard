import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';

// The frame's CPU is several times slower than a laptop's. These tests guard the habits that keep it
// responsive: hidden screens do no work, and switching screens stays quick.

test('hidden screens stay still while time passes and the page refreshes', async ({ dashboard, page }) => {
    await dashboard.open();
    // Let the other screens finish building in the background first.
    await dashboard.advance(5_000);

    await page.evaluate(() => {
        const state = window as { hiddenMutations?: number };
        state.hiddenMutations = 0;
        document.querySelectorAll('section.view:not(.is-active)').forEach((section) => {
            new MutationObserver((records) => (state.hiddenMutations! += records.length)).observe(section, {
                subtree: true,
                childList: true,
                characterData: true,
                attributes: true,
            });
        });
    });

    // Past several minute ticks and one 90-second refresh, staying awake so the screen stays on Today.
    for (let i = 0; i < 2; i++) {
        await page.locator('.home').dispatchEvent('pointerdown');
        await dashboard.advance(50_000);
    }
    await expect(page.locator('.h-time')).toHaveText('3:19PM');

    expect(await page.evaluate(() => (window as { hiddenMutations?: number }).hiddenMutations)).toBe(0);
});

test.describe('on a slow CPU', () => {
    test.use({ fakeClock: false });

    test('switching screens takes a fraction of a second', async ({ page }) => {
        await page.goto('/#home');
        await page.waitForFunction(() => (window as { __homeHqStarted?: boolean }).__homeHqStarted);
        // Let every screen mount in the background first, as it does on the frame.
        await page.waitForFunction(() => document.querySelectorAll('section.view > *').length === 6, null, {
            timeout: 10_000,
        });

        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });

        const times: Record<string, number> = {};
        for (const index of [1, 2, 3, 4, 5, 0]) times[index] = await switchTo(page, index);
        test.info().annotations.push({
            type: 'switch times (ms, 6× CPU throttle)',
            description: JSON.stringify(times),
        });

        expect(Math.max(...Object.values(times))).toBeLessThan(150);
    });
});

/** Taps a rail item and returns the milliseconds until the new screen has painted. */
function switchTo(page: Page, index: number): Promise<number> {
    return page.evaluate(
        (index) =>
            new Promise<number>((resolve) => {
                const item = document.querySelectorAll<HTMLElement>('.rail-item')[index];
                const start = performance.now();
                item.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true }));
                requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - start), 0));
            }),
        index,
    );
}
