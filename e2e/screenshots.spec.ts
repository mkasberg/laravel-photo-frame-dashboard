import { expect, test, type Dashboard } from './fixtures';

// Each screen at the pinned moment, compared with the approved picture in e2e/__screenshots__. After
// an intended visual change, review the new pictures and approve them with `npm run test:e2e -- --update-snapshots`.

async function settled(dashboard: Dashboard) {
    await dashboard.page.waitForFunction(() =>
        Array.from(document.images).every((image) => image.complete || !image.checkVisibility()),
    );
}

const SCREENS = ['home', 'weather', 'calendar', 'shopping', 'photos', 'control'];

for (const screen of SCREENS) {
    test(`${screen} screen`, async ({ dashboard, page }) => {
        await dashboard.open(screen);
        await settled(dashboard);

        // Emoji come from the system's font and differ between machines. Hidden screens keep their
        // layout, so mask only the showing screen's, or the boxes land on top of it...
        await expect(page).toHaveScreenshot(`${screen}.png`, { mask: [page.locator('.view.is-active .ch-emoji')] });
    });
}

test.describe('a household of five', () => {
    test.use({ morePeople: '[[people]]\nname = "Tadpole"\ncolor = "#8A4FFF"\n' });

    test('home screen', async ({ dashboard, page }) => {
        await dashboard.open();
        await settled(dashboard);

        await expect(page).toHaveScreenshot('home-five.png');
    });
});

test('photo frame mode', async ({ dashboard, page }) => {
    await dashboard.open();
    await dashboard.advance(121_000);
    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
    await settled(dashboard);

    await expect(page).toHaveScreenshot('ambient.png');
});

test.describe('late at night', () => {
    test.use({ pinnedTime: '2026-06-11T03:40:00Z' });

    test('night clock', async ({ dashboard, page }) => {
        await dashboard.open();
        await page.keyboard.press('n');

        await expect(page).toHaveScreenshot('night.png');
    });
});

test('door left open by day', async ({ dashboard, homeAssistant, page }) => {
    homeAssistant.set('binary_sensor.garage_door', { state: 'on', lastChanged: '2026-06-10T19:06:00+00:00' });
    await dashboard.open();
    await settled(dashboard);
    await expect(page).toHaveScreenshot('home-door.png');

    await dashboard.advance(121_000);
    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
    await settled(dashboard);
    await expect(page).toHaveScreenshot('ambient-door.png');
});

test('door left open after dark', async ({ dashboard, homeAssistant, page }) => {
    homeAssistant.set('binary_sensor.garage_door', { state: 'on', lastChanged: '2026-06-10T19:06:00+00:00' });
    homeAssistant.set('sun.sun', { state: 'below_horizon' });
    await dashboard.open();
    await settled(dashboard);
    await expect(page).toHaveScreenshot('home-door-dark.png');

    await dashboard.advance(121_000);
    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
    await settled(dashboard);
    await expect(page).toHaveScreenshot('ambient-door-dark.png');

    await page.keyboard.press('n');
    await expect(page).toHaveScreenshot('night-door.png');
});

test('event sheet', async ({ dashboard, page }) => {
    await dashboard.open();
    await page.locator('.h-hero').click();

    await expect(page).toHaveScreenshot('event-sheet.png');
});
