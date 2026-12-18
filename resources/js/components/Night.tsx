import { memo } from 'react';

import { now, useMinute, ViewActive } from '@/lib/clock';
import { addDays, relativeDay, time } from '@/lib/format';
import { closedGarages, isDark, openings } from '@/lib/home';
import { personIn, useHousehold } from '@/lib/household';
import { timedOn, type ScheduledEvent } from '@/lib/schedule';
import { setMode } from '@/lib/shell';
import { currentWeather, weatherTrouble } from '@/lib/weather';
import type { HomeControl, Sensor, Weather } from '@/types/dashboard';

import { usePixelShift } from './Ambient';
import DoorStrip from './DoorStrip';
import Icon from './Icon';

/** The dim red night clock. A tap shows a dimmed dashboard for a moment. */
export default memo(function Night({
    active,
    events,
    weather,
    homeControl,
}: {
    active: boolean;
    events: ScheduledEvent[];
    weather: Weather;
    homeControl: HomeControl;
}) {
    const shift = usePixelShift(active);
    const open = openings(homeControl);

    return (
        <div className="night" onClick={() => setMode('nightdash')}>
            <ViewActive.Provider value={active}>
                <div className="nt-inner" style={shift}>
                    {active && <NightInfo events={events} weather={weather} closed={closedGarages(homeControl)} />}
                </div>
                {active && open.length > 0 && <DoorStrip open={open} dark={isDark(homeControl)} />}
            </ViewActive.Provider>
        </div>
    );
});

function NightInfo({ events, weather, closed }: { events: ScheduledEvent[]; weather: Weather; closed: Sensor[] }) {
    useMinute();
    const household = useHousehold();
    const current = now();
    const first = timedOn(events, addDays(current, current.getHours() < 6 ? 0 : 1))[0];
    const trouble = weatherTrouble(weather);

    return (
        <>
            <div className="nt-time num">{time(current, false)}</div>
            <div className="nt-line">
                {weather.status === 'online' ? <NightWeather weather={weather} /> : trouble} ·{' '}
                {first ? (
                    <>
                        First up {relativeDay(first.start).toLowerCase()}: <b>{first.title}</b> {time(first.start)} ·{' '}
                        {personIn(household, first.people[0]).name}
                    </>
                ) : (
                    'Nothing early tomorrow'
                )}
            </div>
            {closed.length > 0 && (
                <div className="nt-secure">
                    <Icon name="garage" size={20} /> {closed.map((sensor) => `${sensor.name} closed`).join(' · ')}
                </div>
            )}
        </>
    );
}

function NightWeather({ weather }: { weather: Extract<Weather, { status: 'online' }> }) {
    const conditions = currentWeather(weather);

    return (
        <>
            <Icon name={conditions.condition} size={26} /> {conditions.temperature}°
        </>
    );
}
