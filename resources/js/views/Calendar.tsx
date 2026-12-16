import { memo, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

import Avatar from '@/components/Avatar';
import Dots from '@/components/Dots';
import { openEventSheet } from '@/components/EventSheet';
import Icon from '@/components/Icon';
import { now, useMinute, ViewActive } from '@/lib/clock';
import {
    addDays,
    dayStart,
    isSameDay,
    month,
    monthShort,
    relativeDay,
    time,
    timeRange,
    weekday,
    weekdayShort,
} from '@/lib/format';
import { personStyle, useHousehold } from '@/lib/household';
import { allDayOn, eventColor, isFamilyEvent, leaveBy, timedOn, type ScheduledEvent } from '@/lib/schedule';
import { closeSheet, openSheet, toast } from '@/lib/shell';
import { save } from '@/lib/visit';
import type { CalendarEvent, Household, PersonId } from '@/types/dashboard';

const PX = 72; // pixels per hour
const START = 6;
const END = 23;
const MODES = [
    ['day', 'Today'],
    ['3day', '3 Day'],
    ['week', 'Week'],
    ['month', 'Month'],
] as const;
const STEP_DAYS = { day: 1, '3day': 3, week: 7 };
const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type Mode = (typeof MODES)[number][0];
type Placed = { event: ScheduledEvent; column: number; columns: number };
type Overflow = { more: ScheduledEvent[]; start: Date; end: Date; column: number; columns: number };
type Draft = { title: string; people: PersonId[]; start: Date; end: Date };

/** Calendar: today by person (default), 3 day, rolling week and month. */
export default memo(function Calendar({ events }: { events: ScheduledEvent[] }) {
    const household = useHousehold();
    const active = useContext(ViewActive);
    const [mode, setMode] = useState<Mode>('day');
    const [date, setDate] = useState(() => dayStart(now()));
    const scroller = useRef<HTMLDivElement>(null);
    const swipeStart = useRef<{ x: number; y: number; at: number } | null>(null);
    useMinute();

    // A wall panel: arriving at the calendar always means "today, by person".
    useEffect(() => {
        if (!active) return;
        setMode('day');
        setDate(dayStart(now()));
    }, [active]);

    useLayoutEffect(() => {
        // Hidden views skip layout; scrolling one would force it on the frame's slow CPU.
        if (active && scroller.current) scroller.current.scrollTop = Math.max(0, hourY(now()) - 170);
    }, [mode, date, active]);

    function navigate(direction: number) {
        setDate(
            mode === 'month'
                ? new Date(date.getFullYear(), date.getMonth() + direction, 1)
                : addDays(date, direction * STEP_DAYS[mode]),
        );
    }

    function goToday() {
        const today = dayStart(now());
        if (mode === 'month') today.setDate(1);
        setDate(today);
    }

    function pickMode(next: Mode) {
        setMode(next);
        if (next === 'month') setDate(new Date(date.getFullYear(), date.getMonth(), 1));
        // Leaving this month's grid lands on today, not on the 1st the grid started from.
        else if (mode === 'month' && date.getMonth() === now().getMonth()) setDate(dayStart(now()));
    }

    function openDay(day: Date) {
        setMode('day');
        setDate(day);
    }

    function onPointerDown(event: React.PointerEvent) {
        swipeStart.current = { x: event.clientX, y: event.clientY, at: Date.now() };
    }

    // Swipe left/right to change day; the only swipe gesture in the app.
    function onPointerUp(event: React.PointerEvent) {
        const start = swipeStart.current;
        swipeStart.current = null;
        if (!start || (event.target as Element).closest('.cal-head')) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.abs(dx) > 90 && Math.abs(dy) < 60 && Date.now() - start.at < 700) navigate(dx < 0 ? 1 : -1);
    }

    function addEvent(draft: Draft) {
        const raw: CalendarEvent = {
            id: 'a-pending',
            title: draft.title,
            people: draft.people,
            start: draft.start.toISOString(),
            end: draft.end.toISOString(),
            allDay: false,
            location: null,
            travelMinutes: null,
            notes: null,
        };

        // Undo needs the server's id for the event, so an undo tapped before it answers waits for it.
        let saved: CalendarEvent[] | null = null;
        let undone = false;
        save('post', '/events', 'calendar', {
            data: { title: draft.title, people: draft.people, start: raw.start, end: raw.end },
            optimistic: (props) => ({ calendar: { ...props.calendar, events: props.calendar.events.concat(raw) } }),
            onSuccess: (props) => {
                saved = props.calendar.events;
                if (undone) removeAdded(saved, raw);
            },
        });

        openDay(dayStart(draft.start));
        toast(
            <>
                Added <b>{draft.title}</b> · {relativeDay(draft.start)} {time(draft.start)}
            </>,
            {
                icon: 'calendar',
                undo: () => {
                    undone = true;
                    if (saved) removeAdded(saved, raw);
                },
            },
        );
    }

    const today = now();
    const isToday = mode === 'month' ? date.getMonth() === today.getMonth() : isSameDay(date, today);
    const heading = headingFor(mode, date);
    const color = (event: ScheduledEvent) => eventColor(event, household);

    return (
        <div className={`cal cal--${mode}`} onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
            <header className="cal-head">
                <button className="icon-btn" aria-label="Previous" onClick={() => navigate(-1)}>
                    <Icon name="left" size={24} />
                </button>
                <div className="cal-title">
                    <div className="serif">{heading.title}</div>
                    <div className="label">{heading.kicker}</div>
                </div>
                <button className="icon-btn" aria-label="Next" onClick={() => navigate(1)}>
                    <Icon name="right" size={24} />
                </button>
                <button className={`btn btn--ghost${isToday ? ' is-hidden' : ''}`} onClick={goToday}>
                    Today
                </button>
                <div className="seg">
                    {MODES.map(([id, label]) => (
                        <button key={id} className={mode === id ? 'is-on' : ''} onClick={() => pickMode(id)}>
                            {label}
                        </button>
                    ))}
                </div>
                <button
                    className="fab"
                    aria-label="Add event"
                    onClick={() => openSheet(<AddSheet onAdd={addEvent} />, { className: 'sheet--wide' })}
                >
                    <Icon name="plus" size={26} />
                </button>
            </header>
            <div className="cal-body">
                {mode === 'day' && <DayView events={events} day={date} household={household} scroller={scroller} />}
                {mode === '3day' && <ThreeDayView events={events} start={date} color={color} scroller={scroller} />}
                {mode === 'week' && <WeekView events={events} start={date} color={color} onDay={openDay} />}
                {mode === 'month' && <MonthView events={events} first={date} color={color} onDay={openDay} />}
            </div>
        </div>
    );
});

function headingFor(mode: Mode, date: Date): { title: React.ReactNode; kicker: React.ReactNode } {
    if (mode === 'day') {
        return {
            kicker: `${month(date)} ${date.getFullYear()} · ${isSameDay(date, now()) ? 'Today' : relativeDay(date)}`,
            title: (
                <>
                    {weekday(date)} <i>{date.getDate()}</i>
                </>
            ),
        };
    }
    if (mode === '3day') {
        const last = addDays(date, 2);
        return {
            kicker: `${month(date)} ${date.getFullYear()}`,
            title: (
                <>
                    {weekdayShort(date)} {date.getDate()} <i>–</i> {weekdayShort(last)} {last.getDate()}
                </>
            ),
        };
    }
    if (mode === 'week') {
        const last = addDays(date, 6);
        return {
            kicker: 'Next 7 days',
            title: (
                <>
                    {monthShort(date)} {date.getDate()} <i>–</i> {monthShort(last)} {last.getDate()}
                </>
            ),
        };
    }
    return { kicker: date.getFullYear(), title: month(date) };
}

// ------------------------------------------------------------ time grid

function hourY(date: Date): number {
    return (date.getHours() + date.getMinutes() / 60 - START) * PX;
}

function blockBounds(event: ScheduledEvent, day: Date): { top: number; height: number } {
    const dayBegins = dayStart(day);
    const from = event.start < dayBegins ? new Date(dayBegins.getTime() + START * 36e5) : event.start;
    const dayEnds = new Date(dayBegins.getTime() + END * 36e5);
    const to = event.end > dayEnds ? dayEnds : event.end;
    const top = Math.max(0, hourY(from));

    return { top, height: Math.max(24, hourY(to) - top - 3) };
}

/** Lays overlapping events side by side; past two columns the rest collapse into one "N more" block. */
function layout(events: ScheduledEvent[]): (Placed | Overflow)[] {
    const clusters: ScheduledEvent[][] = [];
    let current: ScheduledEvent[] | null = null;
    let currentEnd = 0;
    for (const event of events) {
        if (!current || event.start.getTime() >= currentEnd) {
            current = [];
            clusters.push(current);
            currentEnd = 0;
        }
        current.push(event);
        currentEnd = Math.max(currentEnd, event.end.getTime());
    }

    return clusters.flatMap((cluster) => {
        const columnEnds: number[] = [];
        const placed = cluster.map((event) => {
            let column = columnEnds.findIndex((end) => end <= event.start.getTime());
            if (column < 0) column = columnEnds.length;
            columnEnds[column] = event.end.getTime();
            return { event, column };
        });
        if (columnEnds.length <= 2) return placed.map((item) => ({ ...item, columns: columnEnds.length }));

        const more = placed.filter((item) => item.column > 0).map((item) => item.event);
        return [
            ...placed.filter((item) => item.column === 0).map((item) => ({ ...item, columns: 2 })),
            {
                more,
                column: 1,
                columns: 2,
                start: new Date(Math.min(...more.map((event) => event.start.getTime()))),
                end: new Date(Math.max(...more.map((event) => event.end.getTime()))),
            },
        ];
    });
}

function slotStyle(top: number, height: number, column: number, columns: number): CSSProperties {
    const width = 100 / columns;
    return { top, height, left: `calc(${column * width}% + 2px)`, width: `calc(${width}% - 4px)` };
}

function EventBlock({
    event,
    style,
    lane,
    half,
    color,
}: {
    event: ScheduledEvent;
    style: CSSProperties;
    lane?: PersonId;
    half?: boolean;
    color: Household['family'];
}) {
    const household = useHousehold();
    const current = now();
    const family = isFamilyEvent(event, household);
    const minutes = (event.end.getTime() - event.start.getTime()) / 60000;
    const others = lane
        ? event.people.filter((id) => id !== lane)
        : event.people.length > 1 && !family
          ? event.people
          : [];
    const classes = [
        'ev',
        event.end <= current && 'is-past',
        event.start <= current && event.end > current && 'is-now',
        minutes < 45 && 'is-short',
        family && 'is-family',
        half && 'is-half',
    ];

    return (
        <button
            className={classes.filter(Boolean).join(' ')}
            style={{ ...personStyle(color), ...style }}
            onClick={() => openEventSheet(event)}
        >
            {event.travelMinutes ? (
                <span className="ev-travel" style={{ height: (event.travelMinutes * PX) / 60 }} />
            ) : null}
            <span className="ev-title">{event.title}</span>
            <span className="ev-meta">
                {timeRange(event.start, event.end)}
                {event.travelMinutes ? (
                    <>
                        {' · '}
                        <b>
                            <Icon name="car" size={16} />
                            Leave {time(leaveBy(event), false)}
                        </b>
                    </>
                ) : null}
            </span>
            {others.length > 0 && !family && (
                <span className="ev-with">
                    <Dots people={others} size={14} />
                </span>
            )}
            {family && (
                <span className="ev-with">
                    <Dots people={household.members.map((member) => member.id)} size={14} />
                </span>
            )}
        </button>
    );
}

function PlacedBlocks({
    events,
    day,
    color,
    lane,
}: {
    events: ScheduledEvent[];
    day: Date;
    color: (event: ScheduledEvent) => Household['family'];
    lane?: PersonId;
}) {
    return (
        <>
            {layout(events).map((item) => {
                if ('more' in item) {
                    const top = hourY(item.start);
                    const height = Math.max(30, hourY(item.end) - top - 3);
                    return (
                        <button
                            key={`more-${item.more[0].id}`}
                            className="ev ev--more"
                            style={slotStyle(top, height, item.column, item.columns)}
                            onClick={() => openSheet(<MoreSheet events={item.more} />)}
                        >
                            +{item.more.length}
                            <small>more</small>
                        </button>
                    );
                }
                const { top, height } = blockBounds(item.event, day);
                return (
                    <EventBlock
                        key={item.event.id}
                        event={item.event}
                        style={slotStyle(top, height, item.column, item.columns)}
                        lane={lane}
                        half={item.columns > 1}
                        color={color(item.event)}
                    />
                );
            })}
        </>
    );
}

function HoursColumn() {
    const hours = [];
    for (let hour = START; hour <= END; hour++) {
        const label = hour === 12 ? 'Noon' : `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
        hours.push(
            <div key={hour} className="hr" style={{ top: (hour - START) * PX }}>
                <span>{label}</span>
            </div>,
        );
    }
    return <div className="hours">{hours}</div>;
}

function NowLine({ days, modifier }: { days: Date[]; modifier?: boolean }) {
    const current = now();
    const index = days.findIndex((day) => isSameDay(day, current));
    if (index < 0 || current.getHours() < START || current.getHours() >= END) return null;

    return (
        <div className={`now-line${modifier ? ` now-line--${index}` : ''}`} style={{ top: hourY(current) }}>
            <span className="num">{time(current, false)}</span>
        </div>
    );
}

function Grid({ scroller, children }: { scroller: React.RefObject<HTMLDivElement | null>; children: React.ReactNode }) {
    return (
        <div className="grid-scroll" ref={scroller}>
            <div className="grid" style={{ height: (END - START) * PX }}>
                <HoursColumn />
                {children}
            </div>
        </div>
    );
}

// ------------------------------------------------------------ today (lanes per person)

function DayView({
    events,
    day,
    household,
    scroller,
}: {
    events: ScheduledEvent[];
    day: Date;
    household: Household;
    scroller: React.RefObject<HTMLDivElement | null>;
}) {
    const timed = timedOn(events, day);
    const allDay = allDayOn(events, day);
    const ids = household.members.map((member) => member.id);
    const begins = dayStart(day);
    const lanes = { gridTemplateColumns: `repeat(${household.members.length}, 1fr)` };

    return (
        <div className="cal-day">
            {allDay.length > 0 && (
                <div className="allday">
                    <div className="gutter label">All day</div>
                    <div className="allday-grid" style={lanes}>
                        {allDay.map((event) => {
                            const spanDays = Math.round((event.end.getTime() - event.start.getTime()) / 864e5);
                            const dayNumber = Math.round((begins.getTime() - event.start.getTime()) / 864e5) + 1;
                            const column = isFamilyEvent(event, household)
                                ? '1 / -1'
                                : `${ids.indexOf(event.people[0]) + 1} / span 1`;
                            const continued = event.start < begins;
                            return (
                                <button
                                    key={event.id}
                                    className={`ad${continued ? ' ad--cont' : ''}`}
                                    style={{ ...personStyle(eventColor(event, household)), gridColumn: column }}
                                    onClick={() => openEventSheet(event)}
                                >
                                    {continued && <Icon name="left" size={16} />}
                                    {event.title}
                                    {spanDays > 1 && (
                                        <>
                                            {' '}
                                            <small>
                                                Day {dayNumber} of {spanDays}
                                            </small>
                                        </>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
            <Grid scroller={scroller}>
                <div className="lanes" style={lanes}>
                    {household.members.map((member) => (
                        <div key={member.id} className="lane" style={personStyle(member)}>
                            <PlacedBlocks
                                events={timed.filter(
                                    (event) => event.people.includes(member.id) && !isFamilyEvent(event, household),
                                )}
                                day={day}
                                color={(event) => eventColor(event, household)}
                                lane={member.id}
                            />
                        </div>
                    ))}
                    <div className="lane-fam">
                        {timed
                            .filter((event) => isFamilyEvent(event, household))
                            .map((event) => {
                                const { top, height } = blockBounds(event, day);
                                return (
                                    <EventBlock
                                        key={event.id}
                                        event={event}
                                        style={{ top, height, left: 2, right: 2 }}
                                        color={household.family}
                                    />
                                );
                            })}
                    </div>
                    <NowLine days={[day]} />
                </div>
            </Grid>
            {timed.length === 0 && (
                <div className="cal-empty serif">
                    Nothing on the calendar.
                    <br />
                    <i>A rare, quiet day.</i>
                </div>
            )}
        </div>
    );
}

// ------------------------------------------------------------ 3 day

function ThreeDayView({
    events,
    start,
    color,
    scroller,
}: {
    events: ScheduledEvent[];
    start: Date;
    color: (event: ScheduledEvent) => Household['family'];
    scroller: React.RefObject<HTMLDivElement | null>;
}) {
    const current = now();
    const days = [0, 1, 2].map((offset) => addDays(start, offset));
    const from = dayStart(days[0]);
    const to = addDays(from, 3);
    const allDay = events.filter((event) => event.allDay && event.start < to && event.end > from);

    return (
        <div className="cal-day cal-3">
            <div className="lanes-head">
                <div className="gutter" />
                {days.map((day) => (
                    <div key={day.getTime()} className={`day-head${isSameDay(day, current) ? ' is-today' : ''}`}>
                        <span className="num">{day.getDate()}</span>
                        <b>{relativeDay(day)}</b>
                        <small>{monthShort(day)}</small>
                    </div>
                ))}
            </div>
            {allDay.length > 0 && (
                <div className="allday">
                    <div className="gutter label">All day</div>
                    <div className="allday-grid allday-grid--3">
                        {allDay.map((event) => {
                            const first = Math.max(0, Math.round((event.start.getTime() - from.getTime()) / 864e5));
                            const last = Math.min(3, Math.round((event.end.getTime() - from.getTime()) / 864e5));
                            return (
                                <button
                                    key={event.id}
                                    className={`ad${event.start < from ? ' ad--cont' : ''}`}
                                    style={{
                                        ...personStyle(color(event)),
                                        gridColumn: `${first + 1} / ${last + 1}`,
                                    }}
                                    onClick={() => openEventSheet(event)}
                                >
                                    {event.start < from && <Icon name="left" size={16} />}
                                    {event.title}
                                    {event.end > to && <Icon name="right" size={16} />}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
            <Grid scroller={scroller}>
                <div className="lanes lanes--3">
                    {days.map((day) => (
                        <div key={day.getTime()} className={`lane${isSameDay(day, current) ? ' is-today' : ''}`}>
                            <PlacedBlocks events={timedOn(events, day)} day={day} color={color} />
                        </div>
                    ))}
                </div>
                <NowLine days={days} modifier />
            </Grid>
        </div>
    );
}

// ------------------------------------------------------------ rolling week

function WeekView({
    events,
    start,
    color,
    onDay,
}: {
    events: ScheduledEvent[];
    start: Date;
    color: (event: ScheduledEvent) => Household['family'];
    onDay: (day: Date) => void;
}) {
    const current = now();

    return (
        <div className="week">
            {[0, 1, 2, 3, 4, 5, 6].map((offset) => {
                const day = addDays(start, offset);
                const allDay = allDayOn(events, day);
                const timed = timedOn(events, day);
                const max = 7 - allDay.length;
                const hidden = timed.length - max;
                return (
                    <div key={offset} className={`wk-col${isSameDay(day, current) ? ' is-today' : ''}`}>
                        <div className="wk-head">
                            <b>{weekdayShort(day)}</b>
                            <span className="num">{day.getDate()}</span>
                        </div>
                        {allDay.map((event) => (
                            <button
                                key={event.id}
                                className="wk-ad"
                                style={personStyle(color(event))}
                                onClick={() => openEventSheet(event)}
                            >
                                {event.title}
                            </button>
                        ))}
                        {timed.slice(0, max).map((event) => (
                            <button
                                key={event.id}
                                className={`wk-ev${event.end <= current ? ' is-past' : ''}`}
                                style={personStyle(color(event))}
                                onClick={() => openEventSheet(event)}
                            >
                                <span className="wk-t">{time(event.start, false)}</span>
                                <span className="wk-n">{event.title}</span>
                            </button>
                        ))}
                        {hidden > 0 && (
                            <button className="wk-more" onClick={() => onDay(day)}>
                                +{hidden} more
                            </button>
                        )}
                        {!timed.length && !allDay.length && (
                            <div className="wk-free serif">
                                <i>Free</i>
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

// ------------------------------------------------------------ month (dots only)

function MonthView({
    events,
    first,
    color,
    onDay,
}: {
    events: ScheduledEvent[];
    first: Date;
    color: (event: ScheduledEvent) => Household['family'];
    onDay: (day: Date) => void;
}) {
    const current = now();
    const monthStart = new Date(first.getFullYear(), first.getMonth(), 1);
    const gridStart = addDays(monthStart, -((monthStart.getDay() + 6) % 7)); // weeks start on Monday

    return (
        <div className="month">
            <div className="mo-dow">
                {DAYS_OF_WEEK.map((name) => (
                    <span key={name} className="label">
                        {name}
                    </span>
                ))}
            </div>
            <div className="mo-grid">
                {Array.from({ length: 42 }, (_, index) => {
                    const day = addDays(gridStart, index);
                    const dayEvents = allDayOn(events, day).concat(timedOn(events, day));
                    const classes = [
                        'mo-cell',
                        day.getMonth() !== monthStart.getMonth() && 'is-out',
                        isSameDay(day, current) && 'is-today',
                    ];
                    return (
                        <button key={index} className={classes.filter(Boolean).join(' ')} onClick={() => onDay(day)}>
                            <span className="num">{day.getDate()}</span>
                            <span className="mo-dots">
                                {dayEvents.slice(0, 5).map((event) => (
                                    <i key={event.id} style={personStyle(color(event))} />
                                ))}
                                {dayEvents.length > 5 && <em>+{dayEvents.length - 5}</em>}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

// ------------------------------------------------------------ sheets

function MoreSheet({ events }: { events: ScheduledEvent[] }) {
    const household = useHousehold();

    return (
        <div className="sheet-pad">
            <div className="label">Overlapping</div>
            <h2 className="serif sheet-h">{events.length} more events</h2>
            <div className="more-list">
                {events.map((event) => (
                    <button
                        key={event.id}
                        className="more-row"
                        style={personStyle(eventColor(event, household))}
                        onClick={() => openEventSheet(event)}
                    >
                        <i />
                        <b>{event.title}</b>
                        <span>{timeRange(event.start, event.end)}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}

const IDEAS = ['Soccer', 'Playdate', 'Dentist', 'Dinner out', 'Swim', 'Birthday party'];
const TIMES = [
    ['08:00', '8 AM'],
    ['12:00', 'Noon'],
    ['15:30', '3:30 PM'],
    ['16:30', '4:30 PM'],
    ['18:00', '6 PM'],
    ['19:30', '7:30 PM'],
] as const;
const LENGTHS = [
    [30, '30m'],
    [60, '1h'],
    [120, '2h'],
] as const;

function AddSheet({ onAdd }: { onAdd: (draft: Draft) => void }) {
    const household = useHousehold();
    const [today] = useState(() => now());
    const [title, setTitle] = useState('');
    const [people, setPeople] = useState<PersonId[]>([]);
    const [dayOffset, setDayOffset] = useState(0);
    const [startTime, setStartTime] = useState('15:30');
    const [minutes, setMinutes] = useState(60);
    const everyone = household.members.map((member) => member.id);
    const allSelected = people.length === everyone.length;

    function toggle(id: PersonId) {
        setPeople(people.includes(id) ? people.filter((other) => other !== id) : people.concat(id));
    }

    function submit() {
        const [hours, mins] = startTime.split(':').map(Number);
        const start = addDays(dayStart(today), dayOffset);
        start.setHours(hours, mins);
        closeSheet();
        onAdd({
            title: title.trim() || 'New event',
            people: people.length ? people : everyone.slice(0, 1),
            start,
            end: new Date(start.getTime() + minutes * 60000),
        });
    }

    return (
        <div className="sheet-pad add">
            <div className="label">New event</div>
            <input
                className="big-input serif"
                placeholder="What’s happening?"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
            />
            <div className="chips">
                {IDEAS.map((idea) => (
                    <button key={idea} className="chip chip--ghost" onClick={() => setTitle(idea)}>
                        {idea}
                    </button>
                ))}
            </div>
            <div className="label">Who</div>
            <div className="add-who">
                {household.members.map((member) => (
                    <button
                        key={member.id}
                        className={`who-btn${people.includes(member.id) ? ' is-on' : ''}`}
                        style={personStyle(member)}
                        onClick={() => toggle(member.id)}
                    >
                        <Avatar person={member} size={56} />
                        <span>{member.name}</span>
                    </button>
                ))}
                <button
                    className={`who-btn${allSelected ? ' is-on' : ''}`}
                    style={personStyle(household.family)}
                    onClick={() => setPeople(allSelected ? [] : everyone)}
                >
                    <Avatar person={household.family} size={56} />
                    <span>Everyone</span>
                </button>
            </div>
            <div className="add-row">
                <div>
                    <div className="label">When</div>
                    <div className="chips">
                        {[0, 1, 2, 3, 4].map((offset) => {
                            const day = addDays(today, offset);
                            return (
                                <button
                                    key={offset}
                                    className={`chip${dayOffset === offset ? ' is-on' : ''}`}
                                    onClick={() => setDayOffset(offset)}
                                >
                                    {offset < 2 ? relativeDay(day) : `${weekdayShort(day)} ${day.getDate()}`}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
            <div className="add-row">
                <div>
                    <div className="label">Time</div>
                    <div className="chips">
                        {TIMES.map(([value, label]) => (
                            <button
                                key={value}
                                className={`chip${startTime === value ? ' is-on' : ''}`}
                                onClick={() => setStartTime(value)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
                <div>
                    <div className="label">Length</div>
                    <div className="chips">
                        {LENGTHS.map(([value, label]) => (
                            <button
                                key={value}
                                className={`chip${minutes === value ? ' is-on' : ''}`}
                                onClick={() => setMinutes(value)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
            <div className="sheet-actions">
                <button className="btn btn--ghost" onClick={closeSheet}>
                    Cancel
                </button>
                <button className="btn btn--solid" onClick={submit}>
                    Add to calendar
                </button>
            </div>
        </div>
    );
}

/** Undo for an added event: the newest event the server added with the same title and start. */
function removeAdded(events: CalendarEvent[], added: CalendarEvent): void {
    const start = Date.parse(added.start);
    const match = events
        .filter((event) => /^a\d+$/.test(event.id) && event.title === added.title && Date.parse(event.start) === start)
        .sort((a, b) => Number(b.id.slice(1)) - Number(a.id.slice(1)))[0];
    if (!match) return;

    save('delete', `/events/${match.id}`, 'calendar', {
        optimistic: (props) => ({
            calendar: { ...props.calendar, events: props.calendar.events.filter((event) => event.id !== match.id) },
        }),
    });
}
