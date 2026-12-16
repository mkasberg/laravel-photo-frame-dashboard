import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';

type HoldCallbacks = {
    done: () => void;
    cancel?: () => void;
    enabled?: () => boolean;
};

/** Press-and-hold: `done` runs after `ms`; letting go early runs `cancel`. Spread the result on the element. */
export function useHold(ms: number, callbacks: HoldCallbacks) {
    const timer = useRef<number | null>(null);
    const [holding, setHolding] = useState(false);

    function start() {
        if (callbacks.enabled && !callbacks.enabled()) return;
        setHolding(true);
        timer.current = window.setTimeout(() => {
            timer.current = null;
            setHolding(false);
            callbacks.done();
        }, ms);
    }

    function stop(event: PointerEvent) {
        if (timer.current === null) return;
        clearTimeout(timer.current);
        timer.current = null;
        setHolding(false);
        if (event.type === 'pointerup') callbacks.cancel?.();
    }

    return {
        holding,
        handlers: {
            onPointerDown: start,
            onPointerUp: stop,
            onPointerLeave: stop,
            onPointerCancel: stop,
            style: { '--hold': `${ms}ms` } as CSSProperties,
        },
    };
}
