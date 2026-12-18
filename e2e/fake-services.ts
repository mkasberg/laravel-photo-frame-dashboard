import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

export const IMMICH_KEY = 'e2e-immich-key';

const PHOTOS = 'tests/fixtures/photos';

/** A local HTTP server that stops answering on `stop()`, like a service that's switched off. */
abstract class FakeService {
    private server?: Server;

    async start(): Promise<string> {
        this.server = createServer((request, response) => this.answer(request, response));
        await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));

        return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    }

    stop(): Promise<void> {
        return new Promise((resolve) => {
            if (!this.server?.listening) return resolve();
            this.server.closeAllConnections();
            this.server.close(() => resolve());
        });
    }

    protected abstract answer(request: IncomingMessage, response: ServerResponse): void;
}

/** Open-Meteo's forecast API, always answering with New York's forecast for June 10, 2026. */
export class FakeOpenMeteo extends FakeService {
    private readonly forecast = readFileSync('tests/fixtures/open-meteo-new-york.json');

    protected answer(request: IncomingMessage, response: ServerResponse): void {
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(this.forecast);
    }
}

/** Immich's API: the favourites in tests/fixtures/photos, and their preview and thumbnail images. */
export class FakeImmich extends FakeService {
    private readonly favourites = JSON.parse(readFileSync(join(PHOTOS, 'favourites.json'), 'utf8')) as unknown[];

    protected answer(request: IncomingMessage, response: ServerResponse): void {
        if (request.headers['x-api-key'] !== IMMICH_KEY) return void response.writeHead(401).end();

        const url = new URL(request.url ?? '/', 'http://immich');
        if (request.method === 'POST' && url.pathname === '/api/search/metadata') {
            const body = JSON.stringify({ assets: { items: this.favourites, nextPage: null } });
            return void response.writeHead(200, { 'Content-Type': 'application/json' }).end(body);
        }

        const thumbnail = /^\/api\/assets\/([\w-]+)\/thumbnail$/.exec(url.pathname);
        const file =
            thumbnail &&
            join(PHOTOS, `${thumbnail[1]}${url.searchParams.get('size') === 'thumbnail' ? '-sm' : ''}.jpg`);
        if (request.method === 'GET' && file && existsSync(file)) {
            return void response.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(readFileSync(file));
        }

        response.writeHead(404).end();
    }
}
