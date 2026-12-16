import '../css/app.css';
import { createInertiaApp, router } from '@inertiajs/react';

import { startClock } from './lib/clock';

void createInertiaApp({
    serverHead: true,
    progress: false,
});

startClock();

// A wall display has nobody to dismiss Inertia's error modal, so failures stay quiet: the next poll
// retries, and changes report their own failures. An expired CSRF token needs a fresh page...
router.on('httpException', (event) => {
    if (event.detail.response.headers['x-csrf-error'] === 'token-mismatch') location.reload();
    return false;
});
router.on('networkError', () => false);

if (import.meta.env.DEV && typeof document !== 'undefined') {
    document.addEventListener('laravel:restarted', (event) => {
        event.preventDefault();
        router.reload();
    });
}
