import { expect, test, type Dashboard } from './fixtures';

const card = (dashboard: Dashboard, name: string) => dashboard.page.locator('.ag-card:not(.ag-sum)', { hasText: name });

/** Lets minutes pass with someone touching the screen now and then, so it doesn't drift back to Today. */
async function advanceAwake(dashboard: Dashboard, minutes: number) {
    for (let minute = 0; minute < minutes; minute++) {
        for (let step = 0; step < 3; step++) {
            await dashboard.advance(20_000);
            await dashboard.page.locator('.agents').dispatchEvent('pointerdown');
        }
    }
}
const meter = (dashboard: Dashboard, agent: string, label: string) =>
    card(dashboard, agent).locator('.ag-meter', { hasText: label });

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('agents');
});

test('shows a card for each agent with its plan and status', async ({ dashboard }) => {
    await expect(dashboard.view.locator('.ag-card:not(.ag-sum)')).toHaveCount(5);
    await expect(card(dashboard, 'Claude').locator('.ag-plan')).toHaveText('Max 20×');
    await expect(card(dashboard, 'Claude').locator('.ag-status')).toHaveText('Operational');
    await expect(card(dashboard, 'Copilot').locator('.ag-status')).toHaveText('Degraded');
    await expect(card(dashboard, 'Copilot').locator('.ag-incident')).toHaveText('Elevated errors on coding agent');
});

test('meters show the percent used and when they reset', async ({ dashboard }) => {
    await expect(meter(dashboard, 'Claude', 'Session').locator('.ag-pct')).toHaveText('62%');
    await expect(meter(dashboard, 'Claude', 'Session')).toContainText('Resets in 2h 14m');
    await expect(meter(dashboard, 'Claude', 'Weekly').locator('.ag-pct')).toHaveText('41%');
    await expect(meter(dashboard, 'Claude', 'Weekly')).toContainText('Resets in 3d 6h');
    await expect(meter(dashboard, 'Cursor', 'Included usage')).toContainText('$45.60 of $60 · Resets in 12d');
});

test('says whether each meter is ahead of or behind an even pace', async ({ dashboard }) => {
    await expect(meter(dashboard, 'Claude', 'Session').locator('.ag-pace')).toHaveText(/^\d+% over pace$/);
    await expect(meter(dashboard, 'Gemini', 'Requests').locator('.ag-pace')).toContainText('under pace');
});

test('warns when a meter is nearly used up', async ({ dashboard }) => {
    await expect(card(dashboard, 'Codex').locator('.ag-incident--hot')).toHaveText('Near the session limit');
    await expect(meter(dashboard, 'Codex', 'Session')).toHaveClass(/is-hot/);
    await expect(card(dashboard, 'Claude').locator('.ag-incident')).toHaveCount(0);
});

test('summarises the week across all agents', async ({ dashboard }) => {
    const summary = dashboard.page.locator('.ag-sum');

    await expect(summary).toContainText('All agents');
    await expect(summary.locator('.ag-col')).toHaveCount(7);
    await expect(summary.locator('.ag-col.is-today')).toContainText('Today');
    await expect(summary.locator('.ag-legend span')).toHaveCount(5);
});

test('reset countdowns tick down as time passes', async ({ dashboard }) => {
    await advanceAwake(dashboard, 10);

    await expect(meter(dashboard, 'Claude', 'Session')).toContainText('Resets in 2h 4m');
    await expect(meter(dashboard, 'Codex', 'Session')).toContainText('Resets in 28m');
});

test('the updated label ticks with the minutes', async ({ dashboard }) => {
    const label = dashboard.view.locator('.ag-sync .label');
    await expect(label).toHaveText('Updated just now');

    await advanceAwake(dashboard, 5);
    await expect(label).toHaveText('Updated 5 min ago');
});

test('refresh asks the server for just the agents and resets the label', async ({ dashboard, page }) => {
    const label = dashboard.view.locator('.ag-sync .label');
    await advanceAwake(dashboard, 5);
    await expect(label).toHaveText('Updated 5 min ago');

    const request = page.waitForRequest((candidate) => candidate.headers()['x-inertia-partial-data'] !== undefined);
    await dashboard.view.getByRole('button', { name: 'Refresh' }).tap();

    expect((await request).headers()['x-inertia-partial-data']).toBe('agents');
    await expect(label).toHaveText('Updated just now');
});
