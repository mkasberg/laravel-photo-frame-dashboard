import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { test as base, expect, type Locator, type Page } from '@playwright/test';

import { FakeImmich, FakeOpenMeteo, IMMICH_KEY } from './fake-services';
import { FakeHomeAssistant, TOKEN } from './home-assistant';

/** Wednesday, June 10, 2026 at 3:18 PM in New York: the moment the original demo was set at. */
export const NOW = '2026-06-10T19:18:00Z';

const BINARY = join(process.env.CARGO_TARGET_DIR ?? 'target', 'debug', 'home-hq');

// A fixed key: the test servers' sessions and cookies mean nothing outside the test.
const APP_KEY = 'base64:ZTJlLXRlc3RzLW9ubHktbm90LWEtc2VjcmV0LWtleSE=';

export type Server = { url: string; output: () => string };

export class Dashboard {
    readonly errors: string[] = [];
    private opened = 'home';

    constructor(readonly page: Page) {
        page.on('pageerror', (error) => this.errors.push(error.message));
        page.on('console', (message) => {
            // A request a test made fail on purpose logs this too; the test checks what the page did about it.
            if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
                this.errors.push(message.text());
            }
        });
    }

    /** Opens the dashboard on `view`. */
    async open(view = 'home'): Promise<void> {
        this.opened = view;
        await this.page.goto(`/#${view}`);
        await this.page.waitForFunction(() => (window as { __homeHqStarted?: boolean }).__homeHqStarted);
        await this.page.evaluate(() => document.fonts.ready);
    }

    /** Moves the page's clock forward, firing timers on the way. The server's clock stays put. */
    async advance(ms: number): Promise<void> {
        await this.page.clock.runFor(ms);
    }

    /** Taps a sidebar item, as a finger would. */
    async go(label: string): Promise<void> {
        await this.page.locator('.rail-item', { hasText: label }).tap();
    }

    get view(): Locator {
        return this.page.locator('section.view.is-active');
    }

    get toast(): Locator {
        return this.page.locator('.toast');
    }

    get sheet(): Locator {
        return this.page.locator('.sheet');
    }

    /** Loads the page afresh on the view the test opened; whatever the server kept is still there. */
    async reload(): Promise<void> {
        await this.page.goto('about:blank');
        await this.open(this.opened);
    }
}

type Fixtures = {
    server: Server;
    dashboard: Dashboard;
    homeAssistant: FakeHomeAssistant;
    openMeteo: FakeOpenMeteo;
    immich: FakeImmich;
    pinnedTime: string;
    fakeClock: boolean;
    /** Whether the server is told where Home Assistant is. */
    homeAssistantConfigured: boolean;
    /** Whether the server is told where to forecast the weather for. */
    weatherConfigured: boolean;
    /** Whether the server is told where Immich is. */
    immichConfigured: boolean;
    /** The server's `HOME_ASSISTANT_SHOPPING_LISTS`: one list, so no store picker, unless a test asks. */
    shoppingLists: string;
    /** People added to the demo family, as `[[people]]` TOML, for a test that needs a bigger household. */
    morePeople: string;
};

export const test = base.extend<Fixtures>({
    pinnedTime: [NOW, { option: true }],
    // Performance tests turn this off: timing work needs the real clock.
    fakeClock: [true, { option: true }],
    homeAssistantConfigured: [true, { option: true }],
    weatherConfigured: [true, { option: true }],
    immichConfigured: [true, { option: true }],
    shoppingLists: ['todo.shopping_list', { option: true }],
    morePeople: ['', { option: true }],

    // Playwright reads a fixture's dependencies from this pattern, so it must be there even when empty.
    // eslint-disable-next-line no-empty-pattern
    homeAssistant: async ({}, use) => {
        const homeAssistant = new FakeHomeAssistant();
        await use(homeAssistant);
        await homeAssistant.stop();
    },

    // eslint-disable-next-line no-empty-pattern
    openMeteo: async ({}, use) => {
        const openMeteo = new FakeOpenMeteo();
        await use(openMeteo);
        await openMeteo.stop();
    },

    // eslint-disable-next-line no-empty-pattern
    immich: async ({}, use) => {
        const immich = new FakeImmich();
        await use(immich);
        await immich.stop();
    },

    server: async (
        {
            pinnedTime,
            homeAssistant,
            homeAssistantConfigured,
            shoppingLists,
            openMeteo,
            weatherConfigured,
            immich,
            immichConfigured,
            morePeople,
        },
        use,
    ) => {
        const {
            process: child,
            url,
            output,
            basePath,
        } = await startServer(pinnedTime, {
            homeAssistantUrl: homeAssistantConfigured ? await homeAssistant.start() : '',
            shoppingLists,
            openMeteoUrl: weatherConfigured ? await openMeteo.start() : '',
            immichUrl: immichConfigured ? await immich.start() : '',
            morePeople,
        });
        await use({ url, output });
        child.kill('SIGKILL');
        rmSync(basePath, { recursive: true, force: true });
    },

    baseURL: async ({ server }, use) => {
        await use(server.url);
    },

    page: async ({ page, server, pinnedTime, fakeClock }, use) => {
        if (fakeClock) await page.clock.install({ time: new Date(pinnedTime) });
        await page.context().addCookies([{ name: 'tz', value: 'America/New_York', url: server.url }]);
        await page.addInitScript(seedRandom);
        await use(page);
    },

    dashboard: async ({ page }, use, testInfo) => {
        const dashboard = new Dashboard(page);
        await use(dashboard);
        if (testInfo.status === testInfo.expectedStatus) {
            expect(dashboard.errors, 'the page logged errors').toEqual([]);
        }
    },
});

export { expect };

type Services = {
    homeAssistantUrl: string;
    shoppingLists: string;
    openMeteoUrl: string;
    immichUrl: string;
    morePeople: string;
};

async function startServer(
    now: string,
    { homeAssistantUrl, shoppingLists, openMeteoUrl, immichUrl, morePeople }: Services,
): Promise<{ process: ChildProcess; url: string; output: () => string; basePath: string }> {
    // Its own storage, so photos fetched from one test's Immich never turn up in another's; the page
    // and its assets are the tree's.
    const basePath = mkdtempSync(join(tmpdir(), 'home-hq-e2e-server-'));
    symlinkSync(resolve('public'), join(basePath, 'public'));
    symlinkSync(resolve('resources'), join(basePath, 'resources'));

    // global-setup's household, with anyone the test adds.
    let household = process.env.HOUSEHOLD_FILE ?? '';
    if (morePeople) {
        const bigger = join(basePath, 'household.toml');
        writeFileSync(bigger, `${readFileSync(household, 'utf8')}\n${morePeople}`);
        household = bigger;
    }

    const child = spawn(BINARY, ['serve'], {
        env: {
            ...process.env,
            APP_BASE_PATH: basePath,
            APP_ENV: 'local',
            APP_DEBUG: 'true',
            APP_KEY,
            APP_TIMEZONE: 'America/New_York',
            DASHBOARD_NOW: now,
            HOUSEHOLD_FILE: household,
            SERVER_HOST: '127.0.0.1',
            SERVER_PORT: '0',
            SESSION_DRIVER: 'memory',
            CACHE_STORE: 'memory',
            QUEUE_CONNECTION: 'sync',
            BROADCAST_CONNECTION: 'log',
            DB_CONNECTION: 'sqlite',
            DATABASE_URL: 'sqlite::memory:',
            INERTIA_SSR: 'false',
            LOG_CHANNEL: 'stderr',
            LOG_LEVEL: 'error',
            IMMICH_URL: immichUrl,
            IMMICH_API_KEY: immichUrl ? IMMICH_KEY : '',
            OPEN_METEO_URL: openMeteoUrl,
            WEATHER_LATITUDE: openMeteoUrl ? '40.71' : '',
            WEATHER_LONGITUDE: openMeteoUrl ? '-74.01' : '',
            HOME_ASSISTANT_URL: homeAssistantUrl,
            HOME_ASSISTANT_TOKEN: homeAssistantUrl ? TOKEN : '',
            HOME_ASSISTANT_THERMOSTAT: 'climate.main_floor',
            HOME_ASSISTANT_SENSORS: 'binary_sensor.garage_door=Garage,sensor.buzzsaws_room_temperature',
            HOME_ASSISTANT_SHOPPING_LISTS: shoppingLists,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    const collect = (chunk: Buffer) => (output += chunk.toString());
    child.stdout?.on('data', collect);
    child.stderr?.on('data', collect);

    // A server that never got ready must not outlive the test.
    const url = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`The server didn't start:\n${output}`)), 10_000);
        const check = () => {
            const match = /Server running at `(http:\/\/[^`]+)`/.exec(output);
            if (!match) return;
            clearTimeout(timer);
            resolve(match[1]);
        };
        child.stdout?.on('data', check);
        child.stderr?.on('data', check);
        child.once('exit', (code) => reject(new Error(`The server exited (${code}):\n${output}`)));
    }).catch((error: unknown) => {
        child.kill('SIGKILL');
        rmSync(basePath, { recursive: true, force: true });
        throw error;
    });

    return { process: child, url, output: () => output, basePath };
}

/** Replaces Math.random with a seeded generator, so slideshows and layouts repeat run to run. */
function seedRandom() {
    let seed = 0x9e3779b9;
    Math.random = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
