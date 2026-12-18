import { expect, test, type Dashboard } from './fixtures';

/** Opens the demo controls and sets off one of the alerts. */
async function trigger(dashboard: Dashboard, alert: 'Water leak') {
    const controls = await dashboard.openDemoControls();
    await controls.getByRole('button', { name: alert }).tap();
    await expect(dashboard.page.locator('.demo-panel')).toHaveCount(0);
}

/** Presses and holds a button for `ms` of the page's clock. */
async function hold(dashboard: Dashboard, button: ReturnType<Dashboard['page']['locator']>, ms: number) {
    await button.dispatchEvent('pointerdown', { button: 0, isPrimary: true });
    await dashboard.advance(ms);
    await button.dispatchEvent('pointerup', { button: 0, isPrimary: true });
}

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('control');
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

test('an alert wakes the dashboard from the photo frame', async ({ dashboard, page }) => {
    await dashboard.advance(121_000);
    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');

    await page.keyboard.press('d');
    await page.locator('.demo-panel').getByRole('button', { name: 'Water leak' }).tap();

    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'day');
    await expect(page.locator('.takeover--alarm')).toBeVisible();
});
