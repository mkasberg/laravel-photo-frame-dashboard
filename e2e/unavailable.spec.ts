import { expect, test, type Dashboard } from './fixtures';

// The dashboard shows only real data: a service that isn't set up or can't be reached says so in its
// own place, and the rest of the screen carries on.

async function toPhotoFrame(dashboard: Dashboard) {
    await dashboard.advance(121_000);
    await expect(dashboard.page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
}

test.describe('without a weather location', () => {
    test.use({ weatherConfigured: false });

    test('every screen says the weather isn’t set up', async ({ dashboard, page }) => {
        await dashboard.open();

        await expect(page.locator('.h-wx-off')).toHaveText('Weather isn’t set up');
        await expect(page.locator('.h-wx-temp')).toHaveCount(0);
        await expect(page.locator('.h-hero-title')).toHaveText('Piano lesson');

        await dashboard.go('Weather');
        await expect(dashboard.view.locator('.note h2')).toHaveText('Weather isn’t set up');
        await expect(dashboard.view.locator('.note')).toContainText('WEATHER_LATITUDE');

        await dashboard.go('Today');
        await toPhotoFrame(dashboard);
        await expect(page.locator('.amb-wx')).toHaveText('Weather isn’t set up');

        await page.keyboard.press('n');
        await expect(page.locator('.nt-line')).toContainText(/^Weather isn’t set up · /);
    });
});

test('a forecast that can’t be fetched says so', async ({ dashboard, openMeteo, page }) => {
    await openMeteo.stop();
    await dashboard.open();

    await expect(page.locator('.h-wx-off')).toHaveText('Can’t reach the forecast');
    await expect(page.locator('.h-st-row').first()).toBeVisible();

    await dashboard.go('Weather');
    await expect(dashboard.view.locator('.note h2')).toHaveText('Can’t reach the forecast');
});

test.describe('without Immich', () => {
    test.use({ immichConfigured: false });

    test('every screen says photos aren’t connected', async ({ dashboard, page }) => {
        await dashboard.open();

        await expect(page.locator('.h-photo--off')).toHaveText('Photos aren’t connected');

        await dashboard.go('Photos');
        await expect(dashboard.view.locator('.note h2')).toHaveText('Immich isn’t connected');
        await expect(dashboard.view.locator('.note')).toContainText('IMMICH_URL');

        await dashboard.go('Today');
        await toPhotoFrame(dashboard);
        await expect(page.locator('.amb-off')).toHaveText('Photos aren’t connected');
        await expect(page.locator('.ambient .slide')).toHaveCount(0);
        await expect(page.locator('.amb-time')).toHaveText('3:20');
    });
});

test('photos that can’t be fetched say so', async ({ dashboard, immich, page }) => {
    await immich.stop();
    await dashboard.open('photos');

    await expect(dashboard.view.locator('.note h2')).toHaveText('Can’t reach the photos');
    await dashboard.go('Today');
    await expect(page.locator('.h-photo--off')).toHaveText('Can’t reach the photos');
});
