import { expect, test, type Dashboard } from './fixtures';

const row = (dashboard: Dashboard, name: string) => dashboard.page.locator('.s-row', { hasText: name });

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('shopping');
});

test('shows the list by aisle with the count to get', async ({ dashboard }) => {
    await expect(dashboard.page.locator('.s-count')).toHaveText('21 to get');
    await expect(dashboard.page.locator('.s-cat-h').first()).toContainText('Produce');
    await expect(row(dashboard, 'Avocados').locator('.s-qty .num')).toHaveText('3');
});

test('adds a typed item to its aisle and keeps it', async ({ dashboard, page }) => {
    await page.getByPlaceholder('Add an item…').fill('blueberries');
    await page.getByPlaceholder('Add an item…').press('Enter');

    await expect(dashboard.toast).toContainText('Added Blueberries to Produce');
    await expect(
        page.locator('.s-cat', { hasText: 'Produce' }).locator('.s-row', { hasText: 'Blueberries' }),
    ).toBeVisible();

    await dashboard.reload();
    await expect(row(dashboard, 'Blueberries')).toBeVisible();
    await expect(page.locator('.s-count')).toHaveText('22 to get');
});

test('adding something already on the list bumps its quantity', async ({ dashboard, page }) => {
    await page.locator('.s-tile', { hasText: 'Milk 2%' }).click();

    await expect(dashboard.toast).toContainText('Already on the list · now ×3 Milk 2%');
    await dashboard.reload();
    await expect(row(dashboard, 'Milk 2%').locator('.s-qty .num')).toHaveText('3');
});

test('suggests catalog matches while typing', async ({ page }) => {
    await page.getByPlaceholder('Add an item…').fill('ched');

    await expect(page.locator('.s-ac-row').first()).toContainText('Cheddar');
    await expect(page.locator('.s-ac-row--new')).toContainText('Add “ched”');
});

test('checking an item off takes it off the list after a moment', async ({ dashboard, page }) => {
    await row(dashboard, 'Avocados').locator('.s-hit').click();
    await expect(row(dashboard, 'Avocados')).toHaveClass(/is-checking/);
    await expect(dashboard.toast).toContainText('Avocados checked off');

    await dashboard.advance(1_300);
    await expect(row(dashboard, 'Avocados')).toHaveCount(0);
    await expect(page.locator('.s-count')).toHaveText('20 to get');

    await dashboard.reload();
    await expect(row(dashboard, 'Avocados')).toHaveCount(0);
});

test('undo before the moment passes never tells the server', async ({ dashboard, page }) => {
    let patched = false;
    page.on('request', (request) => request.method() === 'PATCH' && (patched = true));

    await row(dashboard, 'Avocados').locator('.s-hit').click();
    await dashboard.toast.getByRole('button', { name: 'Undo' }).click();
    await dashboard.advance(2_000);

    expect(patched).toBe(false);
    await expect(row(dashboard, 'Avocados')).not.toHaveClass(/is-checking/);
});

test('changes the quantity', async ({ dashboard }) => {
    await row(dashboard, 'Avocados').getByRole('button', { name: 'More' }).click();
    await expect(row(dashboard, 'Avocados').locator('.s-qty .num')).toHaveText('4');

    await dashboard.reload();
    await expect(row(dashboard, 'Avocados').locator('.s-qty .num')).toHaveText('4');
});

test('filters by store', async ({ page }) => {
    await page.locator('.s-stores button', { hasText: 'Costco' }).click();

    await expect(page.locator('.s-count')).toHaveText('6 to get');
    await expect(page.locator('.s-store')).toHaveCount(0);
});

test('clears checked items once the undo window closes', async ({ dashboard, page }) => {
    await page.locator('.s-drawer-h').click();
    await page.getByRole('button', { name: /Clear \d+ checked items/ }).click();
    await expect(page.locator('.s-drawer')).toHaveCount(0);

    await dashboard.advance(5_500);
    await dashboard.reload();
    await expect(page.locator('.s-drawer')).toHaveCount(0);
});

test('undoing a clear keeps the checked items', async ({ dashboard, page }) => {
    await page.locator('.s-drawer-h').click();
    await page.getByRole('button', { name: /Clear \d+ checked items/ }).click();
    await dashboard.toast.getByRole('button', { name: 'Undo' }).click();
    await dashboard.advance(6_000);

    await dashboard.reload();
    await expect(page.locator('.s-drawer-h')).toContainText('Got it (3)');
});

test('a failed add rolls back and says so', async ({ dashboard, page }) => {
    await page.route('**/groceries', (route) => route.abort());
    await page.getByPlaceholder('Add an item…').fill('blueberries');
    await page.getByPlaceholder('Add an item…').press('Enter');

    await expect(dashboard.toast).toContainText("Couldn't reach the server");
    await expect(row(dashboard, 'Blueberries')).toHaveCount(0);
});
