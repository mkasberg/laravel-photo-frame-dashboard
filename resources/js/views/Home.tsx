import { memo, useContext, useState } from 'react';

import Avatar from '@/components/Avatar';
import Dots from '@/components/Dots';
import { openEventSheet } from '@/components/EventSheet';
import Icon from '@/components/Icon';
import Ring from '@/components/Ring';
import Slideshow from '@/components/Slideshow';
import { now, useHour, useMinute, ViewActive } from '@/lib/clock';
import { addDays, minutes, month, period, time, timeRange, weekday } from '@/lib/format';
import { personIn, personStyle, useHousehold } from '@/lib/household';
import { eventColor, isFamilyEvent, leaveBy, nextEvent, timedOn, type ScheduledEvent } from '@/lib/schedule';
import { go } from '@/lib/shell';
import { photoMeta, type Slide } from '@/lib/slides';
import { currentWeather, hourlyWeather } from '@/lib/weather';
import type { ChoreBoard, Forecast, GroceryList, HomeControl, Photo, Routine } from '@/types/dashboard';

type Props = {
    events: ScheduledEvent[];
    weather: Forecast;
    chores: ChoreBoard;
    groceries: GroceryList;
    homeControl: HomeControl;
    photos: Photo[];
};

/** Today: the glanceable overview. Never scrolls. */
export default memo(function Home({ events, weather, chores, groceries, homeControl, photos }: Props) {
    const household = useHousehold();

    return (
        <div className="home">
            <div className="h-clock" onClick={() => go('calendar')}>
                <Clock />
            </div>
            <div className="h-weather">
                <Weather forecast={weather} events={events} />
            </div>
            <div className="h-presence">
                {household.members.map((person) => (
                    <div
                        key={person.id}
                        className={`h-who${person.home ? ' is-home' : ''}`}
                        style={personStyle(person)}
                    >
                        <Avatar person={person} size={36} away={!person.home} />
                        <span>
                            <b>{person.name}</b>
                            <small>
                                {person.home ? (
                                    'Home'
                                ) : person.etaMinutes ? (
                                    <b>ETA {person.etaMinutes} min</b>
                                ) : (
                                    person.status
                                )}
                            </small>
                        </span>
                    </div>
                ))}
            </div>
            <div className="h-main">
                <div className="h-hero-slot">
                    <Hero events={events} />
                </div>
                <div className="h-lanes" style={{ gridTemplateColumns: `repeat(${household.members.length},1fr)` }}>
                    <Lanes events={events} />
                </div>
            </div>
            <div className="h-side">
                <PhotoTile photos={photos} />
                <button className="h-chores card" onClick={() => go('tasks')}>
                    <ChoresTile chores={chores} />
                </button>
                <div className="h-duo">
                    <button className="h-shop card" onClick={() => go('shopping')}>
                        <ShoppingTile groceries={groceries} />
                    </button>
                    <button className="h-status card" onClick={() => go('control')}>
                        <StatusTile homeControl={homeControl} />
                    </button>
                </div>
            </div>
        </div>
    );
});

/** The routine that covers the current hour (the last one late at night). */
export function currentRoutine(routines: Routine[], hour: number): Routine {
    return (
        routines.find((routine) => hour >= routine.fromHour && hour < routine.toHour) ?? routines[routines.length - 1]
    );
}

function Clock() {
    useMinute();
    const current = now();

    return (
        <>
            <div className="h-time num">
                {time(current, false)}
                <span className="h-ampm">{period(current)}</span>
            </div>
            <div className="h-date">
                <b>{weekday(current)}</b> {month(current)} {current.getDate()}
            </div>
        </>
    );
}

const Weather = memo(function Weather({ forecast, events }: { forecast: Forecast; events: ScheduledEvent[] }) {
    useHour();
    const weather = currentWeather(forecast, events);
    const hours = hourlyWeather(forecast, 7);
    const temperatures = hours.map((entry) => entry.temperature);
    const low = Math.min(...temperatures);
    const high = Math.max(...temperatures);

    return (
        <>
            <div className="h-wx-top">
                <span className="h-wx-icon">
                    <Icon name={weather.condition} size={60} />
                </span>
                <span className="h-wx-temp num">{weather.temperature}°</span>
                <span className="h-wx-meta">
                    <b>{weather.label}</b>
                    <span>
                        H {weather.high}° L {weather.low}°
                    </span>
                </span>
            </div>
            <div className="h-wx-say">
                <b>{weather.summary}.</b> {weather.advice}.
            </div>
            <div className="h-wx-hours">
                {hours.map((entry) => {
                    const lift = high === low ? 0 : Math.round(((entry.temperature - low) / (high - low)) * 8);
                    return (
                        <div key={entry.hour} className={`h-hr${entry.wet ? ' is-wet' : ''}`}>
                            <span className="h-hr-l">{entry.label}</span>
                            <span className="h-hr-i" style={{ transform: `translateY(${-lift}px)` }}>
                                <Icon name={entry.condition} size={22} />
                            </span>
                            <b>{entry.temperature}°</b>
                        </div>
                    );
                })}
            </div>
        </>
    );
});

const Hero = memo(function Hero({ events }: { events: ScheduledEvent[] }) {
    useMinute();
    const household = useHousehold();
    const current = now();
    const event = nextEvent(events);

    if (!event) {
        const tomorrow = timedOn(events, addDays(current, 1))[0];
        return (
            <div className="h-hero h-hero--empty" onClick={() => go('calendar')}>
                <div className="label label--light">Rest of today</div>
                <div className="h-hero-title serif">
                    Nothing else scheduled.
                    <br />
                    <i>Enjoy the quiet.</i>
                </div>
                {tomorrow && (
                    <div className="h-hero-meta">
                        Tomorrow starts with <b>{tomorrow.title}</b> at {time(tomorrow.start)}
                    </div>
                )}
            </div>
        );
    }

    const untilStart = (event.start.getTime() - current.getTime()) / 60000;
    const untilLeave = (leaveBy(event).getTime() - current.getTime()) / 60000;
    const who = isFamilyEvent(event, household)
        ? 'Everyone'
        : event.people.map((id) => personIn(household, id).name).join(' + ');

    return (
        <button
            className="h-hero"
            style={personStyle(eventColor(event, household))}
            onClick={() => openEventSheet(event)}
        >
            <div className="h-hero-main">
                <div className="label label--on">Next up · {who}</div>
                <div className="h-hero-title serif">{event.title}</div>
                <div className="h-hero-meta">
                    {timeRange(event.start, event.end)}
                    {event.location && ` · ${event.location}`}
                </div>
                <div className="h-hero-foot">
                    {event.people.length > 1 && <Dots people={event.people} size={22} />}
                    {event.travelMinutes ? (
                        untilLeave <= 0 ? (
                            <span className="pill pill--alert">
                                <i className="pulse" />
                                Leave now
                            </span>
                        ) : (
                            <span className={`pill${untilLeave <= 15 ? ' pill--soon' : ''}`}>
                                <Icon name="car" size={20} />
                                Leave in {minutes(untilLeave)}
                            </span>
                        )
                    ) : null}
                </div>
            </div>
            {untilStart < 100 ? (
                <div className="h-hero-count num">
                    {Math.round(untilStart)}
                    <small>min</small>
                </div>
            ) : (
                <div className="h-hero-count num">
                    {time(event.start, false)}
                    <small>{period(event.start)}</small>
                </div>
            )}
        </button>
    );
});

const Lanes = memo(function Lanes({ events }: { events: ScheduledEvent[] }) {
    useMinute();
    const household = useHousehold();
    const current = now();

    return (
        <>
            {household.members.map((person) => {
                const upcoming = timedOn(events, current, person.id).filter((event) => event.end > current);
                const shown = upcoming.slice(0, 3);
                const more = upcoming.length - shown.length;

                return (
                    <div key={person.id} className="h-lane" style={personStyle(person)}>
                        <div className="h-lane-head">
                            <Avatar person={person} size={30} />
                            <b>{person.name}</b>
                        </div>
                        {upcoming.length ? (
                            shown.map((event) => {
                                const happening = event.start <= current;
                                return (
                                    <button
                                        key={event.id}
                                        className={`h-ev${happening ? ' is-now' : ''}`}
                                        onClick={() => openEventSheet(event)}
                                    >
                                        <span className="h-ev-t">{happening ? 'Now' : time(event.start, false)}</span>
                                        <span className="h-ev-n">{event.title}</span>
                                    </button>
                                );
                            })
                        ) : (
                            <div className="h-free serif">
                                <i>Free</i> the rest of the day
                            </div>
                        )}
                        {more > 0 && (
                            <button className="h-more" onClick={() => go('calendar')}>
                                +{more} more
                            </button>
                        )}
                    </div>
                );
            })}
        </>
    );
});

const PhotoTile = memo(function PhotoTile({ photos }: { photos: Photo[] }) {
    const active = useContext(ViewActive);
    const [slide, setSlide] = useState<Slide | null>(null);
    const meta = slide && photoMeta(slide.photos[0]);

    return (
        <button className="h-photo" onClick={() => go('photos')}>
            <div className="h-photo-stage">
                <Slideshow
                    photos={photos}
                    layout="cover"
                    captions={false}
                    interval={12000}
                    playing={active}
                    onChange={setSlide}
                />
            </div>
            <div className="h-photo-cap">
                {meta && (
                    <>
                        <b>
                            {meta.onThisDay && 'On this day · '}
                            {meta.kicker}
                        </b>
                        <span>{meta.place}</span>
                    </>
                )}
            </div>
        </button>
    );
});

const ChoresTile = memo(function ChoresTile({ chores }: { chores: ChoreBoard }) {
    const hour = useHour();
    const household = useHousehold();
    const routine = currentRoutine(chores.routines, hour);
    const assignees = household.members.map((person) => person.id).concat('any');

    return (
        <>
            <div className="label">Chores · {routine.name}</div>
            <div className="h-rings">
                {assignees.map((id) => {
                    const list = chores.items.filter((chore) => chore.routine === routine.id && chore.assignee === id);
                    if (!list.length) return null;
                    const done = list.filter((chore) => chore.done).length;
                    const person = personIn(household, id);
                    const complete = done === list.length;

                    return (
                        <div key={id} className={`h-ring${complete ? ' is-done' : ''}`} style={personStyle(person)}>
                            <Ring done={done} total={list.length} size={64} />
                            <b className="num">{complete ? '✓' : `${done}/${list.length}`}</b>
                            <span>{id === 'any' ? 'Anyone' : person.name}</span>
                        </div>
                    );
                })}
            </div>
        </>
    );
});

function ShoppingTile({ groceries }: { groceries: GroceryList }) {
    const open = groceries.items.filter((item) => !item.done);
    const recent = open.slice(-3).reverse();

    return (
        <>
            <div className="label">Shopping</div>
            <div className="h-stat">
                <span className="num">{open.length}</span>
                <small>items to get</small>
            </div>
            <ul className="h-recent">
                {recent.map((item) => (
                    <li key={item.id}>
                        <i />
                        {item.name}
                    </li>
                ))}
            </ul>
        </>
    );
}

function StatusTile({ homeControl }: { homeControl: HomeControl }) {
    const lightsOn = homeControl.devices.filter((device) => device.kind === 'light' && device.on).length;
    const unlocked = homeControl.devices.filter((device) => device.kind === 'lock' && !device.locked);
    const garage = homeControl.devices.find((device) => device.kind === 'garage');
    const garageOpen = garage?.kind === 'garage' && garage.door !== 'closed';
    const secure = !unlocked.length && !garageOpen;
    const security = secure ? 'All locked' : garageOpen ? 'Garage open' : `${unlocked[0].name} unlocked`;

    return (
        <>
            <div className="label">Home</div>
            <div className="h-st-row">
                <Icon name="bulb" size={24} />
                <b className="num">{lightsOn}</b>
                <span>lights on</span>
            </div>
            <div className={`h-st-row${secure ? '' : ' is-warn'}`}>
                <Icon name={secure ? 'lock' : 'unlock'} size={24} />
                <span>{security}</span>
            </div>
            <div className="h-st-row">
                <Icon name="thermo" size={24} />
                <b className="num">{homeControl.climate.current}°</b>
                <span>inside</span>
            </div>
        </>
    );
}
