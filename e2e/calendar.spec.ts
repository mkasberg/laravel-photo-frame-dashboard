import { expect, test, type Dashboard } from './fixtures';

const LANES = ['wes', 'claudia', 'buzzsaw', 'skidmark'];

const lane = (dashboard: Dashboard, person: string) =>
    dashboard.page.locator('.cal-day .lanes > .lane').nth(LANES.indexOf(person));
const modes = (dashboard: Dashboard) => dashboard.page.locator('.cal-head .seg');
const title = (dashboard: Dashboard) => dashboard.page.locator('.cal-title .serif');
const kicker = (dashboard: Dashboard) => dashboard.page.locator('.cal-title .label');

/** Lets minutes pass with someone touching the screen now and then, so it doesn't drift back to Today. */
async function advanceAwake(dashboard: Dashboard, minutes: number) {
    for (let minute = 0; minute < minutes; minute++) {
        for (let step = 0; step < 3; step++) {
            await dashboard.advance(20_000);
            await dashboard.page.locator('.cal').dispatchEvent('pointerdown');
        }
    }
}

async function pickMode(dashboard: Dashboard, label: string) {
    await modes(dashboard).getByRole('button', { name: label }).tap();
}

async function calendarData(dashboard: Dashboard, label: string) {
    const controls = await dashboard.openDemoControls();
    await controls.getByRole('button', { name: label }).click();
    await controls.locator('.demo-x').click();
}

/** Adds "Haircut" for Claudia today at 3:30 PM through the add sheet. */
async function addHaircut(dashboard: Dashboard) {
    await dashboard.page.getByRole('button', { name: 'Add event' }).tap();
    await dashboard.sheet.getByPlaceholder('What’s happening?').fill('Haircut');
    await dashboard.sheet.locator('.who-btn', { hasText: 'Claudia' }).tap();
    await dashboard.sheet.getByRole('button', { name: 'Add to calendar' }).tap();
}

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('calendar');
});

test('opens on today, by person, with the all-day events above', async ({ dashboard, page }) => {
    await expect(title(dashboard)).toHaveText('Wednesday 10');
    await expect(kicker(dashboard)).toHaveText('June 2026 · Today');
    await expect(modes(dashboard).locator('.is-on')).toHaveText('Today');
    await expect(page.locator('.allday .ad', { hasText: 'Pajama Day at school' })).toBeVisible();
    await expect(page.locator('.allday .ad', { hasText: 'Garbage + recycling night' })).toBeVisible();
});

test("puts each person's events in their lane and family events across the day", async ({ dashboard, page }) => {
    await expect(lane(dashboard, 'skidmark').locator('.ev', { hasText: 'Piano lesson' })).toBeVisible();
    await expect(lane(dashboard, 'buzzsaw').locator('.ev', { hasText: 'Soccer practice' })).toBeVisible();
    await expect(lane(dashboard, 'wes').locator('.ev', { hasText: 'Lunch with Sam' })).toBeVisible();
    await expect(lane(dashboard, 'claudia').locator('.ev', { hasText: 'Lunch with Sam' })).toHaveCount(0);
    await expect(page.locator('.lane-fam .ev', { hasText: "Dinner at Nonna's" })).toBeVisible();
});

test('draws the now line at the current time and greys out what is over', async ({ dashboard, page }) => {
    await expect(page.locator('.now-line .num')).toHaveText('3:18');
    await expect(lane(dashboard, 'wes').locator('.ev', { hasText: 'Lunch with Sam' })).toHaveClass(/is-past/);
    await expect(lane(dashboard, 'skidmark').locator('.ev', { hasText: 'Piano lesson' })).not.toHaveClass(/is-past/);
});

test('the now line moves with the clock', async ({ dashboard, page }) => {
    const line = page.locator('.now-line');
    const before = (await line.boundingBox())!.y;

    await advanceAwake(dashboard, 30);

    await expect(page.locator('.now-line .num')).toHaveText('3:48');
    expect((await line.boundingBox())!.y).toBeGreaterThan(before);
});

test('switches between today, 3 day, week and month and back', async ({ dashboard, page }) => {
    await pickMode(dashboard, '3 Day');
    await expect(title(dashboard)).toHaveText('Wed 10 – Fri 12');
    await expect(page.locator('.day-head')).toHaveCount(3);
    await expect(page.locator('.day-head.is-today')).toContainText('Today');
    await expect(page.locator('.now-line--0')).toBeVisible();

    await pickMode(dashboard, 'Week');
    await expect(kicker(dashboard)).toHaveText('Next 7 days');
    await expect(page.locator('.wk-col')).toHaveCount(7);
    await expect(page.locator('.wk-col.is-today')).toContainText('Wed');

    await pickMode(dashboard, 'Month');
    await expect(title(dashboard)).toHaveText('June');
    await expect(kicker(dashboard)).toHaveText('2026');
    await expect(page.locator('.mo-cell')).toHaveCount(42);
    await expect(page.locator('.mo-cell.is-today')).toContainText('10');

    await pickMode(dashboard, 'Today');
    await expect(page.locator('.cal-day .lanes > .lane')).toHaveCount(4);
    await expect(title(dashboard)).toHaveText('Wednesday 10');
});

test('previous, next and Today move through the days', async ({ dashboard, page }) => {
    const today = page.locator('.cal-head > .btn');
    await expect(today).toHaveClass(/is-hidden/);

    await page.getByRole('button', { name: 'Next' }).tap();
    await expect(title(dashboard)).toHaveText('Thursday 11');
    await expect(kicker(dashboard)).toHaveText('June 2026 · Tomorrow');
    await expect(today).not.toHaveClass(/is-hidden/);
    await expect(page.locator('.now-line')).toHaveCount(0);

    await page.getByRole('button', { name: 'Previous' }).tap();
    await page.getByRole('button', { name: 'Previous' }).tap();
    await expect(title(dashboard)).toHaveText('Tuesday 9');
    await expect(kicker(dashboard)).toHaveText('June 2026 · Yesterday');

    await today.tap();
    await expect(title(dashboard)).toHaveText('Wednesday 10');
});

test('next and previous step by the size of the view', async ({ dashboard, page }) => {
    await pickMode(dashboard, '3 Day');
    await page.getByRole('button', { name: 'Next' }).tap();
    await expect(title(dashboard)).toHaveText('Sat 13 – Mon 15');

    await pickMode(dashboard, 'Month');
    await page.getByRole('button', { name: 'Next' }).tap();
    await expect(title(dashboard)).toHaveText('July');
});

test('tapping a day in the month opens it', async ({ dashboard, page }) => {
    await pickMode(dashboard, 'Month');
    await page
        .locator('.mo-cell:not(.is-out)')
        .filter({ has: page.locator('.num', { hasText: /^12$/ }) })
        .tap();

    await expect(title(dashboard)).toHaveText('Friday 12');
    await expect(modes(dashboard).locator('.is-on')).toHaveText('Today');
    await expect(page.locator('.cal-day .lanes > .lane').first()).toBeVisible();
});

test('a crowded day in the week view links through to the day', async ({ dashboard, page }) => {
    await pickMode(dashboard, 'Week');
    await page.locator('.wk-col.is-today .wk-more').tap();

    await expect(title(dashboard)).toHaveText('Wednesday 10');
    await expect(modes(dashboard).locator('.is-on')).toHaveText('Today');
});

test('tapping an event opens its sheet with the time and when to leave', async ({ dashboard }) => {
    await lane(dashboard, 'skidmark').locator('.ev', { hasText: 'Piano lesson' }).tap();

    await expect(dashboard.sheet.locator('h2')).toHaveText('Piano lesson');
    await expect(dashboard.sheet.locator('.evs-time')).toHaveText('3:45 – 4:30 PM');
    await expect(dashboard.sheet.locator('.evs-leave')).toContainText('Leave by 3:33 PM');
    await expect(dashboard.sheet.locator('.evs-leave')).toContainText('12 min drive');
    await expect(dashboard.sheet).toContainText("Ms. Park's Studio");
    await expect(dashboard.sheet.locator('.chip')).toContainText(['Skidmark']);
    await expect(dashboard.sheet).toContainText('Bring the blue theory book.');
});

test('a family event lists everyone', async ({ dashboard, page }) => {
    await page.locator('.lane-fam .ev', { hasText: "Dinner at Nonna's" }).tap();

    await expect(dashboard.sheet.locator('.chip')).toContainText(['Wes', 'Claudia', 'Buzzsaw', 'Skidmark']);
    await expect(dashboard.sheet.locator('.evs-leave')).toContainText('Leave by 6:10 PM');
});

test('an all-day event says so', async ({ dashboard, page }) => {
    await page.locator('.allday .ad', { hasText: 'Pajama Day at school' }).tap();

    await expect(dashboard.sheet.locator('.evs-time')).toHaveText('All day');
});

test.describe('the demo calendar modes', () => {
    test('Overloaded piles on events, and overlaps collapse into a "more" block', async ({ dashboard }) => {
        await expect(lane(dashboard, 'skidmark').locator('.ev--more')).toHaveCount(0);
        await calendarData(dashboard, 'Overloaded');

        await expect(lane(dashboard, 'claudia').locator('.ev', { hasText: 'Plumber window' })).toBeVisible();
        const more = lane(dashboard, 'skidmark').locator('.ev--more');
        await expect(more).toContainText('+2');

        await more.tap();
        await expect(dashboard.sheet).toContainText('2 more events');
        await expect(dashboard.sheet.locator('.more-row')).toHaveCount(2);
        await dashboard.sheet.locator('.more-row', { hasText: 'Swim make-up' }).tap();
        await expect(dashboard.sheet.locator('h2')).toHaveText('Swim make-up');
        await expect(dashboard.sheet.locator('.evs-leave')).toContainText('Leave by 4:05 PM');
    });

    test("Empty day clears today's timed events but keeps the all-day ones", async ({ dashboard, page }) => {
        await calendarData(dashboard, 'Empty day');

        await expect(page.locator('.cal-empty')).toContainText('Nothing on the calendar.');
        await expect(page.locator('.cal-day .ev')).toHaveCount(0);
        await expect(page.locator('.allday .ad', { hasText: 'Pajama Day at school' })).toBeVisible();

        await calendarData(dashboard, 'Normal day');
        await expect(lane(dashboard, 'skidmark').locator('.ev', { hasText: 'Piano lesson' })).toBeVisible();
    });
});

test.describe('adding an event', () => {
    test('shows it on the calendar and the server keeps it', async ({ dashboard }) => {
        await addHaircut(dashboard);

        await expect(dashboard.sheet).toHaveCount(0);
        await expect(dashboard.toast).toContainText('Added Haircut · Today 3:30 PM');
        await expect(lane(dashboard, 'claudia').locator('.ev', { hasText: 'Haircut' })).toBeVisible();

        await dashboard.reload();
        const added = lane(dashboard, 'claudia').locator('.ev', { hasText: 'Haircut' });
        await expect(added).toBeVisible();
        await added.tap();
        await expect(dashboard.sheet.locator('.evs-time')).toHaveText('3:30 – 4:30 PM');
    });

    test('can go on another day, for everyone', async ({ dashboard, page }) => {
        await page.getByRole('button', { name: 'Add event' }).tap();
        await dashboard.sheet.locator('.chip--ghost', { hasText: 'Dinner out' }).tap();
        await dashboard.sheet.locator('.who-btn', { hasText: 'Everyone' }).tap();
        await dashboard.sheet.locator('.chip', { hasText: 'Tomorrow' }).tap();
        await dashboard.sheet.locator('.chip', { hasText: '6 PM' }).tap();
        await dashboard.sheet.getByRole('button', { name: 'Add to calendar' }).tap();

        await expect(dashboard.toast).toContainText('Added Dinner out · Tomorrow 6:00 PM');
        await expect(title(dashboard)).toHaveText('Thursday 11');
        await expect(page.locator('.lane-fam .ev', { hasText: 'Dinner out' })).toBeVisible();
    });

    test('Cancel leaves the calendar alone', async ({ dashboard, page }) => {
        await page.getByRole('button', { name: 'Add event' }).tap();
        await dashboard.sheet.getByPlaceholder('What’s happening?').fill('Haircut');
        await dashboard.sheet.getByRole('button', { name: 'Cancel' }).tap();

        await expect(dashboard.sheet).toHaveCount(0);
        await expect(page.locator('.ev', { hasText: 'Haircut' })).toHaveCount(0);
    });

    test('undo removes it from the server', async ({ dashboard, page }) => {
        // The save redirects back to the page; once that comes back the server has named the event.
        const saved = page.waitForResponse(
            (response) => response.request().method() === 'GET' && new URL(response.url()).pathname === '/',
        );
        await addHaircut(dashboard);
        await saved;

        const deleted = page.waitForRequest((request) => request.method() === 'DELETE');
        await dashboard.toast.getByRole('button', { name: 'Undo' }).tap();
        await deleted;
        await expect(page.locator('.ev', { hasText: 'Haircut' })).toHaveCount(0);

        await dashboard.reload();
        await expect(page.locator('.ev', { hasText: 'Haircut' })).toHaveCount(0);
        await expect(lane(dashboard, 'skidmark').locator('.ev', { hasText: 'Piano lesson' })).toBeVisible();
    });

    test('undo tapped before the server answers still removes it', async ({ dashboard, page }) => {
        let answer: () => void = () => {};
        const held = new Promise<void>((resolve) => (answer = resolve));
        await page.route('**/events', async (route) => {
            await held;
            await route.continue();
        });
        await addHaircut(dashboard);
        await dashboard.toast.getByRole('button', { name: 'Undo' }).tap();

        const deleted = page.waitForRequest((request) => request.method() === 'DELETE');
        answer();
        await deleted;

        await dashboard.reload();
        await expect(page.locator('.ev', { hasText: 'Haircut' })).toHaveCount(0);
    });

    test('a failed save takes it back off the calendar and says so', async ({ dashboard, page }) => {
        await page.route('**/events', (route) => route.abort());
        await addHaircut(dashboard);

        await expect(dashboard.toast).toContainText("Couldn't reach the server");
        await expect(page.locator('.ev', { hasText: 'Haircut' })).toHaveCount(0);
    });
});
