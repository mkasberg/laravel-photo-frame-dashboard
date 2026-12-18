import { expect, test, type Dashboard } from './fixtures';
import type { FakeHomeAssistant } from './home-assistant';

/** 3:06 PM in New York, twelve minutes before the pinned moment. */
const OPENED = '2026-06-10T19:06:00+00:00';

function openGarage(homeAssistant: FakeHomeAssistant) {
    homeAssistant.set('binary_sensor.garage_door', { state: 'on', lastChanged: OPENED });
}

function sunset(homeAssistant: FakeHomeAssistant) {
    homeAssistant.set('sun.sun', { state: 'below_horizon' });
}

async function toPhotoFrame(dashboard: Dashboard) {
    await dashboard.advance(121_000);
    await expect(dashboard.page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
}

test('with every door shut there is no alert', async ({ dashboard, page }) => {
    await dashboard.open();

    await expect(page.locator('.h-status')).not.toHaveClass(/is-alert/);
    await expect(page.locator('.rail-dot')).toHaveCount(0);

    await toPhotoFrame(dashboard);
    await expect(page.locator('.amb-door')).toHaveCount(0);
    await expect(page.locator('.door-strip')).toHaveCount(0);
});

test('by day an open garage turns the Home tile red and shows on the photo frame', async ({
    dashboard,
    homeAssistant,
    page,
}) => {
    openGarage(homeAssistant);
    await dashboard.open();

    const status = page.locator('.h-status');
    await expect(status).toHaveClass(/is-alert/);
    await expect(status.locator('.h-st-alert')).toHaveText('Garage Open');
    await expect(status.locator('.h-st-since')).toHaveText('Open since 3:06 PM');
    await expect(page.locator('.rail-item', { hasText: 'Home' }).locator('.rail-dot')).toBeVisible();
    await expect(page.locator('.h-hero-title')).toHaveText('Piano lesson');

    await toPhotoFrame(dashboard);
    await expect(page.locator('.amb-door')).toHaveText('Garage Open');
    await expect(page.locator('.door-strip')).toHaveCount(0);
});

test('after dark an open garage takes over Next Up and the bottom of the photo frame', async ({
    dashboard,
    homeAssistant,
    page,
}) => {
    openGarage(homeAssistant);
    sunset(homeAssistant);
    await dashboard.open();

    const hero = page.locator('.h-hero--door');
    await expect(hero.locator('.h-hero-title')).toHaveText('Garage is open');
    await expect(hero.locator('.h-hero-meta')).toHaveText('Open since 3:06 PM');
    await expect(page.locator('.h-status')).toHaveClass(/is-alert/);

    await hero.click();
    await expect(page.locator('.rail-item.is-active')).toHaveText('Home');

    await dashboard.go('Today');
    await toPhotoFrame(dashboard);
    const strip = page.locator('.ambient .door-strip');
    await expect(strip).toContainText('Garage is open');
    await expect(strip).toContainText('It’s dark out · Open since 3:06 PM');
    await expect(page.locator('.amb-door')).toHaveCount(0);
    await expect(page.locator('.amb-info')).toHaveClass(/is-lifted/);
});

test('the night clock says the garage is closed', async ({ dashboard, page }) => {
    await dashboard.open();
    await page.keyboard.press('n');

    await expect(page.locator('.nt-secure')).toHaveText('Garage closed');
    await expect(page.locator('.night')).not.toContainText(/locked|alarm/i);
});

test('the night clock shows an open door in place of the all-clear', async ({ dashboard, homeAssistant, page }) => {
    openGarage(homeAssistant);
    sunset(homeAssistant);
    await dashboard.open();
    await page.keyboard.press('n');

    await expect(page.locator('.night .door-strip')).toContainText('Garage is open');
    await expect(page.locator('.nt-secure')).toHaveCount(0);
});

test('the night clock claims nothing about the garage when its state is unknown', async ({
    dashboard,
    homeAssistant,
    page,
}) => {
    homeAssistant.set('binary_sensor.garage_door', { state: 'unavailable' });
    await dashboard.open();
    await page.keyboard.press('n');

    await expect(page.locator('.nt-time')).toBeVisible();
    await expect(page.locator('.nt-secure')).toHaveCount(0);
});

test.describe('without Home Assistant', () => {
    test.use({ homeAssistantConfigured: false });

    test('the night clock claims nothing about the garage', async ({ dashboard, page }) => {
        await dashboard.open();
        await page.keyboard.press('n');

        await expect(page.locator('.nt-time')).toBeVisible();
        await expect(page.locator('.nt-secure')).toHaveCount(0);
    });
});

test('the alert clears on the next refresh once the door is shut', async ({ dashboard, homeAssistant, page }) => {
    openGarage(homeAssistant);
    sunset(homeAssistant);
    await dashboard.open();
    await expect(page.locator('.h-hero--door')).toBeVisible();

    homeAssistant.set('binary_sensor.garage_door', { state: 'off' });

    // The server keeps the states for a few real seconds, so refresh until it's past that...
    await expect(async () => {
        // A refresh at a time, with a touch either side so idle doesn't take the screen away...
        for (const ms of [45_000, 45_000]) {
            await page.locator('.home').dispatchEvent('pointerdown');
            await dashboard.advance(ms);
        }
        await expect(page.locator('.h-hero--door')).toHaveCount(0, { timeout: 500 });
    }).toPass({ timeout: 15_000 });
    await expect(page.locator('.h-hero-title')).toHaveText('Piano lesson');
    await expect(page.locator('.h-status')).not.toHaveClass(/is-alert/);
    await expect(page.locator('.rail-dot')).toHaveCount(0);
});

test('a door opened yesterday says so', async ({ dashboard, homeAssistant, page }) => {
    homeAssistant.set('binary_sensor.garage_door', { state: 'on', lastChanged: '2026-06-10T01:30:00+00:00' });
    await dashboard.open();

    await expect(page.locator('.h-st-since')).toHaveText('Open since yesterday 9:30 PM');
});
