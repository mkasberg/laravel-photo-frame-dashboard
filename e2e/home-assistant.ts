import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const TOKEN = 'e2e-token';

type State = { entity_id: string; state: string; attributes: Record<string, unknown> };
export type ServiceCall = { service: string; data: Record<string, unknown> };

/**
 * A stand-in for Home Assistant's REST API, one per test so changes never leak between tests: the
 * demo house's states from tests/fixtures/home-assistant, and the climate services that change them.
 */
export class FakeHomeAssistant {
    readonly calls: ServiceCall[] = [];
    private readonly states = new Map<string, State>();
    private server?: Server;

    constructor() {
        const states = JSON.parse(readFileSync('tests/fixtures/home-assistant/states.json', 'utf8')) as State[];
        states.forEach((state) => this.states.set(state.entity_id, state));
    }

    async start(): Promise<string> {
        this.server = createServer((request, response) => {
            let body = '';
            request.on('data', (chunk: Buffer) => (body += chunk.toString()));
            request.on('end', () => {
                const reply = this.answer(
                    request.method ?? 'GET',
                    request.url ?? '/',
                    request.headers.authorization,
                    body,
                );
                response
                    .writeHead(reply.status, { 'Content-Type': 'application/json' })
                    .end(JSON.stringify(reply.body));
            });
        });
        await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));

        return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    }

    /** Changes an entity as if it changed in the house. */
    set(id: string, change: { state?: string; attributes?: Record<string, unknown> }): void {
        const state = this.states.get(id)!;
        this.states.set(id, {
            ...state,
            state: change.state ?? state.state,
            attributes: { ...state.attributes, ...change.attributes },
        });
    }

    /** Stops answering, like a Home Assistant that's switched off. */
    stop(): Promise<void> {
        return new Promise((resolve) => {
            if (!this.server?.listening) return resolve();
            this.server.closeAllConnections();
            this.server.close(() => resolve());
        });
    }

    private answer(method: string, url: string, authorization: string | undefined, body: string) {
        if (authorization !== `Bearer ${TOKEN}`) return { status: 401, body: { message: 'Unauthorized' } };

        const path = new URL(url, 'http://ha').pathname;
        const entity = /^\/api\/states\/([\w.]+)$/.exec(path);
        if (method === 'GET' && entity) {
            const state = this.states.get(entity[1]);
            return state ? { status: 200, body: state } : { status: 404, body: { message: 'Entity not found.' } };
        }

        const service = /^\/api\/services\/climate\/(set_temperature|set_hvac_mode)$/.exec(path);
        if (method === 'POST' && service) {
            const data = JSON.parse(body || '{}') as Record<string, unknown>;
            this.calls.push({ service: service[1], data });
            const changed = this.climate(service[1], data);
            return changed ? { status: 200, body: [changed] } : { status: 400, body: { message: 'Bad request' } };
        }

        return { status: 404, body: { message: 'Not found' } };
    }

    /** Roughly what an ecobee does: one setpoint in heat or cool, a range in heat_cool, none when off. */
    private climate(service: string, data: Record<string, unknown>): State | undefined {
        const id = data.entity_id as string;
        const thermostat = this.states.get(id);
        if (!thermostat) return undefined;
        const { temperature, target_temp_low: low, target_temp_high: high } = thermostat.attributes;

        if (service === 'set_temperature') {
            this.set(id, {
                attributes:
                    'temperature' in data
                        ? { temperature: data.temperature }
                        : { target_temp_low: data.target_temp_low, target_temp_high: data.target_temp_high },
            });
        } else {
            const mode = data.hvac_mode as string;
            const setpoint = (temperature ?? low ?? 70) as number;
            const attributes =
                mode === 'heat_cool'
                    ? { temperature: null, target_temp_low: setpoint - 3, target_temp_high: setpoint + 3 }
                    : mode === 'off'
                      ? { temperature: null, target_temp_low: null, target_temp_high: null, hvac_action: 'off' }
                      : {
                            temperature: temperature ?? (mode === 'cool' ? high : low) ?? 70,
                            target_temp_low: null,
                            target_temp_high: null,
                        };
            this.set(id, { state: mode, attributes });
        }

        return this.states.get(id);
    }
}
