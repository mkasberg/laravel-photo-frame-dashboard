import { expect, test, type Dashboard } from './fixtures';

const slide = (dashboard: Dashboard) => dashboard.page.locator('.slide.is-in');

test.beforeEach(async ({ dashboard }) => {
    await dashboard.open('photos');
    // Photos fade in once loaded, or after the 2.5 s fallback.
    await dashboard.advance(2_600);
});

test('shows a slide with its caption', async ({ dashboard }) => {
    await expect(slide(dashboard)).toHaveCount(1);
    await expect(slide(dashboard).locator('.cap-kicker')).toContainText(/ago|This year/);
    await expect(slide(dashboard).locator('.cap-date')).not.toBeEmpty();
});

test('photos from this day in past years come first', async ({ dashboard }) => {
    await expect(slide(dashboard).locator('.cap-kicker')).toContainText('On this day');
    await expect(slide(dashboard).locator('.cap-kicker')).toContainText(/years ago today/);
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

test('the favourite button toasts and toggles', async ({ dashboard, page }) => {
    const favourite = page.locator('.ph-btn--fav');

    await favourite.tap();
    await expect(dashboard.toast).toContainText('Added to favourites');
    await expect(favourite).toHaveClass(/is-on/);

    await favourite.tap();
    await expect(dashboard.toast).toContainText('Removed from favourites');
    await expect(favourite).not.toHaveClass(/is-on/);
});

test('the middle of the screen shows and hides the details', async ({ page }) => {
    const photos = page.locator('.photos');
    await expect(photos).not.toHaveClass(/is-loud/);

    await page.getByRole('button', { name: 'Show details' }).tap();
    await expect(photos).toHaveClass(/is-loud/);

    await page.getByRole('button', { name: 'Show details' }).tap();
    await expect(photos).not.toHaveClass(/is-loud/);
});
