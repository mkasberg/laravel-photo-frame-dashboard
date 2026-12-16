import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/** Builds the server and the page once per run, so every test serves exactly what's in the tree. */
export default function globalSetup() {
    if (existsSync('public/hot')) {
        throw new Error('public/hot exists: stop `npm run dev` (Vite) so the tests use built assets.');
    }
    if (process.env.E2E_SKIP_BUILD) return;

    execSync('cargo build --quiet', { stdio: 'inherit' });
    execSync('npx vp build --logLevel error', { stdio: 'inherit' });
}
