import { expect, test, type Dashboard } from './fixtures';

// The test servers read Claude's usage from the stand-in in global-setup.ts, which serves
// tests/fixtures/claude-usage.json, and show Muse because MUSE_PLAN is set.

const card = (dashboard: Dashboard, name: string) => dashboard.page.locator('.ag-card', { hasText: name });

/** Lets minutes pass with someone touching the screen now and then, so it doesn't drift back to Today. */
async function advanceAwake(dashboard: Dashboard, minutes: number) {
    for (let minute = 0; minute < minutes; minute++) {
        for (let step = 0; step < 3; step++) {
            await dashboard.advance(20_000);
            await dashboard.page.locator('.agents').dispatchEvent('pointerdown');
        }
    }
}
const meter = (dashboard: Dashboard, label: string) =>
    card(dashboard, 'Claude').locator('.ag-meter', { hasText: label });

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('agents');
});

test('shows a card for Claude and for Muse with their plans', async ({ dashboard }) => {
    await expect(dashboard.view.locator('.ag-card')).toHaveCount(2);
    await expect(card(dashboard, 'Claude').locator('.ag-plan')).toHaveText('Pro');
    await expect(card(dashboard, 'Muse').locator('.ag-plan')).toHaveText('Power');
    await expect(card(dashboard, 'Claude').locator('.ag-incident')).toHaveCount(0);
});

test('Claude shows its session and weekly limits and when they reset', async ({ dashboard }) => {
    await expect(card(dashboard, 'Claude').locator('.ag-meter')).toHaveCount(2);
    await expect(meter(dashboard, 'Session').locator('.ag-pct')).toHaveText('62%');
    await expect(meter(dashboard, 'Session')).toContainText('Resets in 2h 14m');
    await expect(meter(dashboard, 'Weekly · all models').locator('.ag-pct')).toHaveText('41%');
    await expect(meter(dashboard, 'Weekly · all models')).toContainText('Resets in 3d 6h');
});

test('says whether each meter is ahead of or behind an even pace', async ({ dashboard }) => {
    await expect(meter(dashboard, 'Session').locator('.ag-pace')).toHaveText('7% over pace');
    await expect(meter(dashboard, 'Weekly').locator('.ag-pace')).toHaveText('13% under pace');
});

test("splits the week's usage by surface, leaving out the unused ones", async ({ dashboard }) => {
    const legend = card(dashboard, 'Claude').locator('.ag-split-legend span');

    await expect(legend).toHaveText(['Claude Code 91%', 'Chats 9%']);
    await expect(card(dashboard, 'Claude').locator('.ag-split-bar i')).toHaveCount(2);
});

test('Muse says where to find its usage instead of showing meters', async ({ dashboard }) => {
    await expect(card(dashboard, 'Muse').locator('.ag-meter')).toHaveCount(0);
    await expect(card(dashboard, 'Muse').locator('.ag-note')).toHaveText(
        'Meta shows Muse usage only in the Muse app, under Settings → Usage.',
    );
});

test('reset countdowns tick down as time passes', async ({ dashboard }) => {
    await advanceAwake(dashboard, 10);

    await expect(meter(dashboard, 'Session')).toContainText('Resets in 2h 4m');
    await expect(meter(dashboard, 'Weekly')).toContainText('Resets in 3d 5h');
});

test('says how long ago the usage was checked', async ({ dashboard }) => {
    const label = dashboard.view.locator('.ag-sync .label');
    await expect(label).toHaveText('Checked just now');

    await advanceAwake(dashboard, 5);
    await expect(label).toHaveText('Checked 5 min ago');
});

test('refresh asks the server for just the agents', async ({ dashboard, page }) => {
    const request = page.waitForRequest((candidate) => candidate.headers()['x-inertia-partial-data'] !== undefined);
    await dashboard.view.getByRole('button', { name: 'Refresh' }).tap();

    expect((await request).headers()['x-inertia-partial-data']).toBe('agents');
    await expect(meter(dashboard, 'Session').locator('.ag-pct')).toHaveText('62%');
});
