import { expect, test, type Dashboard } from './fixtures';

const lane = (dashboard: Dashboard, id: string) => dashboard.page.locator(`.ch-lane[data-lane="${id}"]`);
const chore = (dashboard: Dashboard, id: string, title: string) =>
    lane(dashboard, id).locator('.ch', { hasText: title });
const stars = (dashboard: Dashboard, id: string) => lane(dashboard, id).locator('.ch-stars .num');
const progress = (dashboard: Dashboard) => dashboard.page.locator('.t-progress .num');

/** Taps a chore and lets the short "checking" moment pass, so the change has gone to the server. */
async function complete(dashboard: Dashboard, id: string, title: string) {
    await chore(dashboard, id, title).tap();
    await dashboard.advance(400);
}

async function setTime(dashboard: Dashboard, label: string) {
    const controls = await dashboard.openDemoControls();
    await controls.getByRole('button', { name: label }).click();
    await controls.locator('.demo-x').click();
}

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('tasks');
});

test('shows the routine for the time of day with its progress and star tallies', async ({ dashboard, page }) => {
    await expect(page.locator('.t-title .label')).toHaveText('Right now · 11 AM – 5 PM');
    await expect(page.locator('.t-title h1')).toHaveText('After school');
    await expect(progress(dashboard)).toHaveText('5/14');
    await expect(stars(dashboard, 'buzzsaw')).toHaveText('42');
    await expect(stars(dashboard, 'skidmark')).toHaveText('57');
    await expect(lane(dashboard, 'any').locator('.ch-sub')).toHaveText('Up for grabs');
});

test('the routine follows the time of day', async ({ dashboard, page }) => {
    await setTime(dashboard, '7:10 AM');

    await expect(page.locator('.t-title h1')).toHaveText('Morning');
    await expect(page.locator('.t-title .label')).toHaveText('Right now · 6 – 11 AM');
    await expect(progress(dashboard)).toHaveText('8/9');
    await expect(chore(dashboard, 'skidmark', 'Get dressed')).not.toHaveClass(/is-done/);

    await setTime(dashboard, '7:45 PM');
    await expect(page.locator('.t-title h1')).toHaveText('Evening');
});

test('the routine buttons look at another routine without changing what is current', async ({ dashboard, page }) => {
    await page.locator('.t-head .seg').getByRole('button', { name: 'Evening' }).tap();

    await expect(page.locator('.t-title h1')).toHaveText('Evening');
    await expect(page.locator('.t-title .label')).toHaveText('5 – 10 PM');
    await expect(progress(dashboard)).toHaveText('0/10');
});

test('completing a chore updates the progress and stars, and the server keeps it', async ({ dashboard }) => {
    await chore(dashboard, 'buzzsaw', 'Homework').tap();
    await expect(chore(dashboard, 'buzzsaw', 'Homework')).toHaveClass(/is-checking/);
    await dashboard.advance(400);

    await expect(chore(dashboard, 'buzzsaw', 'Homework')).toHaveClass(/is-done/);
    await expect(progress(dashboard)).toHaveText('6/14');
    await expect(stars(dashboard, 'buzzsaw')).toHaveText('44');
    await expect(lane(dashboard, 'buzzsaw').locator('.ch-ring .num')).toHaveText('2/3');
    await expect(dashboard.toast).toContainText('Homework done · +2★ Buzzsaw');

    await dashboard.reload();
    await expect(chore(dashboard, 'buzzsaw', 'Homework')).toHaveClass(/is-done/);
    await expect(stars(dashboard, 'buzzsaw')).toHaveText('44');
    await expect(progress(dashboard)).toHaveText('6/14');
});

test("finishing a person's last chore marks their lane complete", async ({ dashboard }) => {
    await complete(dashboard, 'buzzsaw', 'Homework');
    await complete(dashboard, 'buzzsaw', 'Pack soccer bag');

    await expect(lane(dashboard, 'buzzsaw')).toHaveClass(/is-complete/);
    await expect(lane(dashboard, 'buzzsaw').locator('.ch-alldone')).toContainText('All done');
    await expect(lane(dashboard, 'buzzsaw').locator('.ch-ring .num')).toHaveText('✓');
});

test('undo takes the chore and its stars back, on the server too', async ({ dashboard }) => {
    await complete(dashboard, 'buzzsaw', 'Homework');
    await dashboard.toast.getByRole('button', { name: 'Undo' }).click();

    await expect(chore(dashboard, 'buzzsaw', 'Homework')).not.toHaveClass(/is-done/);
    await expect(stars(dashboard, 'buzzsaw')).toHaveText('42');
    await expect(progress(dashboard)).toHaveText('5/14');

    await dashboard.reload();
    await expect(chore(dashboard, 'buzzsaw', 'Homework')).not.toHaveClass(/is-done/);
    await expect(stars(dashboard, 'buzzsaw')).toHaveText('42');
});

test('tapping a done chore marks it not done and takes its stars back', async ({ dashboard }) => {
    await expect(chore(dashboard, 'skidmark', 'Unpack lunchbox')).toHaveClass(/is-done/);

    await chore(dashboard, 'skidmark', 'Unpack lunchbox').tap();

    await expect(chore(dashboard, 'skidmark', 'Unpack lunchbox')).not.toHaveClass(/is-done/);
    await expect(stars(dashboard, 'skidmark')).toHaveText('56');
    await expect(progress(dashboard)).toHaveText('4/14');

    await dashboard.reload();
    await expect(chore(dashboard, 'skidmark', 'Unpack lunchbox')).not.toHaveClass(/is-done/);
    await expect(stars(dashboard, 'skidmark')).toHaveText('56');
});

test('a chore anyone can do asks who did it, and the stars go to them', async ({ dashboard, page }) => {
    await chore(dashboard, 'any', 'Empty dishwasher').tap();
    await expect(dashboard.sheet).toContainText('Who did it?');
    await dashboard.sheet.getByRole('button', { name: 'Skidmark' }).tap();
    await dashboard.advance(400);

    await expect(dashboard.sheet).toHaveCount(0);
    await expect(chore(dashboard, 'any', 'Empty dishwasher')).toHaveClass(/is-done/);
    await expect(chore(dashboard, 'any', 'Empty dishwasher')).toContainText('Skidmark');
    await expect(stars(dashboard, 'skidmark')).toHaveText('59');
    await expect(dashboard.toast).toContainText('Empty dishwasher done · +2★ Skidmark');

    await dashboard.reload();
    await expect(chore(dashboard, 'any', 'Empty dishwasher')).toContainText('Skidmark');
    await expect(stars(dashboard, 'skidmark')).toHaveText('59');
    expect(page.url()).toContain('#tasks');
});

test('finishing the last chore of a routine celebrates it', async ({ dashboard }) => {
    await setTime(dashboard, '7:10 AM');
    await complete(dashboard, 'skidmark', 'Get dressed');

    await expect(progress(dashboard)).toHaveText('9/9');
    await expect(dashboard.toast).toContainText('Morning routine complete!');

    await dashboard.reload();
    await expect(dashboard.page.locator('.t-title h1')).toHaveText('After school');
    await dashboard.page.locator('.t-head .seg').getByRole('button', { name: 'Morning' }).tap();
    await expect(progress(dashboard)).toHaveText('9/9');
});

test('a failed save rolls the chore back and says so', async ({ dashboard, page }) => {
    await page.route('**/chores/*/completion', (route) => route.abort());
    await complete(dashboard, 'buzzsaw', 'Homework');

    await expect(dashboard.toast).toContainText("Couldn't reach the server");
    await expect(chore(dashboard, 'buzzsaw', 'Homework')).not.toHaveClass(/is-done/);
    await expect(stars(dashboard, 'buzzsaw')).toHaveText('42');
});
