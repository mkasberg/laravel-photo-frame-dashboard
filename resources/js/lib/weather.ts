import type { Condition, Forecast, ForecastDay, Weather } from '@/types/dashboard';

import { now } from './clock';
import { hour, time } from './format';

const LABELS: Record<Condition, string> = {
    sun: 'Sunny',
    moon: 'Clear',
    partly: 'Partly cloudy',
    cloud: 'Overcast',
    rain: 'Rain',
    snow: 'Snow',
};

/** Below this (°F), dry weather still calls for a jacket. */
const COOL = 54;

export type CurrentWeather = {
    temperature: number;
    condition: Condition;
    label: string;
    high: number;
    low: number;
    summary: string;
    advice: string;
};

/** Why there's no forecast to show, or null when there is one. */
export function weatherTrouble(weather: Weather): string | null {
    if (weather.status === 'unconfigured') return 'Weather isn’t set up';
    if (weather.status === 'unreachable') return 'Can’t reach the forecast';
    return null;
}

/** The weather right now, with a one-line summary and advice. */
export function currentWeather(forecast: Forecast): CurrentWeather {
    const current = now();
    const at = current.getHours();
    const hours = forecast.hourly;
    const wet = (index: number) => (hours[index]?.precipitationChance ?? 0) >= 50;
    const clock = (index: number) => hour(new Date(2000, 0, 1, index));

    let rainAt = -1;
    for (let index = at; index < 24; index++) {
        if (wet(index)) {
            rainAt = index;
            break;
        }
    }

    let summary: string;
    let advice: string;
    const snow = rainAt > -1 && hours[rainAt].condition === 'snow';
    const falling = snow ? 'Snow' : 'Rain';
    if (rainAt === at) {
        let stop = at;
        while (stop < 24 && wet(stop)) stop++;
        summary = `${falling} until ${clock(stop)}`;
        advice = snow ? 'Boots and a warm coat' : 'Umbrella weather';
    } else if (rainAt > -1) {
        summary = `${falling} from ${clock(rainAt)}`;
        advice = snow ? 'Grab a warm coat' : 'Grab a rain jacket';
    } else {
        const cool = hours[at].temperature < COOL;
        summary = cool ? 'Clear and cool' : 'Dry all day';
        advice = cool ? 'Jacket weather' : 'Light layers';
    }

    return {
        temperature: hours[at].temperature,
        condition: hours[at].condition,
        label: LABELS[hours[at].condition],
        high: forecast.daily[0].high,
        low: forecast.daily[0].low,
        summary,
        advice,
    };
}

export type HourlyWeather = {
    /** Hours from today's midnight, so tomorrow's run 24–47. */
    index: number;
    temperature: number;
    condition: Condition;
    precipitationChance: number;
    daylight: boolean;
    label: string;
};

/** The next `count` hours (at most 24), starting with now. */
export function hourlyWeather(forecast: Forecast, count: number): HourlyWeather[] {
    const start = now().getHours();

    return Array.from({ length: count }, (_, offset) => {
        const index = start + offset;
        const entry = forecast.hourly[index];
        const at = index % 24;
        return {
            index,
            temperature: entry.temperature,
            condition: entry.condition,
            precipitationChance: entry.precipitationChance,
            daylight: entry.daylight,
            label: offset === 0 ? 'Now' : `${at % 12 || 12}${at >= 12 ? 'p' : 'a'}`,
        };
    });
}

/** What falls on day `day` (0 today, 1 tomorrow), and when: "Rain 4 – 8 PM · 90% · 0.62 in". */
export function precipitation(forecast: Forecast, day: 0 | 1): string {
    const { precipitationChance: chance, precipitationInches: inches } = forecast.daily[day];
    const hours = forecast.hourly.slice(day * 24, day * 24 + 24);
    const wet = hours.map((entry) => entry.precipitationChance >= 50);
    const first = wet.indexOf(true);
    const amount = inches >= 0.01 ? ` · ${inches.toFixed(2)} in` : '';

    if (first === -1) return chance >= 20 ? `${chance}% chance of rain${amount}` : 'Dry all day';

    const last = wet.lastIndexOf(true) + 1;
    const falling = hours.slice(first, last).some((entry) => entry.condition === 'snow') ? 'Snow' : 'Rain';
    const clock = (at: number) => hour(new Date(2000, 0, 1, at));
    // "4 – 8 PM", repeating the period only when it changes.
    const from = first < 12 === last < 12 && last < 24 ? String(first % 12 || 12) : clock(first);
    return `${falling} ${from} – ${clock(last)} · ${chance}%${amount}`;
}

/** "Wind NE 14 mph, gusts 23 · UV 4". */
export function windAndSun(day: ForecastDay): string {
    return `Wind ${day.windFrom} ${day.windMph} mph, gusts ${day.gustMph} · UV ${day.uvIndex}`;
}

/** "9° warmer than today", comparing tomorrow's high with today's. */
export function comparedWithToday(forecast: Forecast): string {
    const change = forecast.daily[1].high - forecast.daily[0].high;
    if (change >= 3) return `${change}° warmer than today`;
    if (change <= -3) return `${-change}° cooler than today`;
    return 'About the same as today';
}

/** The next sunrise and sunset, like "8:27 PM", from today's and tomorrow's. */
export function nextSun(forecast: Forecast): { sunrise: string | null; sunset: string | null } {
    const current = now();
    const minutes = current.getHours() * 60 + current.getMinutes();
    const next = (today: string | null, tomorrow: string | null) => {
        const upcoming = today && clockMinutes(today) > minutes ? today : tomorrow;
        return upcoming && clockTime(upcoming);
    };
    const [today, tomorrow] = forecast.daily;

    return { sunrise: next(today.sunrise, tomorrow.sunrise), sunset: next(today.sunset, tomorrow.sunset) };
}

/** "20:27" as "8:27 PM". */
export function clockTime(clock: string): string {
    return time(new Date(2000, 0, 1, 0, clockMinutes(clock)));
}

function clockMinutes(clock: string): number {
    const [hours, minutes] = clock.split(':').map(Number);
    return hours * 60 + minutes;
}
