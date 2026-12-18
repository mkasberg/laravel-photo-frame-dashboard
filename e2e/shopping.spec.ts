import { expect, test, type Dashboard } from './fixtures';
import type { FakeHomeAssistant } from './home-assistant';

const LIST = 'todo.shopping_list';

const row = (dashboard: Dashboard, name: string) => dashboard.page.locator('.s-row', { hasText: name });
const summaries = (homeAssistant: FakeHomeAssistant, status = 'needs_action') =>
    homeAssistant
        .todo(LIST)
        .filter((item) => item.status === status)
        .map((item) => item.summary);

test.describe('kept in Home Assistant', () => {
    test.beforeEach(async ({ dashboard }) => {
        await dashboard.open('shopping');
    });

    test('shows the list by aisle with the count to get', async ({ dashboard, page }) => {
        await expect(page.locator('.s-count')).toHaveText('21 to get');
        await expect(page.locator('.s-cat-h').first()).toContainText('Produce');
        await expect(row(dashboard, 'Avocados').locator('.s-qty .num')).toHaveText('3');
        // Typed in Home Assistant's app as "Rigatoni x2"...
        await expect(row(dashboard, 'Rigatoni').locator('.s-qty .num')).toHaveText('2');
        // One list, so nothing to choose between...
        await expect(page.locator('.s-stores')).toHaveCount(0);
        await expect(page.locator('.s-store')).toHaveCount(0);
    });

    test('adds a typed item to its aisle and to the to-do list', async ({ dashboard, page, homeAssistant }) => {
        await page.getByPlaceholder('Add an item…').fill('blueberries');
        await page.getByPlaceholder('Add an item…').press('Enter');

        await expect(dashboard.toast).toContainText('Added Blueberries to Produce');
        await expect(
            page.locator('.s-cat', { hasText: 'Produce' }).locator('.s-row', { hasText: 'Blueberries' }),
        ).toBeVisible();
        await expect.poll(() => summaries(homeAssistant)).toContain('Blueberries');

        await dashboard.reload();
        await expect(row(dashboard, 'Blueberries')).toBeVisible();
        await expect(page.locator('.s-count')).toHaveText('22 to get');
    });

    test('adding something already on the list bumps its quantity', async ({ dashboard, page, homeAssistant }) => {
        await page.locator('.s-tile', { hasText: 'Milk 2%' }).click();

        await expect(dashboard.toast).toContainText('Already on the list · now ×3 Milk 2%');
        await expect.poll(() => summaries(homeAssistant)).toContain('Milk 2% ×3');
        await dashboard.reload();
        await expect(row(dashboard, 'Milk 2%').locator('.s-qty .num')).toHaveText('3');
    });

    test('suggests catalog matches while typing', async ({ page }) => {
        await page.getByPlaceholder('Add an item…').fill('ched');

        await expect(page.locator('.s-ac-row').first()).toContainText('Cheddar');
        await expect(page.locator('.s-ac-row--new')).toContainText('Add “ched”');
    });

    test('checking an item off takes it off the list after a moment', async ({ dashboard, page, homeAssistant }) => {
        await row(dashboard, 'Avocados').locator('.s-hit').click();
        await expect(row(dashboard, 'Avocados')).toHaveClass(/is-checking/);
        await expect(dashboard.toast).toContainText('Avocados checked off');

        await dashboard.advance(1_300);
        await expect(row(dashboard, 'Avocados')).toHaveCount(0);
        await expect(page.locator('.s-count')).toHaveText('20 to get');
        await expect.poll(() => summaries(homeAssistant, 'completed')).toContain('Avocados ×3');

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

    test('undo after the moment passes puts it back', async ({ dashboard, homeAssistant }) => {
        await row(dashboard, 'Avocados').locator('.s-hit').click();
        await dashboard.advance(1_300);
        await expect.poll(() => summaries(homeAssistant, 'completed')).toContain('Avocados ×3');

        await dashboard.toast.getByRole('button', { name: 'Undo' }).click();
        await expect(row(dashboard, 'Avocados')).toBeVisible();
        await expect.poll(() => summaries(homeAssistant)).toContain('Avocados ×3');
    });

    test('changes the quantity', async ({ dashboard, homeAssistant }) => {
        await row(dashboard, 'Avocados').getByRole('button', { name: 'More' }).click();
        await expect(row(dashboard, 'Avocados').locator('.s-qty .num')).toHaveText('4');
        await expect.poll(() => summaries(homeAssistant)).toContain('Avocados ×4');

        await dashboard.reload();
        await expect(row(dashboard, 'Avocados').locator('.s-qty .num')).toHaveText('4');
    });

    test('clears checked items once the undo window closes', async ({ dashboard, page, homeAssistant }) => {
        await page.locator('.s-drawer-h').click();
        await page.getByRole('button', { name: /Clear \d+ checked items/ }).click();
        await expect(page.locator('.s-drawer')).toHaveCount(0);

        await dashboard.advance(5_500);
        await expect.poll(() => summaries(homeAssistant, 'completed')).toEqual([]);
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

    test('an item added in the Home Assistant app shows up after a refresh', async ({
        dashboard,
        page,
        homeAssistant,
    }) => {
        homeAssistant.addTodo(LIST, 'Birthday candles x2');

        // The server keeps the list for a few real seconds, so refresh until it's past that...
        await expect(async () => {
            // A refresh at a time, with a touch either side so idle doesn't go back to Today...
            for (const ms of [45_000, 45_000]) {
                await page.locator('.shop').dispatchEvent('pointerdown');
                await dashboard.advance(ms);
            }
            await expect(row(dashboard, 'Birthday candles')).toBeVisible({ timeout: 500 });
        }).toPass({ timeout: 15_000 });
        await expect(row(dashboard, 'Birthday candles').locator('.s-qty .num')).toHaveText('2');
        await expect(page.locator('.s-count')).toHaveText('22 to get');
    });

    test('a failed add rolls back and says so', async ({ dashboard, page }) => {
        await page.route('**/groceries', (route) => route.abort());
        await page.getByPlaceholder('Add an item…').fill('blueberries');
        await page.getByPlaceholder('Add an item…').press('Enter');

        await expect(dashboard.toast).toContainText("Couldn't reach the server");
        await expect(row(dashboard, 'Blueberries')).toHaveCount(0);
    });

    test('a change Home Assistant never gets rolls back and says so', async ({ dashboard, homeAssistant }) => {
        await homeAssistant.stop();
        await row(dashboard, 'Avocados').getByRole('button', { name: 'More' }).click();

        await expect(dashboard.toast).toContainText("Couldn't reach the shopping list");
        await expect(row(dashboard, 'Avocados').locator('.s-qty .num')).toHaveText('3');
    });
});

test.describe('with a list per store', () => {
    test.use({ shoppingLists: 'todo.shopping_list=Groceries,todo.costco' });

    test('filters by store, and adds to the one showing', async ({ dashboard, page, homeAssistant }) => {
        await dashboard.open('shopping');
        await expect(page.locator('.s-stores button')).toHaveText(['All 24', 'Groceries 21', 'Costco 3']);
        await expect(row(dashboard, 'Toilet paper').locator('.s-store')).toHaveText('Costco');

        await page.locator('.s-stores button', { hasText: 'Costco' }).click();
        await expect(page.locator('.s-count')).toHaveText('3 to get');
        await expect(page.locator('.s-store')).toHaveCount(0);

        await page.getByPlaceholder('Add an item…').fill('paper towels');
        await page.getByPlaceholder('Add an item…').press('Enter');
        await expect(dashboard.toast).toContainText('Added Paper towels to Household');
        await expect
            .poll(() => homeAssistant.todo('todo.costco').map((item) => item.summary))
            .toContain('Paper towels');
        await expect(page.locator('.s-count')).toHaveText('4 to get');
    });
});

test.describe('when Home Assistant is down', () => {
    test('says so calmly, here and on Today', async ({ dashboard, homeAssistant }) => {
        await homeAssistant.stop();
        await dashboard.open('shopping');

        await expect(dashboard.view.locator('.note')).toContainText('Can’t reach the shopping list');
        await dashboard.go('Today');
        await expect(dashboard.view.locator('.h-shop')).toContainText('Can’t reach the list');
    });
});

test.describe('without Home Assistant', () => {
    test.use({ homeAssistantConfigured: false });

    test('says how to connect it', async ({ dashboard }) => {
        await dashboard.open('shopping');

        await expect(dashboard.view.locator('.note')).toContainText('Home Assistant isn’t connected');
        await dashboard.go('Today');
        await expect(dashboard.view.locator('.h-shop')).toContainText('Not connected');
    });
});
