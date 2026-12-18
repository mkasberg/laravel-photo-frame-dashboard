import { memo } from 'react';

import { now, useMinute, ViewActive } from '@/lib/clock';
import { addDays, relativeDay, time } from '@/lib/format';
import { personIn, useHousehold } from '@/lib/household';
import { timedOn, type ScheduledEvent } from '@/lib/schedule';
import { isDark, openings } from '@/lib/home';
import { setMode } from '@/lib/shell';
import { currentWeather } from '@/lib/weather';
import type { Forecast, HomeControl } from '@/types/dashboard';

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
    weather: Forecast;
    homeControl: HomeControl;
}) {
    const shift = usePixelShift(active);
    const open = openings(homeControl);

    return (
        <div className="night" onClick={() => setMode('nightdash')}>
            <ViewActive.Provider value={active}>
                <div className="nt-inner" style={shift}>
                    {active && <NightInfo events={events} weather={weather} doorOpen={open.length > 0} />}
                </div>
                {active && open.length > 0 && <DoorStrip open={open} dark={isDark(homeControl)} />}
            </ViewActive.Provider>
        </div>
    );
});

function NightInfo({ events, weather, doorOpen }: { events: ScheduledEvent[]; weather: Forecast; doorOpen: boolean }) {
    useMinute();
    const household = useHousehold();
    const current = now();
    const first = timedOn(events, addDays(current, current.getHours() < 6 ? 0 : 1))[0];
    const conditions = currentWeather(weather, events);

    return (
        <>
            <div className="nt-time num">{time(current, false)}</div>
            <div className="nt-line">
                <Icon name={conditions.condition} size={26} /> {conditions.temperature}° ·{' '}
                {first ? (
                    <>
                        First up {relativeDay(first.start).toLowerCase()}: <b>{first.title}</b> {time(first.start)} ·{' '}
                        {personIn(household, first.people[0]).name}
                    </>
                ) : (
                    'Nothing early tomorrow'
                )}
            </div>
            {!doorOpen && (
                <div className="nt-lock">
                    <Icon name="lock" size={20} /> House locked · alarm armed
                </div>
            )}
        </>
    );
}
