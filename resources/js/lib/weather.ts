import type { Condition, Forecast, Weather } from '@/types/dashboard';

import { now } from './clock';
import { hour } from './format';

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
        high: forecast.high,
        low: forecast.low,
        summary,
        advice,
    };
}

export type HourlyWeather = { hour: number; temperature: number; condition: Condition; wet: boolean; label: string };

/** The next `count` hours, starting with now. */
export function hourlyWeather(forecast: Forecast, count: number): HourlyWeather[] {
    const start = now().getHours();

    return Array.from({ length: count }, (_, offset) => {
        const at = (start + offset) % 24;
        const entry = forecast.hourly[at];
        return {
            hour: at,
            temperature: entry.temperature,
            condition: entry.condition,
            wet: entry.precipitationChance >= 50,
            label: offset === 0 ? 'Now' : `${at % 12 || 12}${at >= 12 ? 'p' : 'a'}`,
        };
    });
}
