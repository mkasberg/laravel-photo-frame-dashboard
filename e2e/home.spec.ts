import { expect, test, type Dashboard } from './fixtures';

/** Lets page time pass in steps with a touch between them, so idle doesn't take the screen away. */
async function stayAwake(dashboard: Dashboard, ms: number) {
    for (let left = ms; left > 0; left -= 50_000) {
        await dashboard.page.locator('.home').dispatchEvent('pointerdown');
        await dashboard.advance(Math.min(left, 50_000));
    }
}

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open();
});

test('the hero counts down to the next event and when to leave', async ({ page }) => {
    const hero = page.locator('.h-hero');

    await expect(hero.locator('.h-hero-title')).toHaveText('Piano lesson');
    await expect(hero.locator('.h-hero-count')).toHaveText('27min');
    await expect(hero.locator('.pill')).toHaveText('Leave in 15 min');
});

test('it is time to leave once the travel time runs out', async ({ dashboard, page }) => {
    await stayAwake(dashboard, 16 * 60_000);

    await expect(page.locator('.h-hero .pill--alert')).toHaveText('Leave now');
    await expect(page.locator('.h-time')).toHaveText('3:34PM');
});

test('tapping the hero shows the event', async ({ dashboard, page }) => {
    await page.locator('.h-hero').click();

    await expect(dashboard.sheet.locator('h2')).toHaveText('Piano lesson');
    await expect(dashboard.sheet).toContainText('Leave by 3:33 PM');
    await expect(dashboard.sheet).toContainText("Ms. Park's Studio");
});

test.describe('once the day is done', () => {
    test.use({ pinnedTime: '2026-06-11T03:40:00Z' });

    test('the hero shows the next thing coming up', async ({ page }) => {
        const hero = page.locator('.h-hero--empty');

        await expect(hero.locator('.h-hero-title')).toHaveText([
            'Nothing else scheduled today.',
            'Thu, June 11: Wes in Montréal',
        ]);
        await expect(hero.locator('.h-hero-meta')).toHaveText('All day · Hotel William Gray');
        for (const title of await hero.locator('.h-hero-title').all()) {
            expect(
                await title.evaluate((element) => element.scrollHeight <= element.clientHeight),
                'the title is cut off',
            ).toBe(true);
        }
    });
});

test.describe('with nothing coming up this week', () => {
    test.use({ pinnedTime: '2026-07-26T16:00:00Z' });

    test('the hero says to enjoy the quiet', async ({ page }) => {
        const hero = page.locator('.h-hero--empty');

        await expect(hero.locator('.h-hero-title')).toHaveText(['Nothing scheduled today.', 'Enjoy the quiet.']);
        await expect(hero.locator('.h-hero-meta')).toHaveCount(0);
    });
});

test('each lane lists what is left of the day for that person', async ({ page }) => {
    const lane = (name: string) =>
        page.locator('.h-lane').filter({ has: page.locator('.h-lane-head', { hasText: name }) });

    await expect(lane('Skidmark').locator('.h-ev').first()).toContainText('3:45Piano lesson');
    await expect(lane('Wes').locator('.h-ev')).toHaveCount(2);
});

test('the weather says what to expect', async ({ page }) => {
    await expect(page.locator('.h-wx-temp')).toHaveText('59°');
    await expect(page.locator('.h-wx-meta')).toContainText('H 63° L 46°');
    await expect(page.locator('.h-wx-say')).toContainText('Rain from 4 PM.');
    await expect(page.locator('.h-hr')).toHaveCount(7);
});

test('the weather opens the forecast', async ({ page }) => {
    await page.locator('.h-weather').click();
    await expect(page.locator('.rail-item.is-active')).toHaveText('Weather');
});

test('tiles open their screens', async ({ dashboard, page }) => {
    await page.locator('.h-shop').click();
    await expect(page.locator('.rail-item.is-active')).toHaveText('Shopping');

    await dashboard.go('Today');
    await page.locator('.h-status').click();
    await expect(page.locator('.rail-item.is-active')).toHaveText('Home');

    await dashboard.go('Today');
    await page.locator('.h-photo').click();
    await expect(page.locator('.rail-item.is-active')).toHaveText('Photos');
});

test('the shopping tile follows the list', async ({ dashboard, page }) => {
    await expect(page.locator('.h-shop .h-stat .num')).toHaveText('21');

    await dashboard.go('Shopping');
    await page.getByPlaceholder('Add an item…').fill('blueberries');
    await page.getByPlaceholder('Add an item…').press('Enter');
    await dashboard.go('Today');

    await expect(page.locator('.h-shop .h-stat .num')).toHaveText('22');
    await expect(page.locator('.h-recent li').first()).toHaveText('Blueberries');
});

test('the household lists everyone by name, in their colours', async ({ page }) => {
    await expect(page.locator('.h-who')).toHaveText(['WWes', 'CClaudia', 'BBuzzsaw', 'SSkidmark']);
});

test.describe('with five people', () => {
    test.use({
        morePeople: '[[people]]\nname = "Tadpole"\ncolor = "#8A4FFF"\n',
    });

    test('everyone still fits at the top and in the lanes', async ({ page }) => {
        const who = page.locator('.h-who');
        await expect(who).toHaveText(['WWes', 'CClaudia', 'BBuzzsaw', 'SSkidmark', 'TTadpole']);

        const rows = await who.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect()));
        for (let i = 1; i < rows.length; i++) {
            expect(rows[i].top - rows[i - 1].bottom, 'people crowd each other').toBeGreaterThanOrEqual(4);
        }

        for (const head of await page.locator('.h-lane-head').all()) {
            const fits = (element: Element) => element.scrollWidth <= element.clientWidth;
            expect(await head.evaluate(fits), 'the lane head overflows').toBe(true);
            expect(await head.locator('b').evaluate(fits), 'the name is cut short').toBe(true);
        }
    });
});
