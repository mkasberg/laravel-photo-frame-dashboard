import { expect, test, type Dashboard } from './fixtures';

const THERMOSTAT = 'climate.main_floor';

const setpoint = (dashboard: Dashboard) => dashboard.view.locator('.th-set .num');
const button = (dashboard: Dashboard, name: string) => dashboard.view.getByRole('button', { name, exact: true });
const tile = (dashboard: Dashboard, name: string) =>
    dashboard.view
        .locator('.tile')
        .filter({ has: dashboard.page.locator('.tile-name', { hasText: new RegExp(`^${name}$`) }) });

test('shows the thermostat and sensors from Home Assistant', async ({ dashboard }) => {
    await dashboard.open('control');

    await expect(dashboard.view.locator('.hc-climate .label')).toHaveText('Climate · Main Floor');
    await expect(setpoint(dashboard)).toHaveText('72°');
    await expect(dashboard.view.locator('.th-now')).toContainText('71° inside');
    await expect(dashboard.view.locator('.th-now')).toContainText('26% humidity');
    await expect(dashboard.view.locator('.th-verb')).toHaveText('Heating');
    // Only the modes the thermostat offers, with off last...
    await expect(dashboard.view.locator('.seg button')).toHaveText(['Heat', 'Cool', 'Auto', 'Off']);
    await expect(button(dashboard, 'Heat')).toHaveClass('is-on');

    await expect(tile(dashboard, 'Garage').locator('.tile-state')).toHaveText('Closed');
    await expect(tile(dashboard, 'Garage')).not.toHaveClass(/is-warn/);
    await expect(tile(dashboard, "Buzzsaw's Room").locator('.tile-state')).toHaveText('74°');
});

test('warmer and cooler change the setpoint a degree at a time, and Home Assistant keeps it', async ({
    dashboard,
    homeAssistant,
}) => {
    await dashboard.open('control');

    await button(dashboard, 'Warmer').tap();
    await expect(setpoint(dashboard)).toHaveText('73°');
    await button(dashboard, 'Warmer').tap();
    await button(dashboard, 'Cooler').tap();
    await expect(setpoint(dashboard)).toHaveText('73°');

    await expect.poll(() => homeAssistant.calls.length).toBe(3);
    expect(homeAssistant.calls[0]).toEqual({
        service: 'set_temperature',
        data: { entity_id: THERMOSTAT, temperature: 73 },
    });

    await dashboard.reload();
    await expect(setpoint(dashboard)).toHaveText('73°');
});

test("the setpoint stops at the thermostat's limit", async ({ dashboard, homeAssistant }) => {
    homeAssistant.set(THERMOSTAT, { attributes: { temperature: 92 } });
    await dashboard.open('control');

    await button(dashboard, 'Warmer').tap();
    await expect(setpoint(dashboard)).toHaveText('92°');
    expect(homeAssistant.calls).toEqual([]);
});

test('switching the mode goes through Home Assistant', async ({ dashboard, homeAssistant }) => {
    await dashboard.open('control');

    await button(dashboard, 'Cool').tap();
    await expect(button(dashboard, 'Cool')).toHaveClass('is-on');
    await expect
        .poll(() => homeAssistant.calls)
        .toEqual([{ service: 'set_hvac_mode', data: { entity_id: THERMOSTAT, hvac_mode: 'cool' } }]);

    await dashboard.reload();
    await expect(button(dashboard, 'Cool')).toHaveClass('is-on');
    await expect(button(dashboard, 'Heat')).not.toHaveClass('is-on');
});

test('auto keeps a range, and warmer moves both ends', async ({ dashboard, homeAssistant }) => {
    await dashboard.open('control');

    await button(dashboard, 'Auto').tap();
    await expect(setpoint(dashboard)).toHaveText('69–75°');
    await expect(dashboard.view.locator('.th-set small')).toHaveText('Keep between');

    await button(dashboard, 'Warmer').tap();
    await expect(setpoint(dashboard)).toHaveText('70–76°');
    await expect
        .poll(() => homeAssistant.calls.at(-1))
        .toEqual({
            service: 'set_temperature',
            data: { entity_id: THERMOSTAT, target_temp_low: 70, target_temp_high: 76 },
        });
});

test('with the system off there is no setpoint to change', async ({ dashboard }) => {
    await dashboard.open('control');

    await button(dashboard, 'Off').tap();
    await expect(setpoint(dashboard)).toHaveText('Off');
    await expect(button(dashboard, 'Warmer')).toBeDisabled();
    await expect(button(dashboard, 'Cooler')).toBeDisabled();
});

test('an open garage door stands out here and on Today', async ({ dashboard, homeAssistant }) => {
    homeAssistant.set('binary_sensor.garage_door', { state: 'on' });
    await dashboard.open('control');

    await expect(tile(dashboard, 'Garage')).toHaveClass(/is-warn/);
    await expect(tile(dashboard, 'Garage').locator('.tile-state')).toHaveText('Open');

    await dashboard.go('Today');
    const status = dashboard.view.locator('.h-status');
    await expect(status.locator('.h-st-row.is-warn')).toHaveText('Garage open');
    await expect(status.locator('.h-st-row').first()).toHaveText('71°inside');
});

test('a change Home Assistant never gets rolls back and says so', async ({ dashboard, homeAssistant }) => {
    await dashboard.open('control');
    await homeAssistant.stop();

    await button(dashboard, 'Warmer').tap();

    await expect(dashboard.toast).toContainText("Couldn't reach the thermostat");
    await expect(setpoint(dashboard)).toHaveText('72°');
});

test('says so calmly when Home Assistant is down', async ({ dashboard, homeAssistant }) => {
    await homeAssistant.stop();
    await dashboard.open('control');

    await expect(dashboard.view.locator('.hc-note')).toContainText('Can’t reach Home Assistant');
    await expect(dashboard.view.locator('.hc-climate')).toHaveCount(0);

    await dashboard.go('Today');
    await expect(dashboard.view.locator('.h-status')).toContainText('Can’t reach the house');
});

test.describe('without Home Assistant', () => {
    test.use({ homeAssistantConfigured: false });

    test('says how to connect it', async ({ dashboard }) => {
        await dashboard.open('control');

        await expect(dashboard.view.locator('.hc-note')).toContainText('Home Assistant isn’t connected');
        await expect(dashboard.view.locator('.hc-note')).toContainText('HOME_ASSISTANT_TOKEN');
    });
});
