import { useEffect, useState } from 'react';

import { view } from '@/lib/shell';

const STORAGE_KEY = 'hq-diag';
const WINDOW = 180;

type Switch = { view: string; ms: number };

/** The `?diag` overlay: frame timing, DOM size and view-switch cost. `?diag=0` turns it off again. */
export default function Diag() {
    return diagEnabled() ? <DiagPanel /> : null;
}

function diagEnabled(): boolean {
    const match = location.search.match(/[?&]diag(?:=([^&]*))?/);
    try {
        if (match) localStorage.setItem(STORAGE_KEY, match[1] === '0' ? '0' : '1');
        return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return match !== null && match[1] !== '0';
    }
}

function DiagPanel() {
    const [text, setText] = useState<string[]>([]);
    const [switches, setSwitches] = useState<Switch[]>([]);

    useEffect(() => {
        const frames: number[] = [];
        let jank = 0;
        let last = performance.now();
        let raf = requestAnimationFrame(function frame(at) {
            const delta = at - last;
            last = at;
            frames.push(delta);
            if (delta > 50) jank++;
            if (frames.length > WINDOW) frames.shift();
            raf = requestAnimationFrame(frame);
        });

        const timer = setInterval(() => {
            const recent = frames.slice(-90);
            const average = recent.reduce((sum, delta) => sum + delta, 0) / (recent.length || 1);
            const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;

            setText([
                `fps ${(1000 / average).toFixed(0)} · frame ${average.toFixed(0)}ms · jank>50ms ${jank}`,
                `viewport ${innerWidth}×${innerHeight} · dpr ${devicePixelRatio}`,
                `dom ${document.getElementsByTagName('*').length} · heap ${
                    memory ? `${Math.round(memory.usedJSHeapSize / 1048576)} MB` : 'n/a'
                }`,
            ]);
        }, 500);

        return () => {
            cancelAnimationFrame(raf);
            clearInterval(timer);
        };
    }, []);

    // Time from a view change until the second frame after it paints.
    useEffect(() => {
        let previous = view.get();
        return view.subscribe(() => {
            const next = view.get();
            if (next === previous) return;
            previous = next;
            const start = performance.now();
            requestAnimationFrame(() =>
                requestAnimationFrame(() =>
                    setSwitches((shown) => [{ view: next, ms: performance.now() - start }, ...shown].slice(0, 7)),
                ),
            );
        });
    }, []);

    return (
        <div className="diag">
            <b>DIAG</b> {navigator.userAgent.match(/(Firefox|Chrome)\/\d+/)?.[0] ?? 'unknown browser'}
            {text.map((line) => (
                <div key={line}>{line}</div>
            ))}
            <u>view · switch to paint</u>
            {switches.length
                ? switches.map((entry, index) => (
                      <div key={index}>
                          {entry.view} · <b>{Math.round(entry.ms)}ms</b>
                      </div>
                  ))
                : 'tap a tab to measure'}
        </div>
    );
}
