import { router, usePoll } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import Ambient from '@/components/Ambient';
import Banners from '@/components/Banners';
import DemoDrawer from '@/components/DemoDrawer';
import Diag from '@/components/Diag';
import Night from '@/components/Night';
import Rail from '@/components/Rail';
import SheetLayer from '@/components/SheetLayer';
import TakeoverLayer from '@/components/TakeoverLayer';
import Toasts from '@/components/Toasts';
import { onMinute, onSecond, ViewActive } from '@/lib/clock';
import { isBusy, isNight } from '@/lib/format';
import { openings } from '@/lib/home';
import { HouseholdContext } from '@/lib/household';
import { scheduleFor } from '@/lib/schedule';
import {
    closeSheet,
    demo,
    go,
    mode,
    resetIdle,
    setMode,
    takeoverStore,
    tickIdle,
    toast,
    view,
    VIEWS,
    type ViewName,
} from '@/lib/shell';
import { useStore } from '@/lib/store';
import type { DashboardProps } from '@/types/dashboard';
import Calendar from '@/views/Calendar';
import Control from '@/views/Control';
import Home from '@/views/Home';
import Photos from '@/views/Photos';
import Shopping from '@/views/Shopping';

const POLL_INTERVAL = 90_000;

export default function Dashboard(props: DashboardProps) {
    const people = useStable(props.people);
    const calendar = useStable(props.calendar);
    const groceries = useStable(props.groceries);
    const homeControl = useStable(props.homeControl);
    const weather = useStable(props.weather);
    const photos = useStable(props.photos);

    const current = useStore(view);
    const displayMode = useStore(mode);
    const demoState = useStore(demo);
    const events = useMemo(() => scheduleFor(calendar.events, demoState.calendar), [calendar, demoState.calendar]);
    const mounted = usePrebuild(current);
    const stage = useStageFit();

    usePoll(POLL_INTERVAL, { preserveUrl: true });
    useReloadOnDeploy();
    useIdle(demoState.fastIdle);
    useKeyboardShortcuts();
    useDailyReload();
    useEffect(() => {
        (window as { __homeHqStarted?: boolean }).__homeHqStarted = true;
        const tip = setTimeout(
            () =>
                toast(
                    <>
                        Tip: press and hold the <b>clock</b> in the sidebar for demo controls
                    </>,
                    { ms: 6000, icon: 'bolt' },
                ),
            1200,
        );
        return () => clearTimeout(tip);
    }, []);

    const slot = (name: ViewName, content: ReactNode, bleed = false) => (
        <section key={name} className={`view${bleed ? ' view--bleed' : ''}${name === current ? ' is-active' : ''}`}>
            <ViewActive.Provider value={name === current && displayMode === 'day'}>
                {mounted.has(name) && content}
            </ViewActive.Provider>
        </section>
    );

    return (
        <HouseholdContext.Provider value={people}>
            <div className="stage" ref={stage} data-mode={displayMode}>
                <Rail current={current} doorAlert={openings(homeControl).length > 0} />
                <main className="views">
                    {slot(
                        'home',
                        <Home
                            events={events}
                            weather={weather}
                            groceries={groceries}
                            homeControl={homeControl}
                            photos={photos}
                        />,
                    )}
                    {slot('calendar', <Calendar events={events} />)}
                    {slot('shopping', <Shopping groceries={groceries} />)}
                    {slot('photos', <Photos photos={photos} />, true)}
                    {slot('control', <Control homeControl={homeControl} />)}
                    <Banners />
                </main>
                <Toasts />
                <SheetLayer />
                <TakeoverLayer />
                <Ambient
                    active={displayMode === 'ambient'}
                    photos={photos}
                    events={events}
                    weather={weather}
                    homeControl={homeControl}
                />
                <Night active={displayMode === 'night'} events={events} weather={weather} homeControl={homeControl} />
                <DemoDrawer />
                <Diag />
            </div>
        </HouseholdContext.Provider>
    );
}

/** Keeps the previous object while a polled prop's content is unchanged, so memoized views skip re-rendering. */
function useStable<T>(value: T): T {
    const stable = useRef<{ json: string; value: T } | null>(null);
    const json = JSON.stringify(value);
    if (stable.current?.json !== json) stable.current = { json, value };

    return stable.current.value;
}

/** Mounts the current view at once, then the others in the background, one at a time. */
function usePrebuild(current: ViewName): Set<ViewName> {
    const [mounted, setMounted] = useState(() => new Set<ViewName>([current]));

    useEffect(() => {
        if (!mounted.has(current)) setMounted((previous) => new Set(previous).add(current));
    }, [current, mounted]);

    useEffect(() => {
        let timer = window.setTimeout(function next() {
            setMounted((previous) => {
                const pending = VIEWS.find((name) => !previous.has(name));
                if (!pending) return previous;
                timer = window.setTimeout(next, 400);
                return new Set(previous).add(pending);
            });
        }, 1500);
        return () => clearTimeout(timer);
    }, []);

    return mounted;
}

/** Designed at 1280×800. Wider screens widen the stage to their aspect; narrower ones letterbox. */
function useStageFit() {
    const stage = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function fit() {
            const element = stage.current;
            if (!element) return;
            const width = Math.max(1280, Math.round((800 * window.innerWidth) / window.innerHeight));
            const scale = Math.min(window.innerWidth / width, window.innerHeight / 800);
            element.style.setProperty('--stage-w', `${width}px`);
            element.style.transform = Math.abs(scale - 1) < 0.01 ? '' : `scale(${scale})`;
        }

        fit();
        window.addEventListener('resize', fit);
        return () => window.removeEventListener('resize', fit);
    }, []);

    return stage;
}

/**
 * After a minute untouched, go back to Today; after two, fade to the photo frame (or the night clock), switching
 * between them as night starts and ends. In busy hours Today stays up, and the photo frame wakes to it as they start.
 */
function useIdle(fast: boolean) {
    useEffect(() => {
        const toHome = fast ? 8 : 60;
        const toAmbient = fast ? 15 : 120;
        document.addEventListener('pointerdown', resetIdle, true);
        let wasNight = isNight();
        let wasBusy = isBusy();

        const stop = onSecond(() => {
            const seconds = tickIdle();
            const current = mode.get();
            const night = isNight();
            const busy = isBusy();
            // Only at the turns, so a mode picked from the demo drawer or the Play button stays put.
            const turned = night !== wasNight;
            const rushStarted = busy && !wasBusy;
            wasNight = night;
            wasBusy = busy;
            if (current === 'nightdash' && seconds >= 20) return setMode(night ? 'night' : 'ambient');
            if (turned && (current === 'night' || current === 'ambient')) return setMode(night ? 'night' : 'ambient');
            if (rushStarted && current === 'ambient') {
                go('home');
                return setMode('day');
            }
            if (current !== 'day' || takeoverStore.get()) return;
            if (seconds === toHome && view.get() !== 'home') {
                closeSheet();
                go('home');
            }
            if (seconds >= toAmbient && !busy) {
                closeSheet();
                go('home');
                setMode(night ? 'night' : 'ambient');
            }
        });

        return () => {
            stop();
            document.removeEventListener('pointerdown', resetIdle, true);
        };
    }, [fast]);
}

function useKeyboardShortcuts() {
    useEffect(() => {
        function onKey(event: KeyboardEvent) {
            if ((event.target as HTMLElement).tagName === 'INPUT') return;
            const key = event.key.toLowerCase();
            if (key === 'd') demo.set({ ...demo.get(), drawerOpen: !demo.get().drawerOpen });
            if (key === 'a') setMode('ambient');
            if (key === 'n') setMode('night');
            if (key === 'escape') {
                demo.set({ ...demo.get(), drawerOpen: false });
                closeSheet();
            }
            if (key >= '1' && key <= '7') go(VIEWS[Number(key) - 1]);
        }

        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, []);
}

/**
 * Reload when a poll finds a new deploy. Inertia skips the reload for background requests like polls,
 * which would leave the frame on the old page and its old data until someone reloads it.
 */
function useReloadOnDeploy() {
    useEffect(
        () =>
            router.on('location', (event) => {
                if (event.detail.versionChange) location.reload();
            }),
        [],
    );
}

/** Reload once a day at 3 AM to shed slow leaks; the frame runs for weeks unattended. */
function useDailyReload() {
    useEffect(() => {
        const loadedAt = Date.now();

        return onMinute(() => {
            const real = new Date();
            if (real.getHours() === 3 && real.getMinutes() === 0 && Date.now() - loadedAt > 3600_000) location.reload();
        });
    }, []);
}
