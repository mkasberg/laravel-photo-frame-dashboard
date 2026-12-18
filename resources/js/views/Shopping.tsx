import { memo, useEffect, useRef, useState } from 'react';

import Icon from '@/components/Icon';
import Note from '@/components/Note';
import { toast } from '@/lib/shell';
import { save } from '@/lib/visit';
import type { DashboardProps, GroceryItem, GroceryList } from '@/types/dashboard';

/** The list when Home Assistant has answered. */
type Online = Extract<GroceryList, { status: 'online' }>;

const CHECK_DELAY = 1200;
const CLEAR_DELAY = 5000;

/** Shopping: the list from Home Assistant's to-do lists, by aisle (left), and quick-add with usuals (right). */
export default memo(function Shopping({ groceries }: { groceries: GroceryList }) {
    if (groceries.status === 'unconfigured') {
        return (
            <Note icon="cart" title="Home Assistant isn’t connected">
                Set <b>HOME_ASSISTANT_URL</b> and <b>HOME_ASSISTANT_TOKEN</b> on the server to keep the shopping list in
                its to-do lists.
            </Note>
        );
    }
    if (groceries.status === 'unreachable') {
        return (
            <Note icon="cart" title="Can’t reach the shopping list">
                It will be back as soon as Home Assistant answers. Checking again every minute and a half.
            </Note>
        );
    }

    return <List groceries={groceries} />;
});

function List({ groceries }: { groceries: Online }) {
    const [store, setStore] = useState('all');
    const [query, setQuery] = useState('');
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [checking, setChecking] = useState<Set<string>>(new Set());
    const [clearing, setClearing] = useState(false);
    const [flash, setFlash] = useState<string | null>(null);
    const timers = useRef(new Map<string, number>());
    const clearTimer = useRef<number | null>(null);

    const inStore = (item: GroceryItem) => store === 'all' || item.store === store;
    const open = groceries.items.filter((item) => !item.done && inStore(item));
    const done = clearing ? [] : groceries.items.filter((item) => item.done && inStore(item));
    const order = groceries.aisles.concat('Other');
    const manyStores = groceries.stores.length > 1;
    const aisles = order
        .map((category) => ({ category, items: open.filter((item) => item.category === category) }))
        .filter((aisle) => aisle.items.length);

    useEffect(() => {
        if (!flash) return;
        const timer = setTimeout(() => setFlash(null), 1200);
        return () => clearTimeout(timer);
    }, [flash]);

    function setPending(id: string, pending: boolean) {
        setChecking((previous) => {
            const next = new Set(previous);
            if (pending) next.add(id);
            else next.delete(id);
            return next;
        });
    }

    function check(item: GroceryItem) {
        if (timers.current.has(item.id)) {
            clearTimeout(timers.current.get(item.id));
            timers.current.delete(item.id);
            return setPending(item.id, false);
        }

        setPending(item.id, true);
        timers.current.set(
            item.id,
            window.setTimeout(() => {
                timers.current.delete(item.id);
                setPending(item.id, false);
                update(item.id, { done: true });
            }, CHECK_DELAY),
        );

        toast(
            <>
                <b>{item.name}</b> checked off
            </>,
            {
                icon: 'check',
                undo: () => {
                    if (timers.current.has(item.id)) {
                        clearTimeout(timers.current.get(item.id));
                        timers.current.delete(item.id);
                        setPending(item.id, false);
                    } else {
                        update(item.id, { done: false });
                    }
                },
            },
        );
    }

    function add(rawName: string) {
        const name = rawName.trim();
        if (!name) return;
        const target = store === 'all' ? groceries.stores[0].id : store;
        const existing = findItem(groceries, name, false, target);
        const checkedOff = findItem(groceries, name, true, target);

        save('post', '/groceries', 'groceries', {
            data: { name, store: target },
            optimistic: changeList((list) => withAdded(list, name, target)),
        });

        setQuery('');
        setFlash(existing?.name ?? checkedOff?.name ?? displayName(groceries, name));
        if (existing) {
            toast(
                <>
                    Already on the list · now <b>×{existing.quantity + 1}</b> {existing.name}
                </>,
                { icon: 'cart', ms: 3000 },
            );
        } else if (checkedOff) {
            toast(
                <>
                    Added back <b>{checkedOff.name}</b>
                </>,
                { icon: 'cart', ms: 3000 },
            );
        } else {
            toast(
                <>
                    Added <b>{displayName(groceries, name)}</b> to {categorize(groceries, name)}
                </>,
                { icon: 'cart', ms: 3000 },
            );
        }
    }

    function revive(item: GroceryItem) {
        update(item.id, { done: false });
        toast(
            <>
                Added back <b>{item.name}</b>
            </>,
            { icon: 'cart', ms: 2500 },
        );
    }

    function clearChecked() {
        const count = done.length;
        setClearing(true);
        setDrawerOpen(false);
        clearTimer.current = window.setTimeout(() => {
            clearTimer.current = null;
            save('delete', '/checked-groceries', 'groceries', {
                optimistic: changeList((list) => ({ ...list, items: list.items.filter((item) => !item.done) })),
                onFinish: () => setClearing(false),
            });
        }, CLEAR_DELAY);

        toast(`Cleared ${count} items`, {
            icon: 'check',
            ms: CLEAR_DELAY,
            undo: () => {
                if (clearTimer.current !== null) clearTimeout(clearTimer.current);
                clearTimer.current = null;
                setClearing(false);
            },
        });
    }

    const openCount = (storeId: string) =>
        groceries.items.filter((item) => !item.done && (storeId === 'all' || item.store === storeId)).length;

    return (
        <div className="shop">
            <header className="s-head">
                <div>
                    <div className="label">Shared list</div>
                    <h1 className="serif">Groceries</h1>
                </div>
                <div className="s-count">
                    <span className="num">{open.length}</span> to get
                </div>
                {manyStores && (
                    <div className="seg s-stores">
                        {[{ id: 'all', name: 'All' }, ...groceries.stores].map((entry) => (
                            <button
                                key={entry.id}
                                className={store === entry.id ? 'is-on' : ''}
                                onClick={() => setStore(entry.id)}
                            >
                                {entry.name} <span className="num">{openCount(entry.id)}</span>
                            </button>
                        ))}
                    </div>
                )}
            </header>

            <div className="s-list">
                {open.length ? (
                    aisles.map((aisle) => (
                        <div key={aisle.category} className="s-cat">
                            <div className="s-cat-h">
                                <span className="label">{aisle.category}</span>
                                <span className="label">{aisle.items.length}</span>
                            </div>
                            {aisle.items.map((item) => (
                                <Row
                                    key={item.id}
                                    item={item}
                                    storeName={
                                        store === 'all' && item.store !== groceries.stores[0].id
                                            ? groceries.stores.find((entry) => entry.id === item.store)?.name
                                            : undefined
                                    }
                                    checking={checking.has(item.id)}
                                    flash={flash === item.name}
                                    onCheck={check}
                                    onQuantity={(quantity) => update(item.id, { quantity })}
                                />
                            ))}
                        </div>
                    ))
                ) : (
                    <div className="s-empty serif">
                        All stocked up.
                        <br />
                        <i>Nothing left to buy.</i>
                    </div>
                )}
                {done.length > 0 && (
                    <div className={`s-drawer${drawerOpen ? ' is-open' : ''}`}>
                        <button className="s-drawer-h" onClick={() => setDrawerOpen(!drawerOpen)}>
                            <span>
                                <Icon name="check" size={22} /> Got it <b className="num">({done.length})</b>
                            </span>
                            <span className="label">{drawerOpen ? 'Hide' : 'Show'}</span>
                        </button>
                        {drawerOpen && (
                            <div className="s-drawer-list">
                                {done.map((item) => (
                                    <button key={item.id} className="s-got" onClick={() => revive(item)}>
                                        {item.name}
                                        <span className="label">Add back</span>
                                    </button>
                                ))}
                                <button className="btn btn--ghost s-clear" onClick={clearChecked}>
                                    Clear {done.length} checked items
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <aside className="s-side">
                <div className="s-add">
                    <label className="s-input-wrap">
                        <Icon name="plus" size={30} />
                        <input
                            className="s-input"
                            placeholder="Add an item…"
                            autoComplete="off"
                            enterKeyHint="done"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={(event) => event.key === 'Enter' && add(query)}
                        />
                    </label>
                </div>
                <div className="s-suggest">
                    {query.trim() ? (
                        <Suggestions groceries={groceries} query={query} onAdd={add} />
                    ) : (
                        <Usuals groceries={groceries} onAdd={add} />
                    )}
                </div>
            </aside>
        </div>
    );
}

function update(id: string, changes: { done?: boolean; quantity?: number }) {
    save('patch', `/groceries/${encodeURIComponent(id)}`, 'groceries', {
        data: changes,
        optimistic: changeList((list) => ({
            ...list,
            items: list.items.map((item) => (item.id === id ? { ...item, ...changes } : item)),
        })),
    });
}

/** An optimistic change to the list, when there's a list to change. */
function changeList(change: (list: Online) => Online) {
    return (props: DashboardProps) =>
        props.groceries.status === 'online' ? { groceries: change(props.groceries) } : undefined;
}

const Row = memo(function Row({
    item,
    storeName,
    checking,
    flash,
    onCheck,
    onQuantity,
}: {
    item: GroceryItem;
    /** The store to point out, when the list shows more than one. */
    storeName?: string;
    checking: boolean;
    flash: boolean;
    onCheck: (item: GroceryItem) => void;
    onQuantity: (quantity: number) => void;
}) {
    const row = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (flash) row.current?.scrollIntoView({ block: 'nearest' });
    }, [flash]);

    return (
        <div ref={row} className={`s-row${checking ? ' is-checking' : ''}${flash ? ' is-flash' : ''}`}>
            <button className="s-hit" onClick={() => onCheck(item)}>
                <span className="s-box">
                    <Icon name="check" size={22} />
                </span>
                <span className="s-name">
                    <b>{item.name}</b>
                </span>
                {storeName && <span className="s-store">{storeName}</span>}
            </button>
            <div className="s-qty">
                <button aria-label="Less" onClick={() => onQuantity(Math.max(1, item.quantity - 1))}>
                    <Icon name="minus" size={22} />
                </button>
                <span className="num">{item.quantity}</span>
                <button aria-label="More" onClick={() => onQuantity(item.quantity + 1)}>
                    <Icon name="plus" size={22} />
                </button>
            </div>
        </div>
    );
});

function Suggestions({ groceries, query, onAdd }: { groceries: Online; query: string; onAdd: (name: string) => void }) {
    const typed = query.trim();
    const needle = typed.toLowerCase();
    const starts = groceries.catalog.filter((entry) => entry.name.toLowerCase().startsWith(needle));
    const contains = groceries.catalog.filter((entry) => entry.name.toLowerCase().indexOf(needle) > 0);
    const matches = starts.concat(contains).slice(0, 5);
    const exact = matches.some((entry) => entry.name.toLowerCase() === needle);

    return (
        <>
            <div className="label">Suggestions</div>
            <div className="s-ac">
                {matches.map((entry) => {
                    const onList = findItem(groceries, entry.name, false);
                    return (
                        <button key={entry.name} className="s-ac-row" onClick={() => onAdd(entry.name)}>
                            <b>{entry.name}</b>
                            <span className="label">{onList ? `On list · ×${onList.quantity}` : entry.category}</span>
                            <Icon name="plus" size={26} />
                        </button>
                    );
                })}
                {!exact && (
                    <button className="s-ac-row s-ac-row--new" onClick={() => onAdd(typed)}>
                        <b>Add “{typed}”</b>
                        <span className="label">{categorize(groceries, typed)}</span>
                        <Icon name="plus" size={26} />
                    </button>
                )}
            </div>
        </>
    );
}

function Usuals({ groceries, onAdd }: { groceries: Online; onAdd: (name: string) => void }) {
    return (
        <>
            <div className="label">Usuals · tap to add</div>
            <div className="s-usuals">
                {groceries.usuals.map((name) => {
                    const onList = findItem(groceries, name, false);
                    return (
                        <button key={name} className={`s-tile${onList ? ' is-on' : ''}`} onClick={() => onAdd(name)}>
                            <b>{name}</b>
                            <span>
                                {onList ? (
                                    <>
                                        <Icon name="check" size={16} />
                                        On list{onList.quantity > 1 && ` ×${onList.quantity}`}
                                    </>
                                ) : (
                                    categorize(groceries, name)
                                )}
                            </span>
                        </button>
                    );
                })}
            </div>
        </>
    );
}

/** The item called `name`, on the `store` list or any. */
function findItem(groceries: Online, name: string, done: boolean, store?: string): GroceryItem | undefined {
    return groceries.items.find(
        (item) =>
            item.done === done && (!store || item.store === store) && item.name.toLowerCase() === name.toLowerCase(),
    );
}

/** What the server will file a new item under; mirrors `categorize` in src/dashboard/groceries.rs. */
function categorize(groceries: Online, name: string): string {
    const needle = name.trim().toLowerCase();
    const words = needle.split(/\s+/).filter((word) => word.length > 3);
    const entries = groceries.catalog.map((entry) => ({ name: entry.name.toLowerCase(), category: entry.category }));
    const hit =
        entries.find((entry) => entry.name === needle) ??
        entries.find((entry) => entry.name.includes(needle) || needle.includes(entry.name)) ??
        entries.find((entry) => words.some((word) => entry.name.includes(word)));

    return hit?.category ?? 'Other';
}

function displayName(groceries: Online, name: string): string {
    const entry = groceries.catalog.find((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
    return entry?.name ?? name.charAt(0).toUpperCase() + name.slice(1);
}

/** The list as it will be once the server adds `name`, for showing the change before it confirms. */
function withAdded(groceries: Online, name: string, store: string): Online {
    const existing = findItem(groceries, name, false, store);
    const checkedOff = findItem(groceries, name, true, store);
    let items: GroceryItem[];

    if (existing) {
        items = groceries.items.map((item) => (item === existing ? { ...item, quantity: item.quantity + 1 } : item));
    } else if (checkedOff) {
        items = groceries.items.map((item) => (item === checkedOff ? { ...item, done: false, quantity: 1 } : item));
    } else {
        const added: GroceryItem = {
            id: `pending-${Date.now()}`,
            name: displayName(groceries, name),
            category: categorize(groceries, name),
            quantity: 1,
            store,
            done: false,
        };
        items = groceries.items.concat(added);
    }

    return { ...groceries, items };
}
