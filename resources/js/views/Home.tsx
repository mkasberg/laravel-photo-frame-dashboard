import { memo, useContext, useState } from 'react';

import Avatar from '@/components/Avatar';
import Dots from '@/components/Dots';
import { openEventSheet } from '@/components/EventSheet';
import Icon from '@/components/Icon';
import Slideshow from '@/components/Slideshow';
import WeatherIcon from '@/components/WeatherIcon';
import { now, useHour, useMinute, ViewActive } from '@/lib/clock';
import { minutes, month, period, shortDate, time, timeRange, weekday } from '@/lib/format';
import { isDark, openingSince, openingTitle, openings, SENSOR_ICONS } from '@/lib/home';
import { personIn, personStyle, useHousehold } from '@/lib/household';
import {
    eventColor,
    firstAfterToday,
    isFamilyEvent,
    leaveBy,
    nextEvent,
    timedOn,
    type ScheduledEvent,
} from '@/lib/schedule';
import { go } from '@/lib/shell';
import { libraryPhotos, photoMeta, photoTrouble, type Slide } from '@/lib/slides';
import { currentWeather, hourlyWeather, weatherTrouble } from '@/lib/weather';
import type {
    Forecast,
    GroceryList,
    HomeControl,
    PhotoLibrary,
    Sensor,
    Weather as WeatherProp,
} from '@/types/dashboard';

type Props = {
    events: ScheduledEvent[];
    weather: WeatherProp;
    groceries: GroceryList;
    homeControl: HomeControl;
    photos: PhotoLibrary;
};

/** Today: the glanceable overview. Never scrolls. */
export default memo(function Home({ events, weather, groceries, homeControl, photos }: Props) {
    const household = useHousehold();
    const open = openings(homeControl);
    // Designed for four; a bigger household gets smaller avatars so everyone still fits.
    const crowded = household.members.length > 4;

    return (
        <div className={`home${crowded ? ' is-crowded' : ''}`}>
            <div className="h-clock" onClick={() => go('calendar')}>
                <Clock />
            </div>
            <div className="h-weather" onClick={() => go('weather')}>
                {weather.status === 'online' ? (
                    <Weather forecast={weather} />
                ) : (
                    <div className="h-wx-off">
                        <Icon name="cloud" size={44} />
                        {weatherTrouble(weather)}
                    </div>
                )}
            </div>
            <div className="h-presence">
                {household.members.map((person) => (
                    <div key={person.id} className="h-who" style={personStyle(person)}>
                        <Avatar person={person} size={crowded ? 28 : 36} />
                        <b>{person.name}</b>
                    </div>
                ))}
            </div>
            <div className="h-main">
                <div className="h-hero-slot">
                    {open.length > 0 && isDark(homeControl) ? <DoorHero open={open} /> : <Hero events={events} />}
                </div>
                <div className="h-lanes" style={{ gridTemplateColumns: `repeat(${household.members.length},1fr)` }}>
                    <Lanes events={events} crowded={crowded} />
                </div>
            </div>
            <div className="h-side">
                <PhotoTile photos={photos} />
                <div className="h-duo">
                    <button className="h-shop card" onClick={() => go('shopping')}>
                        <ShoppingTile groceries={groceries} />
                    </button>
                    <button className={`h-status card${open.length ? ' is-alert' : ''}`} onClick={() => go('control')}>
                        <StatusTile homeControl={homeControl} open={open} />
                    </button>
                </div>
            </div>
        </div>
    );
});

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

const Weather = memo(function Weather({ forecast }: { forecast: Forecast }) {
    useHour();
    const weather = currentWeather(forecast);
    const hours = hourlyWeather(forecast, 7);
    const temperatures = hours.map((entry) => entry.temperature);
    const low = Math.min(...temperatures);
    const high = Math.max(...temperatures);

    return (
        <>
            <div className="h-wx-top">
                <span className="h-wx-icon">
                    <WeatherIcon condition={weather.condition} size={60} />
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
                        <div key={entry.index} className="h-hr">
                            <span className="h-hr-l">{entry.label}</span>
                            <span className="h-hr-i" style={{ transform: `translateY(${-lift}px)` }}>
                                <WeatherIcon condition={entry.condition} size={22} />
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
        const ahead = firstAfterToday(events, 7);
        return (
            <div className="h-hero h-hero--empty" onClick={() => go('calendar')}>
                <div className="label label--light">Rest of today</div>
                <div className="h-hero-title serif">
                    {timedOn(events, current).length ? 'Nothing else scheduled today.' : 'Nothing scheduled today.'}
                </div>
                <div className="h-hero-title serif">
                    <i>{ahead ? `${shortDate(ahead.start)}: ${ahead.title}` : 'Enjoy the quiet.'}</i>
                </div>
                {ahead && (
                    <div className="h-hero-meta">
                        {ahead.allDay ? 'All day' : timeRange(ahead.start, ahead.end)}
                        {ahead.location && ` · ${ahead.location}`}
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

/** At night, a door left open takes Next Up's place. */
function DoorHero({ open }: { open: Sensor[] }) {
    const since = openingSince(open);

    return (
        <button className="h-hero h-hero--door" onClick={() => go('control')}>
            <div className="h-hero-main">
                <div className="label label--on">It’s dark out · Home</div>
                <div className="h-hero-title serif">{openingTitle(open)}</div>
                {since && <div className="h-hero-meta">{since}</div>}
            </div>
            <Icon name={SENSOR_ICONS[open[0].kind]} size={120} className="h-door-icon" />
        </button>
    );
}

const Lanes = memo(function Lanes({ events, crowded }: { events: ScheduledEvent[]; crowded: boolean }) {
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
                            <Avatar person={person} size={crowded ? 26 : 30} />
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

const PhotoTile = memo(function PhotoTile({ photos }: { photos: PhotoLibrary }) {
    const active = useContext(ViewActive);
    const [slide, setSlide] = useState<Slide | null>(null);
    const meta = slide && photoMeta(slide.photos[0]);
    const trouble = photoTrouble(photos);

    if (trouble) {
        return (
            <button className="h-photo h-photo--off" onClick={() => go('photos')}>
                <Icon name="photo" size={40} />
                {trouble}
            </button>
        );
    }

    return (
        <button className="h-photo" onClick={() => go('photos')}>
            <div className="h-photo-stage">
                <Slideshow
                    photos={libraryPhotos(photos)}
                    layout="cover"
                    captions="none"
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
                        <span>{meta.date}</span>
                    </>
                )}
            </div>
        </button>
    );
});

function ShoppingTile({ groceries }: { groceries: GroceryList }) {
    if (groceries.status !== 'online') {
        return (
            <>
                <div className="label">Shopping</div>
                <div className="h-st-row">
                    <Icon name="cart" size={24} />
                    <span>{groceries.status === 'unconfigured' ? 'Not connected' : 'Can’t reach the list'}</span>
                </div>
            </>
        );
    }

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

/** Up to three lines: the temperature inside, then the sensors, anything worth a look first; or a door left open. */
function StatusTile({ homeControl, open }: { homeControl: HomeControl; open: Sensor[] }) {
    if (homeControl.status !== 'online') {
        return (
            <>
                <div className="label">Home</div>
                <div className="h-st-row">
                    <Icon name="home" size={24} />
                    <span>{homeControl.status === 'unconfigured' ? 'Not connected' : 'Can’t reach the house'}</span>
                </div>
            </>
        );
    }

    if (open.length) {
        const since = openingSince(open);
        return (
            <>
                <div className="label">Home</div>
                <div className="h-st-alert">
                    <Icon name={SENSOR_ICONS[open[0].kind]} size={34} />
                    <b>{open.length === 1 ? `${open[0].name} ${open[0].value}` : `${open.length} doors need a look`}</b>
                </div>
                {since && <div className="h-st-since">{since}</div>}
            </>
        );
    }

    const { thermostat } = homeControl;
    const inside = thermostat?.available && thermostat.current !== null ? Math.round(thermostat.current) : null;
    const sensors = [...homeControl.sensors]
        .sort((a, b) => Number(b.alert) - Number(a.alert))
        .slice(0, inside === null ? 3 : 2);

    return (
        <>
            <div className="label">Home</div>
            {inside !== null && (
                <div className="h-st-row">
                    <Icon name="thermo" size={24} />
                    <b className="num">{inside}°</b>
                    <span>inside</span>
                </div>
            )}
            {sensors.map((sensor) => (
                <div key={sensor.id} className={`h-st-row${sensor.alert ? ' is-warn' : ''}`}>
                    <Icon name={SENSOR_ICONS[sensor.kind]} size={24} />
                    {sensor.kind === 'temperature' || sensor.kind === 'humidity' ? (
                        <>
                            <b className="num">{sensor.value}</b>
                            <span>{sensor.name}</span>
                        </>
                    ) : (
                        <span>
                            {sensor.name} {sensor.value.toLowerCase()}
                        </span>
                    )}
                </div>
            ))}
        </>
    );
}
