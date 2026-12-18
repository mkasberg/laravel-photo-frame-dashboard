import { expect, test, type Dashboard } from './fixtures';

const slide = (dashboard: Dashboard) => dashboard.page.locator('.slide.is-in');

/** Taps Next until a slide shows the sample photo named `seed`. */
async function showPhoto(dashboard: Dashboard, seed: string): Promise<void> {
    for (let taps = 0; taps < 25; taps++) {
        if ((await slide(dashboard).locator(`img[src="/images/photos/${seed}.jpg"]`).count()) > 0) return;
        await dashboard.page.locator('.ph-bottom').getByRole('button', { name: 'Next' }).tap();
        await dashboard.advance(2_600);
    }
    throw new Error(`${seed} never came up`);
}

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('photos');
    // Photos fade in once loaded, or after the 2.5 s fallback.
    await dashboard.advance(2_600);
});

test('shows a slide with its caption', async ({ dashboard }) => {
    await expect(slide(dashboard)).toHaveCount(1);
    await expect(slide(dashboard).locator('.cap-kicker')).toContainText(/ago|Today|Yesterday/);
    await expect(slide(dashboard).locator('.cap-date')).not.toBeEmpty();
});

test('photos from this day in past years come first', async ({ dashboard }) => {
    await expect(slide(dashboard).locator('.cap-kicker')).toContainText('On this day');
    await expect(slide(dashboard).locator('.cap-kicker')).toContainText(/years ago today/);
});

test('captions say how long ago a photo was taken, in years or months', async ({ dashboard, page }) => {
    await page.locator('.ph-top .seg').getByRole('button', { name: 'Cover' }).tap();

    await showPhoto(dashboard, 'pancakes');
    await expect(slide(dashboard).locator('.cap-kicker')).toHaveText('2 months ago');
    await expect(slide(dashboard).locator('.cap-date')).toHaveText('March 14, 2026');

    await showPhoto(dashboard, 'garden-bloom');
    await expect(slide(dashboard).locator('.cap-kicker')).toHaveText('1 year ago');
    await expect(slide(dashboard).locator('.cap-date')).toHaveText('June 8, 2025');
});

test('portraits taken the same day are paired', async ({ dashboard, page }) => {
    await page.locator('.ph-top .seg').getByRole('button', { name: 'Pair' }).tap();
    await showPhoto(dashboard, 'pancakes');

    await expect(slide(dashboard).locator('img[src="/images/photos/sugar-shack.jpg"]')).toHaveCount(1);
});

test('there is no favourite button', async ({ page }) => {
    await expect(page.locator('.ph-bottom button')).toHaveText(['Play', '', '']);
});

test('Play starts the photo frame, and a tap wakes it on Today', async ({ dashboard, page }) => {
    await page.locator('.ph-bottom').getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'ambient');
    await dashboard.advance(2_600);
    await expect(page.locator('.ambient .slide.is-in')).toHaveCount(1);

    await page.locator('.ambient').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'day');
    await expect(page.locator('.rail-item.is-active')).toHaveText('Today');
});

test('next moves on and previous comes back to the same photo', async ({ dashboard, page }) => {
    const firstSrc = await slide(dashboard).locator('img').first().getAttribute('src');

    await page.locator('.ph-bottom').getByRole('button', { name: 'Next' }).tap();
    await dashboard.advance(2_600);
    const second = await slide(dashboard).locator('img').first().getAttribute('src');
    expect(second).not.toBe(firstSrc);

    await page.locator('.ph-bottom').getByRole('button', { name: 'Previous' }).tap();
    await dashboard.advance(2_600);
    await expect(slide(dashboard).locator('img').first()).toHaveAttribute('src', firstSrc!);
});

test('moves on by itself after 15 seconds', async ({ dashboard, page }) => {
    // A tap restarts the wait, so the count below starts from a known point.
    await page.locator('.ph-bottom').getByRole('button', { name: 'Next' }).tap();
    await dashboard.advance(2_600);
    const before = await slide(dashboard).locator('img').first().getAttribute('src');

    await dashboard.advance(11_000);
    await expect(slide(dashboard).locator('img').first()).toHaveAttribute('src', before!);

    await dashboard.advance(2_000);
    await dashboard.advance(2_600);
    await expect(slide(dashboard).locator('img').first()).not.toHaveAttribute('src', before!);
});

test('tapping next restarts the 15 second wait', async ({ dashboard, page }) => {
    await dashboard.advance(10_000);
    await page.locator('.ph-bottom').getByRole('button', { name: 'Next' }).tap();
    await dashboard.advance(2_600);
    const shown = await slide(dashboard).locator('img').first().getAttribute('src');

    await dashboard.advance(10_000);
    await expect(slide(dashboard).locator('img').first()).toHaveAttribute('src', shown!);
});

test('layout buttons change how the photos are laid out', async ({ dashboard, page }) => {
    const layout = page.locator('.ph-top .seg');
    await expect(layout.locator('.is-on')).toHaveText('Auto');

    for (const [label, className] of [
        ['Polaroid', 'slide--polaroid'],
        ['Collage', 'slide--collage'],
        ['Pair', 'slide--pair'],
    ] as const) {
        await layout.getByRole('button', { name: label }).tap();
        await dashboard.advance(2_600);
        await expect(layout.locator('.is-on')).toHaveText(label);
        await expect(page.locator(`.slide.is-in.${className}`)).toHaveCount(1);
    }
});

test('the middle of the screen shows and hides the details', async ({ page }) => {
    const photos = page.locator('.photos');
    await expect(photos).not.toHaveClass(/is-loud/);

    await page.getByRole('button', { name: 'Show details' }).tap();
    await expect(photos).toHaveClass(/is-loud/);

    await page.getByRole('button', { name: 'Show details' }).tap();
    await expect(photos).not.toHaveClass(/is-loud/);
});
