import { defineConfig } from '@playwright/test';

// End-to-end tests drive the real server and the built page in Chromium dressed up as the photo
// frame. Every test gets its own server (see e2e/fixtures.ts), so tests run in parallel and never
// share state. `npm run test:e2e` builds first; see e2e/global-setup.ts.
export default defineConfig({
    testDir: 'e2e',
    globalSetup: './e2e/global-setup.ts',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    timeout: 15_000,
    expect: {
        timeout: 3_000,
        toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' },
    },
    snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
    use: {
        // The frame: a 1280×800 touch screen at 1× in Android System WebView.
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        hasTouch: true,
        isMobile: true,
        userAgent:
            'Mozilla/5.0 (Linux; Android 6.0.1; Classic10 charm Build/MOB31T; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/106.0.5249.126 Safari/537.36',
        timezoneId: 'America/New_York',
        locale: 'en-US',
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    projects: [{ name: 'frame', use: { browserName: 'chromium' } }],
});
