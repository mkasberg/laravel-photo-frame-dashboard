import type { CalendarEvent, Household, Person, PersonId } from '@/types/dashboard';

import { now } from './clock';
import { addDays, dayStart, isSameDay } from './format';
import { personIn } from './household';

export type ScheduledEvent = Omit<CalendarEvent, 'start' | 'end'> & { start: Date; end: Date };

export type CalendarMode = 'normal' | 'empty' | 'busy';

/** The events to show: the demo can hide today's events or pile extra ones on. */
export function scheduleFor(events: CalendarEvent[], extras: CalendarEvent[], mode: CalendarMode): ScheduledEvent[] {
    const parsed = (mode === 'busy' ? events.concat(extras) : events).map(parseEvent);
    if (mode !== 'empty') return parsed;

    const today = now();
    return parsed.filter((event) => event.allDay || !isSameDay(event.start, today));
}

export function parseEvent(event: CalendarEvent): ScheduledEvent {
    return { ...event, start: new Date(event.start), end: new Date(event.end) };
}

export function timedOn(events: ScheduledEvent[], day: Date, person?: PersonId): ScheduledEvent[] {
    const start = dayStart(day);
    const end = addDays(start, 1);

    return events
        .filter((event) => !event.allDay && overlaps(event, start, end) && (!person || event.people.includes(person)))
        .sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
}

export function allDayOn(events: ScheduledEvent[], day: Date, person?: PersonId): ScheduledEvent[] {
    const start = dayStart(day);
    const end = addDays(start, 1);

    return events.filter(
        (event) => event.allDay && overlaps(event, start, end) && (!person || event.people.includes(person)),
    );
}

export function leaveBy(event: ScheduledEvent): Date {
    return event.travelMinutes ? new Date(event.start.getTime() - event.travelMinutes * 60000) : event.start;
}

/** The next thing someone needs to act on: today's earliest upcoming "leave by". */
export function nextEvent(events: ScheduledEvent[]): ScheduledEvent | null {
    const current = now();
    const upcoming = timedOn(events, current).filter((event) => event.start > current);
    upcoming.sort((a, b) => leaveBy(a).getTime() - leaveBy(b).getTime());

    return upcoming[0] ?? null;
}

export function isFamilyEvent(event: ScheduledEvent, household: Household): boolean {
    return event.people.length >= household.members.length;
}

export function eventColor(event: ScheduledEvent, household: Household): Person {
    return isFamilyEvent(event, household) ? household.family : personIn(household, event.people[0]);
}

function overlaps(event: ScheduledEvent, start: Date, end: Date): boolean {
    return event.start < end && event.end > start;
}
