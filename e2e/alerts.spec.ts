import { expect, test, type Dashboard } from './fixtures';

/** Opens the demo controls and sets off one of the alerts. */
async function trigger(dashboard: Dashboard, alert: 'Doorbell' | 'Water leak' | 'Garage open' | 'Package') {
    const controls = await dashboard.openDemoControls();
    await controls.getByRole('button', { name: alert }).tap();
    await expect(dashboard.page.locator('.demo-panel')).toHaveCount(0);
}

const tileState = (dashboard: Dashboard, name: string) =>
    dashboard.view
        .locator('.tile')
        .filter({ has: dashboard.page.locator('.tile-name', { hasText: new RegExp(`^${name}$`) }) })
        .locator('.tile-state');

/** Presses and holds a button for `ms` of the page's clock. */
async function hold(dashboard: Dashboard, button: ReturnType<Dashboard['page']['locator']>, ms: number) {
    await button.dispatchEvent('pointerdown', { button: 0, isPrimary: true });
    await dashboard.advance(ms);
    await button.dispatchEvent('pointerup', { button: 0, isPrimary: true });
}

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('control');
});

test('the doorbell takes over the screen with the porch camera until dismissed', async ({ dashboard, page }) => {
    await trigger(dashboard, 'Doorbell');

    const takeover = page.locator('.takeover--door');
    await expect(takeover).toBeVisible();
    await expect(takeover).toContainText('Someone’s at');
    await expect(takeover.locator('.tk-live')).toContainText('Front Porch');
    await expect(takeover.locator('.tk-cam img')).toHaveAttribute('src', /porch-steps/);

    await takeover.getByRole('button', { name: 'Dismiss' }).tap();
    await expect(takeover).toHaveCount(0);
});

test('the doorbell closes itself after 45 seconds', async ({ dashboard, page }) => {
    await trigger(dashboard, 'Doorbell');

    await dashboard.advance(44_000);
    await expect(page.locator('.takeover--door')).toBeVisible();
    await dashboard.advance(1_500);
    await expect(page.locator('.takeover--door')).toHaveCount(0);
});

test('holding unlocks the front door from the doorbell, and the server keeps it', async ({ dashboard, page }) => {
    await trigger(dashboard, 'Doorbell');
    const unlock = page.locator('.takeover--door .tk-btn--hold');

    await hold(dashboard, unlock, 300);
    await expect(dashboard.toast).toContainText('Keep holding to unlock');
    await expect(unlock).toContainText('Hold to unlock');

    await hold(dashboard, unlock, 1_000);
    await expect(unlock).toContainText('Unlocked');
    await expect(dashboard.toast).toContainText('Front door unlocked');

    await dashboard.reload();
    await expect(tileState(dashboard, 'Front Door')).toContainText('Unlocked');
    await expect(tileState(dashboard, 'Side Door')).toContainText('Locked');
});

test('a water leak takes over until acknowledged', async ({ dashboard, page }) => {
    await trigger(dashboard, 'Water leak');

    const takeover = page.locator('.takeover--alarm');
    await expect(takeover).toContainText('Water leak');
    await expect(takeover).toContainText('Laundry room sensor detected water');

    await hold(dashboard, takeover.locator('.tk-btn--hold'), 1_200);
    await expect(takeover.locator('.tk-btn--hold')).toContainText('Water main closed');

    await takeover.getByRole('button', { name: 'Acknowledge' }).tap();
    await expect(takeover).toHaveCount(0);
    await expect(dashboard.toast).toContainText('Leak acknowledged');
});

test('a garage left open raises a banner that can close it', async ({ dashboard, page }) => {
    await trigger(dashboard, 'Garage open');

    const banner = page.locator('.banner');
    await expect(banner).toContainText('Garage open for 15 min');
    await expect(tileState(dashboard, 'Garage')).toHaveText('Open');

    await banner.getByRole('button', { name: 'Close garage' }).tap();
    await expect(banner).toHaveCount(0);
    await expect(tileState(dashboard, 'Garage')).toHaveText('Closing…');

    await dashboard.advance(4_000);
    await expect(tileState(dashboard, 'Garage')).toHaveText('Closed');
    await expect(dashboard.toast).toContainText('Garage closed');

    await dashboard.reload();
    await expect(tileState(dashboard, 'Garage')).toHaveText('Closed');
});

test('leaving the garage open dismisses the banner and keeps the door open', async ({ dashboard, page }) => {
    await trigger(dashboard, 'Garage open');

    await page.locator('.banner').getByRole('button', { name: 'Leave open' }).tap();
    await expect(page.locator('.banner')).toHaveCount(0);

    await dashboard.reload();
    await expect(tileState(dashboard, 'Garage')).toHaveText('Open');
});

test('a package banner goes away by itself after nine seconds', async ({ dashboard, page }) => {
    await trigger(dashboard, 'Package');
    await expect(page.locator('.banner')).toContainText('Package delivered');
    await expect(page.locator('.banner')).toContainText('Front porch · 3:18 PM');

    await dashboard.advance(8_000);
    await expect(page.locator('.banner')).toBeVisible();
    await dashboard.advance(1_500);
    await expect(page.locator('.banner')).toHaveCount(0);
});

test('the package banner opens the porch camera', async ({ dashboard, page }) => {
    await trigger(dashboard, 'Package');

    await page.locator('.banner').getByRole('button', { name: 'View camera' }).tap();
    await expect(page.locator('.banner')).toHaveCount(0);
    await expect(dashboard.sheet.locator('.cam-big')).toBeVisible();
    await expect(dashboard.sheet).toContainText('Front Porch');
    await expect(dashboard.sheet.locator('img')).toHaveAttribute('src', /porch-steps/);
});

test('an alert wakes the dashboard from the photo frame', async ({ dashboard, page }) => {
    await dashboard.advance(121_000);
    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');

    await page.keyboard.press('d');
    await page.locator('.demo-panel').getByRole('button', { name: 'Water leak' }).tap();

    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'day');
    await expect(page.locator('.takeover--alarm')).toBeVisible();
});
