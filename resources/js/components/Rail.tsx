import { memo, type PointerEvent } from 'react';

import { now, useMinute } from '@/lib/clock';
import { period, time } from '@/lib/format';
import { useHold } from '@/lib/hold';
import { demo, go, type ViewName } from '@/lib/shell';

import Icon, { type IconName } from './Icon';

const ITEMS: { view: ViewName; icon: IconName; label: string }[] = [
    { view: 'home', icon: 'home', label: 'Today' },
    { view: 'calendar', icon: 'calendar', label: 'Calendar' },
    { view: 'shopping', icon: 'cart', label: 'Shopping' },
    { view: 'photos', icon: 'photo', label: 'Photos' },
    { view: 'control', icon: 'sliders', label: 'Home' },
];

/** `doorAlert` marks Home while a door is left open. */
export default memo(function Rail({ current, doorAlert }: { current: ViewName; doorAlert: boolean }) {
    // Switch the instant a finger lands, not on release; keyboard "clicks" (detail 0) still work...
    const onPointerDown = (event: PointerEvent, view: ViewName) => event.button === 0 && go(view);

    return (
        <nav className="rail" aria-label="Sections">
            {ITEMS.map((item) => (
                <button
                    key={item.view}
                    className={`rail-item${item.view === current ? ' is-active' : ''}`}
                    onPointerDown={(event) => onPointerDown(event, item.view)}
                    onClick={(event) => event.detail === 0 && go(item.view)}
                >
                    <span className="rail-icon">
                        <Icon name={item.icon} size={26} />
                        {doorAlert && item.view === 'control' && <i className="rail-dot" />}
                    </span>
                    <span>{item.label}</span>
                </button>
            ))}
            <RailClock />
        </nav>
    );
});

function RailClock() {
    useMinute();
    const { holding, handlers } = useHold(700, { done: () => demo.set({ ...demo.get(), drawerOpen: true }) });
    const current = now();

    return (
        <button
            className={`rail-clock${holding ? ' is-holding' : ''}`}
            aria-label="Clock — press and hold for demo controls"
            {...handlers}
        >
            <b>{time(current, false)}</b>
            <span>{period(current)}</span>
        </button>
    );
}
