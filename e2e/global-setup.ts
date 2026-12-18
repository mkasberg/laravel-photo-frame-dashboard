import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const CALENDARS = 'tests/fixtures/calendars';
const CLAUDE_USAGE = 'tests/fixtures/claude-usage.json';

/**
 * Builds the server and the page once per run, so every test serves exactly what's in the tree, and
 * serves the demo family's calendars and a stand-in for Claude's sign-in and usage endpoints for the
 * test servers to fetch.
 */
export default async function globalSetup() {
    if (existsSync('public/hot')) {
        throw new Error('public/hot exists: stop `npm run dev` (Vite) so the tests use built assets.');
    }
    if (!process.env.E2E_SKIP_BUILD) {
        execSync('cargo build --quiet', { stdio: 'inherit' });
        execSync('npx vp build --logLevel error', { stdio: 'inherit' });
    }

    const calendars = createServer((request, response) => {
        if (request.method === 'POST' && request.url === '/v1/oauth/token') {
            const tokens = { access_token: 'e2e-access', refresh_token: 'e2e-refresh', expires_in: 28800 };
            return void response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(tokens));
        }
        if (request.url === '/api/oauth/usage') {
            if (request.headers.authorization !== 'Bearer e2e-access') return void response.writeHead(401).end();
            return void response.writeHead(200, { 'Content-Type': 'application/json' }).end(readFileSync(CLAUDE_USAGE));
        }
        const file = join(CALENDARS, basename(request.url ?? ''));
        if (!file.endsWith('.ics') || !existsSync(file)) return void response.writeHead(404).end();
        response.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8' }).end(readFileSync(file));
    });
    await new Promise<void>((resolve) => calendars.listen(0, '127.0.0.1', resolve));
    const { port } = calendars.address() as AddressInfo;

    // The test servers inherit this through process.env.
    const household = join(mkdtempSync(join(tmpdir(), 'home-hq-e2e-')), 'household.toml');
    writeFileSync(
        household,
        readFileSync(join(CALENDARS, 'household.toml'), 'utf8').replaceAll(
            'https://calendars.test',
            `http://127.0.0.1:${port}`,
        ),
    );
    process.env.HOUSEHOLD_FILE = household;
    process.env.CLAUDE_OAUTH_REFRESH_TOKEN = 'e2e-seed';
    process.env.CLAUDE_API_URL = `http://127.0.0.1:${port}`;
    process.env.CLAUDE_OAUTH_TOKEN_URL = `http://127.0.0.1:${port}/v1/oauth/token`;

    return () => new Promise<void>((resolve) => calendars.close(() => resolve()));
}
