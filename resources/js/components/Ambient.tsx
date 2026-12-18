import { memo, useEffect, useRef, useState, type PointerEvent } from 'react';

import { now, onMinute, useMinute, ViewActive } from '@/lib/clock';
import { month, time, weekday } from '@/lib/format';
import { personStyle, useHousehold } from '@/lib/household';
import { eventColor, nextEvent, type ScheduledEvent } from '@/lib/schedule';
import { isDark, openings, SENSOR_ICONS } from '@/lib/home';
import { go, setMode } from '@/lib/shell';
import { libraryPhotos, photoTrouble } from '@/lib/slides';
import { currentWeather, weatherTrouble } from '@/lib/weather';
import type { HomeControl, PhotoLibrary, Sensor, Weather } from '@/types/dashboard';

import Avatar from './Avatar';
import DoorStrip from './DoorStrip';
import Icon from './Icon';
import Slideshow, { type SlideshowHandle } from './Slideshow';

type Props = {
    active: boolean;
    photos: PhotoLibrary;
    events: ScheduledEvent[];
    weather: Weather;
    homeControl: HomeControl;
};

/** The idle photo frame. A swipe steps through the photos; a tap wakes the dashboard on Today. */
export default memo(function Ambient({ active, photos, events, weather, homeControl }: Props) {
    const shift = usePixelShift(active);
    const show = useRef<SlideshowHandle>(null);
    const swipeStart = useRef<{ x: number; y: number; at: number } | null>(null);
    const swiped = useRef(false);
    const open = openings(homeControl);
    const dark = isDark(homeControl);
    // After dark the strip along the bottom says it; by day, a pill beside the weather.
    const strip = open.length > 0 && dark;
    const trouble = photoTrouble(photos);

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
                    {trouble && (
                        <div className="amb-off">
                            <Icon name="photo" size={36} />
                            {trouble}
                        </div>
                    )}
                    <Slideshow
                        ref={show}
                        photos={libraryPhotos(photos)}
                        layout="single"
                        captions="corner"
                        interval={14000}
                        playing={active}
                    />
                </div>
                <div className={`amb-info${strip ? ' is-lifted' : ''}`} style={shift}>
                    {active && <AmbientInfo events={events} weather={weather} open={strip ? [] : open} />}
                </div>
                {active && strip && <DoorStrip open={open} dark={dark} />}
            </ViewActive.Provider>
        </div>
    );
});

function AmbientInfo({ events, weather, open }: { events: ScheduledEvent[]; weather: Weather; open: Sensor[] }) {
    useMinute();
    const household = useHousehold();
    const current = now();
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
            {open.length > 0 && (
                <div className="amb-door">
                    <Icon name={SENSOR_ICONS[open[0].kind]} size={28} />
                    {open.length === 1 ? `${open[0].name} ${open[0].value}` : `${open.length} doors open`}
                </div>
            )}
            <div className="amb-right">
                <AmbientWeather weather={weather} />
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

function AmbientWeather({ weather }: { weather: Weather }) {
    if (weather.status !== 'online') {
        return (
            <div className="amb-wx is-off">
                <small>{weatherTrouble(weather)}</small>
            </div>
        );
    }

    const conditions = currentWeather(weather);
    return (
        <div className="amb-wx">
            <Icon name={conditions.condition} size={44} />
            <span className="num">{conditions.temperature}°</span>
            <small>{conditions.summary}</small>
        </div>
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
