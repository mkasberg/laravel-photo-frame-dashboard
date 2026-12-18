import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';

/** A real finger swipe across the middle of the screen, from x `from` to x `to`. */
async function swipe(page: Page, from: number, to: number): Promise<void> {
    const touch = await page.context().newCDPSession(page);
    const point = (x: number) => [{ x, y: 400 }];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from) });
    for (let step = 1; step <= 5; step++) {
        await touch.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: point(from + ((to - from) * step) / 5),
        });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
}

test('opens on Today at the pinned time', async ({ dashboard, page }) => {
    await dashboard.open();

    await expect(page.locator('.rail-item.is-active')).toHaveText('Today');
    await expect(page.locator('.h-time')).toHaveText('3:18PM');
    await expect(page.locator('.h-date')).toHaveText('Wednesday June 10');
});

test('the sidebar switches screens and remembers which one in the URL', async ({ dashboard, page }) => {
    await dashboard.open();

    await dashboard.go('Shopping');
    await expect(page.locator('.rail-item.is-active')).toHaveText('Shopping');
    await expect(dashboard.view.locator('.shop')).toBeVisible();
    expect(new URL(page.url()).hash).toBe('#shopping');
});

test('a link to a screen opens it', async ({ dashboard, page }) => {
    await dashboard.open('control');

    await expect(page.locator('.rail-item.is-active')).toHaveText('Home');
});

test('number keys switch screens', async ({ dashboard, page }) => {
    await dashboard.open();

    await page.keyboard.press('3');
    await expect(page.locator('.rail-item.is-active')).toHaveText('Shopping');
    await page.keyboard.press('1');
    await expect(page.locator('.rail-item.is-active')).toHaveText('Today');
});

test('saving a change keeps the screen in the URL, so a reload comes back to it', async ({ dashboard, page }) => {
    await dashboard.open('shopping');
    await page.locator('.s-row', { hasText: 'Avocados' }).getByRole('button', { name: 'More' }).click();
    await expect(page.locator('.s-row', { hasText: 'Avocados' }).locator('.s-qty .num')).toHaveText('4');

    expect(new URL(page.url()).hash).toBe('#shopping');
});

test('shows the startup tip once', async ({ dashboard }) => {
    await dashboard.open('home', { tip: true });

    await dashboard.advance(1_500);
    await expect(dashboard.toast).toContainText('press and hold the clock');
    await dashboard.advance(6_500);
    await expect(dashboard.toast).toHaveCount(0);
});

test.describe('when nobody touches it', () => {
    test('goes back to Today after a minute', async ({ dashboard, page }) => {
        await dashboard.open('shopping');

        // The countdown started at load, and opening the page already ran 7.5 s of it.
        await dashboard.advance(45_000);
        await expect(page.locator('.rail-item.is-active')).toHaveText('Shopping');
        await dashboard.advance(10_000);
        await expect(page.locator('.rail-item.is-active')).toHaveText('Today');
    });

    test('a touch restarts the countdown', async ({ dashboard, page }) => {
        await dashboard.open('shopping');

        await dashboard.advance(50_000);
        await page.locator('.shop').dispatchEvent('pointerdown');
        await dashboard.advance(50_000);
        await expect(page.locator('.rail-item.is-active')).toHaveText('Shopping');
    });

    test('fades to the photo frame after two minutes, and a tap wakes it', async ({ dashboard, page }) => {
        await dashboard.open();

        await dashboard.advance(121_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
        await expect(page.locator('.amb-now')).toHaveText('Now');
        await expect(page.locator('.amb-time')).toHaveText('3:20');
        await dashboard.advance(2_600);
        const caption = page.locator('.ambient .slide.is-in .cap--corner');
        await expect(caption.locator('.cap-kicker')).toContainText(/ago|Today|Yesterday/);
        await expect(caption.locator('.cap-date')).toHaveText(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/);

        await page.locator('.ambient').click();
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'day');
    });

    test('swiping the photo frame steps through photos without waking it', async ({ dashboard, page }) => {
        await dashboard.open();
        await dashboard.advance(121_000);
        await dashboard.advance(2_600);
        const photo = page.locator('.ambient .slide.is-in img:not(.blurfill)').first();
        const first = await photo.getAttribute('src');

        await swipe(page, 900, 300);
        await dashboard.advance(2_600);
        await expect(photo).not.toHaveAttribute('src', first!);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');

        await swipe(page, 300, 900);
        await dashboard.advance(2_600);
        await expect(photo).toHaveAttribute('src', first!);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
    });

    test('the photo frame shows portraits as polaroids, dated on the polaroid', async ({ dashboard, page }) => {
        await dashboard.open();
        await dashboard.advance(121_000);
        await dashboard.advance(2_600);

        const slide = page.locator('.ambient .slide.is-in');
        await expect(slide).toHaveClass(/slide--cover/);
        await expect(slide.locator('.cap--corner')).toHaveCount(1);

        for (let slides = 0; slides < 25 && !(await slide.locator('.polaroid').count()); slides++) {
            await dashboard.advance(14_000);
            await dashboard.advance(2_600);
        }
        await expect(slide.locator('.polaroid figcaption i')).toHaveText(/ago/);
        await expect(slide.locator('.polaroid figcaption span')).toHaveText(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
        await expect(slide.locator('.cap--corner')).toHaveCount(0);
    });

    test('shows the night clock late at night, and a tap shows the dashboard briefly', async ({ dashboard, page }) => {
        await dashboard.open();
        const controls = await dashboard.openDemoControls();
        await controls.getByRole('button', { name: '11:40 PM' }).click();
        await controls.locator('.demo-x').click();

        await dashboard.advance(121_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'night');
        await expect(page.locator('.nt-time')).toHaveText('11:42');

        await page.locator('.night').click();
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'nightdash');
        await dashboard.advance(21_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'night');
    });
});

test.describe('just before night ends', () => {
    test.use({ pinnedTime: '2026-06-11T09:25:00Z' });

    test('the night clock gives way to the photo frame at 5:30 AM', async ({ dashboard, page }) => {
        await dashboard.open();

        await dashboard.advance(121_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'night');

        await dashboard.advance(180_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
    });
});

test.describe('just before night starts', () => {
    test.use({ pinnedTime: '2026-06-11T01:55:00Z' });

    test('the photo frame gives way to the night clock at 10 PM', async ({ dashboard, page }) => {
        await dashboard.open();

        await dashboard.advance(121_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');

        await dashboard.advance(180_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'night');
    });
});

test.describe('in busy hours', () => {
    // 5 PM, between 4 and 6.
    test.use({ pinnedTime: '2026-06-10T21:00:00Z' });

    test('goes back to Today but keeps it up instead of fading to the photo frame', async ({ dashboard, page }) => {
        await dashboard.open('shopping');

        await dashboard.advance(55_000);
        await expect(page.locator('.rail-item.is-active')).toHaveText('Today');
        await dashboard.advance(300_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'day');
        await expect(page.locator('.rail-item.is-active')).toHaveText('Today');
    });

    test('the Play button still starts the photo frame', async ({ dashboard, page }) => {
        await dashboard.open('photos');

        await page.locator('.ph-bottom').getByRole('button', { name: 'Play' }).tap();
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
        await dashboard.advance(300_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
    });
});

test.describe('just before busy hours start', () => {
    test.use({ pinnedTime: '2026-06-10T19:55:00Z' });

    test('the photo frame gives way to Today at 4 PM', async ({ dashboard, page }) => {
        await dashboard.open('shopping');

        await dashboard.advance(121_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');

        await dashboard.advance(180_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'day');
        await expect(page.locator('.rail-item.is-active')).toHaveText('Today');
    });
});

test.describe('just before busy hours end', () => {
    test.use({ pinnedTime: '2026-06-10T21:55:00Z' });

    test('Today fades to the photo frame at 6 PM', async ({ dashboard, page }) => {
        await dashboard.open();

        await dashboard.advance(121_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'day');

        await dashboard.advance(180_000);
        await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
    });
});

test('demo controls change the time of day', async ({ dashboard, page }) => {
    await dashboard.open();
    const controls = await dashboard.openDemoControls();

    await controls.getByRole('button', { name: '7:10 AM' }).click();
    await expect(page.locator('.h-time')).toHaveText('7:10AM');
    await controls.getByRole('button', { name: 'Real time' }).click();
    await expect(page.locator('.h-time')).toHaveText('3:18PM');
});

test('picks up changes made elsewhere within 90 seconds', async ({ dashboard, page, context }) => {
    await dashboard.open('shopping');
    await expect(page.locator('.s-count')).toHaveText('21 to get');

    const phone = await context.newPage();
    await phone.clock.install({ time: new Date() });
    await phone.goto('/#shopping');
    await phone.getByPlaceholder('Add an item…').fill('blueberries');
    await phone.getByPlaceholder('Add an item…').press('Enter');
    await expect(phone.locator('.s-count')).toHaveText('22 to get');

    await dashboard.advance(91_000);
    await expect(page.locator('.s-count')).toHaveText('22 to get');
});

test('reloads itself when a poll finds a new deploy', async ({ dashboard, page }) => {
    await dashboard.open();
    await page.evaluate(() => ((window as { beforeDeploy?: boolean }).beforeDeploy = true));
    await page.route('/', (route) =>
        route.request().headers()['x-inertia']
            ? route.fulfill({
                  status: 409,
                  headers: { 'x-inertia-location': page.url(), 'x-inertia-version': 'a-new-deploy' },
              })
            : route.fallback(),
    );

    const reloaded = page.waitForEvent('load', { timeout: 5_000 });
    await dashboard.advance(91_000);
    await reloaded;
    expect(await page.evaluate(() => (window as { beforeDeploy?: boolean }).beforeDeploy)).toBeUndefined();
});

test('sets the time zone cookie from the browser on a first visit', async ({ dashboard, page, context }) => {
    await context.clearCookies();
    await dashboard.open();

    const cookies = await context.cookies();
    expect(cookies.find((cookie) => cookie.name === 'tz')?.value).toBe('America/New_York');
    await expect(page.locator('.h-date')).toHaveText('Wednesday June 10');
});

test.describe('in another time zone', () => {
    // 1 AM Thursday in New York is still 10 PM Wednesday in Los Angeles.
    test.use({ timezoneId: 'America/Los_Angeles', pinnedTime: '2026-06-11T05:00:00Z' });

    test("lays out the browser's day, not the server's", async ({ dashboard, page, context }) => {
        await context.clearCookies();
        await dashboard.open();

        await expect(page.locator('.h-date')).toHaveText('Wednesday June 10');
        // An all-day event covers the browser's day.
        const pajamas = await page.evaluate(() => {
            const data = document.querySelector('script[data-page]')?.textContent ?? '{}';
            const page = JSON.parse(data) as { props: { calendar: { events: { title: string; start: string }[] } } };
            return page.props.calendar.events.find((event) => event.title === 'Pajama Day at school')?.start;
        });
        expect(pajamas).toBe('2026-06-10T07:00:00Z');
    });
});
