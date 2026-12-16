import { useSyncExternalStore } from 'react';

export type Store<T> = {
    get: () => T;
    set: (next: T) => void;
    subscribe: (listener: () => void) => () => void;
};

/** A value shared across the page; components that read it with `useStore` re-render when it changes. */
export function createStore<T>(initial: T): Store<T> {
    let value = initial;
    const listeners = new Set<() => void>();

    return {
        get: () => value,
        set(next) {
            value = next;
            listeners.forEach((listener) => listener());
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

export function useStore<T>(store: Store<T>): T {
    return useSyncExternalStore(store.subscribe, store.get);
}
