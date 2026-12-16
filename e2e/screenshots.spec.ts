import { expect, test, type Dashboard } from './fixtures';

// Each screen at the pinned moment, compared with the approved picture in e2e/__screenshots__. After
// an intended visual change, review the new pictures and approve them with `npm run test:e2e -- --update-snapshots`.

async function settled(dashboard: Dashboard) {
    await dashboard.page.waitForFunction(() =>
        Array.from(document.images).every((image) => image.complete || !image.checkVisibility()),
    );
}

const SCREENS = ['home', 'calendar', 'tasks', 'shopping', 'photos', 'control', 'agents'];

for (const screen of SCREENS) {
    test(`${screen} screen`, async ({ dashboard, page }) => {
        await dashboard.open(screen);
        await settled(dashboard);

        // Emoji come from the system's font and differ between machines. Hidden screens keep their
        // layout, so mask only the showing screen's, or the boxes land on top of it...
        await expect(page).toHaveScreenshot(`${screen}.png`, { mask: [page.locator('.view.is-active .ch-emoji')] });
    });
}

test('photo frame mode', async ({ dashboard, page }) => {
    await dashboard.open();
    await dashboard.advance(121_000);
    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
    await settled(dashboard);

    await expect(page).toHaveScreenshot('ambient.png');
});

test('night clock', async ({ dashboard, page }) => {
    await dashboard.open();
    const controls = await dashboard.openDemoControls();
    await controls.getByRole('button', { name: '11:40 PM' }).click();
    await controls.locator('.demo-x').click();
    await page.keyboard.press('n');

    await expect(page).toHaveScreenshot('night.png');
});

test('demo controls', async ({ dashboard, page }) => {
    await dashboard.open();
    await dashboard.openDemoControls();

    await expect(page).toHaveScreenshot('demo-controls.png');
});

test('event sheet', async ({ dashboard, page }) => {
    await dashboard.open();
    await page.locator('.h-hero').click();

    await expect(page).toHaveScreenshot('event-sheet.png');
});
