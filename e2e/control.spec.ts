import { expect, test, type Dashboard } from './fixtures';

const tile = (dashboard: Dashboard, name: string) =>
    dashboard.view
        .locator('.tile')
        .filter({ has: dashboard.page.locator('.tile-name', { hasText: new RegExp(`^${name}$`) }) });
const state = (dashboard: Dashboard, name: string) => tile(dashboard, name).locator('.tile-state');
const summary = (dashboard: Dashboard, label: string) => dashboard.view.locator('.sum', { hasText: label });

/** Holds a locked tile for `ms` of the page's clock, as a finger would. */
async function hold(dashboard: Dashboard, target: ReturnType<typeof tile>, ms: number) {
    await target.dispatchEvent('pointerdown', { button: 0, isPrimary: true });
    await dashboard.advance(ms);
    await target.dispatchEvent('pointerup', { button: 0, isPrimary: true });
}

/** Drags across the tile by `fraction` of its width, in several moves. */
async function drag(dashboard: Dashboard, target: ReturnType<typeof tile>, fraction: number) {
    const box = (await target.boundingBox())!;
    const y = box.y + box.height / 2;
    const x = box.x + box.width / 2;
    await dashboard.page.mouse.move(x, y);
    await dashboard.page.mouse.down();
    await dashboard.page.mouse.move(x + (box.width * fraction) / 2, y, { steps: 4 });
    await dashboard.page.mouse.move(x + box.width * fraction, y, { steps: 4 });
    await dashboard.page.mouse.up();
}

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('control');
});

test('tapping a light turns it on, and the server keeps it', async ({ dashboard }) => {
    await expect(state(dashboard, 'Island')).toHaveText('Off');

    await tile(dashboard, 'Island').tap();
    await expect(state(dashboard, 'Island')).toHaveText('100%');
    await expect(summary(dashboard, 'Lights').locator('.num')).toHaveText('6');

    await dashboard.reload();
    await expect(state(dashboard, 'Island')).toHaveText('100%');
    await tile(dashboard, 'Island').tap();
    await expect(state(dashboard, 'Island')).toHaveText('Off');
});

test('dragging a dimmer sets a level and sends one request on release', async ({ dashboard, page }) => {
    const patches: string[] = [];
    page.on('request', (request) => request.method() === 'PATCH' && patches.push(request.url()));
    await expect(state(dashboard, 'Floor Lamp')).toHaveText('45%');

    await drag(dashboard, tile(dashboard, 'Floor Lamp'), 0.2);

    await expect(state(dashboard, 'Floor Lamp')).toHaveText(/^6[4-6]%$/);
    const level = await state(dashboard, 'Floor Lamp').innerText();
    expect(patches).toHaveLength(1);
    expect(patches[0]).toContain('/devices/l-lamp');

    await dashboard.reload();
    await expect(state(dashboard, 'Floor Lamp')).toHaveText(level);
});

test('dragging a light all the way down turns it off', async ({ dashboard }) => {
    await drag(dashboard, tile(dashboard, 'Floor Lamp'), -1);
    await expect(state(dashboard, 'Floor Lamp')).toHaveText('Off');

    await dashboard.reload();
    await expect(state(dashboard, 'Floor Lamp')).toHaveText('Off');
});

test('blinds close and open with a tap', async ({ dashboard }) => {
    await expect(state(dashboard, 'Blinds')).toHaveText('60% open');

    await tile(dashboard, 'Blinds').tap();
    await expect(state(dashboard, 'Blinds')).toHaveText('Closed');
    await dashboard.reload();
    await expect(state(dashboard, 'Blinds')).toHaveText('Closed');

    await tile(dashboard, 'Blinds').tap();
    await expect(state(dashboard, 'Blinds')).toHaveText('Open');
    await dashboard.reload();
    await expect(state(dashboard, 'Blinds')).toHaveText('Open');
});

test('a light that does not answer rolls back and names itself', async ({ dashboard }) => {
    await tile(dashboard, 'String Lights').tap();
    await expect(state(dashboard, 'String Lights')).toHaveText('100%');

    // The server makes it wait 2.6 s of real time before giving up.
    await expect(dashboard.toast).toContainText("Couldn't reach String Lights", { timeout: 8_000 });
    await expect(state(dashboard, 'String Lights')).toHaveText('Off');

    await dashboard.reload();
    await expect(state(dashboard, 'String Lights')).toHaveText('Off');
});

test('a scene sets its lights and blinds, and the server keeps them', async ({ dashboard }) => {
    await dashboard.view.locator('.scene', { hasText: 'Movie' }).tap();

    await expect(dashboard.view.locator('.scene.is-on')).toHaveText('Movie');
    await expect(dashboard.toast).toContainText('Movie scene on');
    await expect(state(dashboard, 'Pendants')).toHaveText('Off');
    await expect(state(dashboard, 'Floor Lamp')).toHaveText('15%');
    await expect(state(dashboard, 'Blinds')).toHaveText('Closed');
    await expect(state(dashboard, 'Mantel')).toHaveText('30%');

    await dashboard.reload();
    await expect(state(dashboard, 'Pendants')).toHaveText('Off');
    await expect(state(dashboard, 'Mantel')).toHaveText('30%');
    await expect(state(dashboard, 'Blinds')).toHaveText('Closed');
});

test('undoing a scene puts the devices back', async ({ dashboard }) => {
    await dashboard.view.locator('.scene', { hasText: 'Movie' }).tap();
    await expect(state(dashboard, 'Pendants')).toHaveText('Off');

    await dashboard.toast.getByRole('button', { name: 'Undo' }).tap();
    await expect(state(dashboard, 'Pendants')).toHaveText('80%');
    await expect(dashboard.view.locator('.scene.is-on')).toHaveCount(0);

    await dashboard.reload();
    await expect(state(dashboard, 'Pendants')).toHaveText('80%');
    await expect(state(dashboard, 'Mantel')).toHaveText('Off');
});

test('the thermostat steps up and down and keeps its setpoint', async ({ dashboard, page }) => {
    await expect(page.locator('.th-set .num')).toHaveText('21.5°');

    await page.getByRole('button', { name: 'Warmer' }).tap();
    await page.getByRole('button', { name: 'Warmer' }).tap();
    await expect(page.locator('.th-set .num')).toHaveText('22.5°');
    await page.getByRole('button', { name: 'Cooler' }).tap();
    await expect(page.locator('.th-set .num')).toHaveText('22°');
    await expect(summary(dashboard, 'Climate')).toContainText('Heating to 22°');

    await dashboard.reload();
    await expect(page.locator('.th-set .num')).toHaveText('22°');
});

test('the thermostat mode changes, and warming it from off turns the heat on', async ({ dashboard, page }) => {
    await page.locator('.hc-climate .seg button', { hasText: 'Off' }).tap();
    await expect(summary(dashboard, 'Climate')).toContainText('System off');

    await dashboard.reload();
    await expect(page.locator('.hc-climate .seg button.is-on')).toHaveText('Off');

    await page.getByRole('button', { name: 'Warmer' }).tap();
    await expect(page.locator('.hc-climate .seg button.is-on')).toHaveText('Heat');
    await dashboard.reload();
    await expect(page.locator('.hc-climate .seg button.is-on')).toHaveText('Heat');
});

test('media pauses and plays', async ({ dashboard, page }) => {
    await expect(summary(dashboard, 'Media').locator('.num')).toHaveText('Playing');

    await page.getByRole('button', { name: 'Play/Pause' }).tap();
    await expect(summary(dashboard, 'Media').locator('.num')).toHaveText('Paused');
    await dashboard.reload();
    await expect(summary(dashboard, 'Media').locator('.num')).toHaveText('Paused');

    await page.getByRole('button', { name: 'Play/Pause' }).tap();
    await expect(summary(dashboard, 'Media').locator('.num')).toHaveText('Playing');
});

test('a locked door needs a hold to unlock, and a tap locks it again', async ({ dashboard }) => {
    await expect(state(dashboard, 'Front Door')).toContainText('Locked');
    await expect(summary(dashboard, 'Security').locator('.num')).toHaveText('Locked');

    await tile(dashboard, 'Front Door').tap();
    await expect(dashboard.toast).toContainText('Hold for a second to unlock Front Door');
    await expect(state(dashboard, 'Front Door')).toContainText('Locked');

    await hold(dashboard, tile(dashboard, 'Front Door'), 1_000);
    await expect(dashboard.toast).toContainText('Front Door unlocked');
    await expect(state(dashboard, 'Front Door')).toContainText('Unlocked');
    await expect(summary(dashboard, 'Security')).toContainText('Front Door open');

    await dashboard.reload();
    await expect(state(dashboard, 'Front Door')).toContainText('Unlocked');

    await tile(dashboard, 'Front Door').tap();
    await expect(state(dashboard, 'Front Door')).toContainText('Locked');
    await expect(summary(dashboard, 'Security').locator('.num')).toHaveText('Locked');
});

test('the garage opens only after sliding to confirm, then travels for four seconds', async ({ dashboard, page }) => {
    await tile(dashboard, 'Garage').tap();
    await expect(dashboard.sheet).toContainText('Open the garage?');

    // A short slide isn't enough.
    const knob = dashboard.sheet.locator('.sc-knob');
    const track = (await dashboard.sheet.locator('.slide-confirm').boundingBox())!;
    const start = (await knob.boundingBox())!;
    const y = start.y + start.height / 2;
    const x = start.x + start.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 100, y, { steps: 4 });
    await page.mouse.up();
    await expect(dashboard.sheet).toContainText('Open the garage?');
    await expect(state(dashboard, 'Garage')).toHaveText('Closed');

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + track.width, y, { steps: 6 });
    await page.mouse.up();

    await expect(dashboard.sheet).toHaveCount(0);
    await expect(state(dashboard, 'Garage')).toHaveText('Opening…');
    await expect(summary(dashboard, 'Security')).toContainText('Garage opening');

    await dashboard.advance(4_000);
    await expect(state(dashboard, 'Garage')).toHaveText('Open');
    await expect(dashboard.toast).toContainText('Garage open');

    await dashboard.reload();
    await expect(state(dashboard, 'Garage')).toHaveText('Open');
});

test('the lights summary turns everything off', async ({ dashboard }) => {
    await expect(summary(dashboard, 'Lights')).toContainText('5');
    await expect(summary(dashboard, 'Lights')).toContainText('on in 4 rooms');

    await summary(dashboard, 'Lights').tap();
    await dashboard.sheet.getByRole('button', { name: 'Turn everything off' }).tap();
    await expect(dashboard.toast).toContainText('Turned off 5 lights');
    await expect(summary(dashboard, 'Lights').locator('.num')).toHaveText('0');

    await dashboard.reload();
    await expect(summary(dashboard, 'Lights').locator('.num')).toHaveText('0');
});

test('undoing turn everything off brings the lights back', async ({ dashboard }) => {
    await summary(dashboard, 'Lights').tap();
    await dashboard.sheet.getByRole('button', { name: 'Turn everything off' }).tap();
    await expect(summary(dashboard, 'Lights').locator('.num')).toHaveText('0');

    await dashboard.toast.getByRole('button', { name: 'Undo' }).tap();
    await expect(summary(dashboard, 'Lights').locator('.num')).toHaveText('5');

    await dashboard.reload();
    await expect(summary(dashboard, 'Lights').locator('.num')).toHaveText('5');
});
