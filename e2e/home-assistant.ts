import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const TOKEN = 'e2e-token';

type State = { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed?: string };
export type ServiceCall = { service: string; data: Record<string, unknown> };
export type TodoItem = { uid: string; summary: string; status: 'needs_action' | 'completed' };

/**
 * A stand-in for Home Assistant's REST API, one per test so changes never leak between tests: the
 * demo house's states and to-do lists from tests/fixtures/home-assistant, and the climate and to-do
 * services that change them. `calls` records every change, but not reads like `todo.get_items`.
 */
export class FakeHomeAssistant {
    readonly calls: ServiceCall[] = [];
    private readonly states = new Map<string, State>();
    private readonly todos = new Map<string, TodoItem[]>();
    private nextUid = 1;
    private server?: Server;

    constructor() {
        const states = JSON.parse(readFileSync('tests/fixtures/home-assistant/states.json', 'utf8')) as State[];
        states.forEach((state) => this.states.set(state.entity_id, state));
        const todos = JSON.parse(readFileSync('tests/fixtures/home-assistant/todo.json', 'utf8')) as Record<
            string,
            TodoItem[]
        >;
        Object.entries(todos).forEach(([list, items]) => this.todos.set(list, items));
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

    /** Changes an entity as if it changed in the house, `lastChanged` (RFC 3339) being when. */
    set(id: string, change: { state?: string; attributes?: Record<string, unknown>; lastChanged?: string }): void {
        const state = this.states.get(id)!;
        this.states.set(id, {
            ...state,
            state: change.state ?? state.state,
            attributes: { ...state.attributes, ...change.attributes },
            last_changed: change.lastChanged ?? state.last_changed,
        });
    }

    /** A to-do list's items, as they are now. */
    todo(list: string): TodoItem[] {
        return this.todos.get(list) ?? [];
    }

    /** Adds an item to a to-do list as if someone added it in Home Assistant's app. */
    addTodo(list: string, summary: string): void {
        this.todos.set(list, [...this.todo(list), { uid: `added-${this.nextUid++}`, summary, status: 'needs_action' }]);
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

        const todo = /^\/api\/services\/todo\/(\w+)$/.exec(path);
        if (method === 'POST' && todo) {
            const data = JSON.parse(body || '{}') as Record<string, unknown>;
            if (todo[1] === 'get_items') {
                if (!new URL(url, 'http://ha').searchParams.has('return_response')) {
                    return {
                        status: 400,
                        body: { message: 'Service call requires responses but caller did not ask for responses' },
                    };
                }
                return { status: 200, body: { changed_states: [], service_response: this.items(data) } };
            }
            this.calls.push({ service: todo[1], data });
            return this.changeTodo(todo[1], data)
                ? { status: 200, body: [] }
                : { status: 400, body: { message: 'Bad request' } };
        }

        return { status: 404, body: { message: 'Not found' } };
    }

    /** What `todo.get_items` answers: each list's items with one of the statuses asked for (by default, not done). */
    private items(data: Record<string, unknown>) {
        const lists = ([] as string[]).concat(data.entity_id as string);
        const statuses = ([] as string[]).concat((data.status as string | string[] | undefined) ?? 'needs_action');

        return Object.fromEntries(
            lists.map((list) => [list, { items: this.todo(list).filter((item) => statuses.includes(item.status)) }]),
        );
    }

    /** Roughly what HA's Shopping List integration does with each to-do service. */
    private changeTodo(service: string, data: Record<string, unknown>): boolean {
        const lists = ([] as string[]).concat(data.entity_id as string);
        if (!lists.every((list) => this.todos.has(list))) return false;
        const [list] = lists;
        const matches = (item: TodoItem) => item.uid === data.item || item.summary === data.item;

        switch (service) {
            case 'add_item':
                this.addTodo(list, data.item as string);
                return true;
            case 'update_item': {
                if (!this.todo(list).some(matches)) return false;
                this.todos.set(
                    list,
                    this.todo(list).map((item) =>
                        matches(item)
                            ? {
                                  ...item,
                                  summary: (data.rename as string | undefined) ?? item.summary,
                                  status: (data.status as TodoItem['status'] | undefined) ?? item.status,
                              }
                            : item,
                    ),
                );
                return true;
            }
            case 'remove_item': {
                const items = ([] as unknown[]).concat(data.item);
                this.todos.set(
                    list,
                    this.todo(list).filter((item) => !items.includes(item.uid) && !items.includes(item.summary)),
                );
                return true;
            }
            case 'remove_completed_items':
                lists.forEach((each) =>
                    this.todos.set(
                        each,
                        this.todo(each).filter((item) => item.status !== 'completed'),
                    ),
                );
                return true;
            default:
                return false;
        }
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
