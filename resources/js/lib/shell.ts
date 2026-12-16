import type { ReactNode } from 'react';

import type { IconName } from '@/components/Icon';

import type { CalendarMode } from './schedule';
import { createStore } from './store';

// The page-wide UI state: which view is showing, the display mode, and the transient layers (toast,
// sheet, banners, takeover) that any view may open.

export const VIEWS = ['home', 'calendar', 'tasks', 'shopping', 'photos', 'control', 'agents'] as const;
export type ViewName = (typeof VIEWS)[number];

export type Mode = 'day' | 'ambient' | 'night' | 'nightdash';

export type ToastOptions = { icon?: IconName; ms?: number; tone?: 'error'; undo?: () => void };
export type Toast = ToastOptions & { id: number; message: ReactNode };

export type Sheet = { content: ReactNode; className?: string; onClose?: () => void };

export type Banner = {
    id: number;
    title: ReactNode;
    subtitle?: ReactNode;
    icon?: IconName;
    tone?: 'amber' | 'ink';
    action?: string;
    dismiss?: string;
    ms?: number;
    onAction?: () => void;
};

export type Demo = { calendar: CalendarMode; fastIdle: boolean; drawerOpen: boolean };

export const view = createStore<ViewName>(initialView());
export const mode = createStore<Mode>('day');
export const toastStore = createStore<Toast | null>(null);
export const sheetStore = createStore<Sheet | null>(null);
export const bannerStore = createStore<Banner[]>([]);
export const takeoverStore = createStore<ReactNode>(null);
export const demo = createStore<Demo>({ calendar: 'normal', fastIdle: false, drawerOpen: false });

let nextId = 1;
let idleSeconds = 0;

export function go(name: string): void {
    const next = (VIEWS as readonly string[]).includes(name) ? (name as ViewName) : 'home';
    view.set(next);
    if (location.hash !== `#${next}`) history.replaceState(null, '', `#${next}`);
}

export function setMode(next: Mode): void {
    mode.set(next);
    resetIdle();
}

export function toast(message: ReactNode, options: ToastOptions = {}): void {
    toastStore.set({ ...options, id: nextId++, message });
}

export function openSheet(content: ReactNode, options: Omit<Sheet, 'content'> = {}): void {
    sheetStore.set({ ...options, content });
}

export function closeSheet(): void {
    const sheet = sheetStore.get();
    if (!sheet) return;
    sheetStore.set(null);
    sheet.onClose?.();
}

export function showBanner(banner: Omit<Banner, 'id'>): () => void {
    const id = nextId++;
    bannerStore.set([...bannerStore.get(), { ...banner, id }]);
    const dismiss = () => bannerStore.set(bannerStore.get().filter((shown) => shown.id !== id));
    if (banner.ms) setTimeout(dismiss, banner.ms);
    return dismiss;
}

export function openTakeover(content: ReactNode): void {
    closeSheet();
    if (mode.get() !== 'day') setMode('day');
    takeoverStore.set(content);
}

export function closeTakeover(): void {
    takeoverStore.set(null);
}

export function resetIdle(): void {
    idleSeconds = 0;
}

/** Counts idle seconds and returns the total; called once a second by the page. */
export function tickIdle(): number {
    return ++idleSeconds;
}

function initialView(): ViewName {
    const hash = typeof location === 'undefined' ? '' : location.hash.slice(1);
    return (VIEWS as readonly string[]).includes(hash) ? (hash as ViewName) : 'home';
}
