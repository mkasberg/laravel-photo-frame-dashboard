import { memo, useEffect, useRef, useState, type PointerEvent } from 'react';

import { now, onMinute, useMinute, ViewActive } from '@/lib/clock';
import { month, time, weekday } from '@/lib/format';
import { personStyle, useHousehold } from '@/lib/household';
import { eventColor, nextEvent, type ScheduledEvent } from '@/lib/schedule';
import { go, setMode } from '@/lib/shell';
import { currentWeather } from '@/lib/weather';
import type { Forecast, Photo } from '@/types/dashboard';

import Avatar from './Avatar';
import Icon from './Icon';
import Slideshow, { type SlideshowHandle } from './Slideshow';

type Props = { active: boolean; photos: Photo[]; events: ScheduledEvent[]; weather: Forecast };

/** The idle photo frame. A swipe steps through the photos; a tap wakes the dashboard on Today. */
export default memo(function Ambient({ active, photos, events, weather }: Props) {
    const shift = usePixelShift(active);
    const show = useRef<SlideshowHandle>(null);
    const swipeStart = useRef<{ x: number; y: number; at: number } | null>(null);
    const swiped = useRef(false);

    function onPointerDown(event: PointerEvent) {
        swipeStart.current = { x: event.clientX, y: event.clientY, at: Date.now() };
        swiped.current = false;
    }

    function onPointerUp(event: PointerEvent) {
        const start = swipeStart.current;
        swipeStart.current = null;
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.abs(dx) > 90 && Math.abs(dy) < 60 && Date.now() - start.at < 700) {
            swiped.current = true;
            if (dx < 0) show.current?.next();
            else show.current?.previous();
        }
    }

    return (
        <div
            className="ambient"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onClick={() => {
                // A mouse drag still ends in a click.
                if (swiped.current) return;
                setMode('day');
                go('home');
            }}
        >
            <ViewActive.Provider value={active}>
                <div className="amb-stage">
                    <Slideshow
                        ref={show}
                        photos={photos}
                        layout="single"
                        captions="corner"
                        interval={14000}
                        playing={active}
                    />
                </div>
                <div className="amb-info" style={shift}>
                    {active && <AmbientInfo events={events} weather={weather} />}
                </div>
            </ViewActive.Provider>
        </div>
    );
});

function AmbientInfo({ events, weather }: { events: ScheduledEvent[]; weather: Forecast }) {
    useMinute();
    const household = useHousehold();
    const current = now();
    const conditions = currentWeather(weather, events);
    const next = nextEvent(events);

    return (
        <>
            <div className="amb-clock">
                <div className="amb-now">Now</div>
                <div className="amb-time num">{time(current, false)}</div>
                <div className="amb-date">
                    {weekday(current)}, {month(current)} {current.getDate()}
                </div>
            </div>
            <div className="amb-right">
                <div className="amb-wx">
                    <Icon name={conditions.condition} size={44} />
                    <span className="num">{conditions.temperature}°</span>
                    <small>{conditions.summary}</small>
                </div>
                {next && (
                    <div className="amb-next" style={personStyle(eventColor(next, household))}>
                        <i />
                        {next.title} · {time(next.start)}
                    </div>
                )}
                <div className="amb-who">
                    {household.members.map((person) => (
                        <Avatar key={person.id} person={person} size={34} />
                    ))}
                </div>
            </div>
        </>
    );
}

/** Nudges static content a few pixels each minute so nothing sits still for hours (image retention). */
export function usePixelShift(active: boolean) {
    const [shift, setShift] = useState({ x: 0, y: 0 });

    useEffect(() => {
        if (!active) return;
        return onMinute(() => setShift({ x: Math.round(Math.random() * 8 - 4), y: Math.round(Math.random() * 8 - 4) }));
    }, [active]);

    return { transform: `translate(${shift.x}px,${shift.y}px)` };
}
