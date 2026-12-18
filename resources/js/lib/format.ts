import { now } from './clock';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

export function dayStart(date: Date): Date {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    return start;
}

export function addDays(date: Date, days: number): Date {
    const shifted = new Date(date);
    shifted.setDate(shifted.getDate() + days);
    return shifted;
}

export function isSameDay(a: Date, b: Date): boolean {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** 10 PM to 5:30 AM. */
export function isNight(): boolean {
    const current = now();
    const minutes = current.getHours() * 60 + current.getMinutes();
    return minutes >= 22 * 60 || minutes < 5 * 60 + 30;
}

/** 6 to 9 AM and 4 to 6 PM, when the family wants the dashboard more than the photos. */
export function isBusy(): boolean {
    const hours = now().getHours();
    return (hours >= 6 && hours < 9) || (hours >= 16 && hours < 18);
}

/** "3:45 PM", or "3:45" with `withPeriod` false. */
export function time(date: Date, withPeriod = true): string {
    const minutes = date.getMinutes();
    const text = `${date.getHours() % 12 || 12}:${minutes < 10 ? '0' : ''}${minutes}`;
    return withPeriod ? `${text} ${period(date)}` : text;
}

/** "4 PM", "3:45 PM". */
export function hour(date: Date): string {
    const minutes = date.getMinutes();
    const suffix = minutes ? `:${minutes < 10 ? '0' : ''}${minutes}` : '';
    return `${date.getHours() % 12 || 12}${suffix} ${period(date)}`;
}

export function period(date: Date): 'AM' | 'PM' {
    return date.getHours() >= 12 ? 'PM' : 'AM';
}

/** "3:45 – 4:30 PM", repeating the period only when it changes. */
export function timeRange(start: Date, end: Date): string {
    const samePeriod = period(start) === period(end);
    return `${samePeriod ? time(start, false) : time(start)} – ${time(end)}`;
}

export function weekday(date: Date): string {
    return DAYS[date.getDay()];
}

export function weekdayShort(date: Date): string {
    return DAYS[date.getDay()].slice(0, 3);
}

export function month(date: Date): string {
    return MONTHS[date.getMonth()];
}

export function monthShort(date: Date): string {
    return MONTHS_SHORT[date.getMonth()];
}

/** "Sun, Dec 20". */
export function shortDate(date: Date): string {
    return `${weekdayShort(date)}, ${monthShort(date)} ${date.getDate()}`;
}

/** "45 min", "1 hr 20 min". */
export function minutes(total: number): string {
    const rounded = Math.max(0, Math.round(total));
    if (rounded < 60) return `${rounded} min`;
    const hours = Math.floor(rounded / 60);
    const rest = rounded % 60;
    return `${hours} hr${rest ? ` ${rest} min` : ''}`;
}

/** "Today", "Tomorrow", "Yesterday", or the weekday. */
export function relativeDay(date: Date): string {
    const diff = Math.round((dayStart(date).getTime() - dayStart(now()).getTime()) / 864e5);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    return weekday(date);
}
