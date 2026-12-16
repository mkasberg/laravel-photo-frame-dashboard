import { createContext, useContext, useSyncExternalStore } from 'react';

// One ticker for the whole app. Components subscribe to the minute (or second) they need, so a clock
// tick repaints only what shows the time, and views that are hidden don't subscribe at all.

let offset = 0;
let lastMinute = minuteKey();
let lastSecond = secondKey();
const minuteListeners = new Set<() => void>();
const secondListeners = new Set<() => void>();

export function now(): Date {
    return new Date(Date.now() + offset);
}

/** Moves the demo clock to `hour:minute` today, or back to real time with `null`. */
export function setDemoTime(time: { hour: number; minute: number } | null): void {
    if (time === null) {
        offset = 0;
    } else {
        const target = new Date();
        target.setHours(time.hour, time.minute, 0, 0);
        offset = target.getTime() - Date.now();
    }
    tick(true);
}

export function isDemoTime(): boolean {
    return offset !== 0;
}

export function startClock(): void {
    setInterval(() => tick(false), 1000);
}

export function onSecond(listener: () => void): () => void {
    secondListeners.add(listener);
    return () => secondListeners.delete(listener);
}

export function onMinute(listener: () => void): () => void {
    minuteListeners.add(listener);
    return () => minuteListeners.delete(listener);
}

/** Whether the view a component sits in is on screen; hidden views skip clock updates until shown. */
export const ViewActive = createContext(true);

/** Re-renders once a minute while the view is active. Returns the minute, for use as a dependency. */
export function useMinute(): number {
    const active = useContext(ViewActive);

    return useSyncExternalStore(active ? onMinute : noSubscription, () => lastMinute);
}

/** Re-renders when the local hour changes while the view is active. Returns the hour (0–23). */
export function useHour(): number {
    const active = useContext(ViewActive);

    return useSyncExternalStore(active ? onMinute : noSubscription, () => new Date(lastMinute * 60000).getHours());
}

/** Re-renders every second while the view is active. */
export function useSecond(): number {
    const active = useContext(ViewActive);

    return useSyncExternalStore(active ? onSecond : noSubscription, () => lastSecond);
}

function tick(force: boolean): void {
    lastSecond = secondKey();
    secondListeners.forEach((listener) => listener());

    const minute = minuteKey();
    if (force || minute !== lastMinute) {
        lastMinute = minute;
        minuteListeners.forEach((listener) => listener());
    }
}

function minuteKey(): number {
    return Math.floor((Date.now() + offset) / 60000);
}

function secondKey(): number {
    return Math.floor((Date.now() + offset) / 1000);
}

function noSubscription(): () => void {
    return () => {};
}
