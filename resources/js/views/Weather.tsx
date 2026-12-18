import { memo, type ReactNode } from 'react';

import Note from '@/components/Note';
import WeatherIcon from '@/components/WeatherIcon';
import { useHour } from '@/lib/clock';
import { monthShort, weekday, weekdayShort } from '@/lib/format';
import {
    clockTime,
    comparedWithToday,
    currentWeather,
    hourlyWeather,
    nextSun,
    precipitation,
    windAndSun,
} from '@/lib/weather';
import type { Forecast, ForecastDay, Weather as WeatherProp } from '@/types/dashboard';

/** Weather: now, today and tomorrow, the next 24 hours, and the week ahead. Never scrolls. */
export default memo(function Weather({ weather }: { weather: WeatherProp }) {
    if (weather.status === 'unconfigured') {
        return (
            <Note icon="cloud" title="Weather isn’t set up">
                Set <b>WEATHER_LATITUDE</b> and <b>WEATHER_LONGITUDE</b> on the server to see the forecast.
            </Note>
        );
    }
    if (weather.status === 'unreachable') {
        return (
            <Note icon="cloud" title="Can’t reach the forecast">
                It will be back as soon as Open-Meteo answers. Checking again every minute and a half.
            </Note>
        );
    }

    return <WeatherForecast forecast={weather} />;
});

function WeatherForecast({ forecast }: { forecast: Forecast }) {
    useHour();
    const current = currentWeather(forecast);
    const [today, tomorrow] = forecast.daily;
    const sun = nextSun(forecast);

    return (
        <div className="weather">
            <section className="w-top">
                <div className="w-col w-now">
                    <div className="label">Now</div>
                    <div className="w-now-row">
                        <WeatherIcon condition={current.condition} size={70} />
                        <span className="w-now-temp num">{current.temperature}°</span>
                        <span className="w-now-meta">
                            <b>{current.label}</b>
                            <span>Feels like {forecast.feelsLike}°</span>
                        </span>
                    </div>
                    <div className="w-say serif">
                        <i>{current.summary}.</i> {current.advice}.
                    </div>
                </div>
                <DayColumn title="Today" day={today}>
                    <div className="w-line">{precipitation(forecast, 0)}</div>
                    <div className="w-line w-line--soft">{windAndSun(today)}</div>
                    {today.sunset && (
                        <div className="w-say w-say--small serif">
                            <i>Sunset at {clockTime(today.sunset)}.</i>
                        </div>
                    )}
                </DayColumn>
                <DayColumn title="Tomorrow" day={tomorrow}>
                    <div className="w-line">{precipitation(forecast, 1)}</div>
                    <div className="w-line w-line--soft">{windAndSun(tomorrow)}</div>
                    <div className="w-say w-say--small serif">
                        <i>{comparedWithToday(forecast)}.</i>
                    </div>
                </DayColumn>
            </section>
            <section className="w-hours">
                <div className="w-head">
                    <span className="label">Next 24 hours</span>
                    <span className="w-legend">
                        Shaded hours are night
                        {sun.sunset && ` · Sunset ${sun.sunset}`}
                        {sun.sunrise && ` · Sunrise ${sun.sunrise}`}
                    </span>
                </div>
                <div className="w-strip">
                    {hourlyWeather(forecast, 24).map((entry) => (
                        <div key={entry.index} className={`w-hr${entry.daylight ? '' : ' is-night'}`}>
                            <span className="w-hr-l">{entry.label}</span>
                            <WeatherIcon condition={entry.condition} size={26} />
                            <b className="num">{entry.temperature}°</b>
                            <span className="w-hr-rain">
                                {entry.precipitationChance >= 20 && <small>{entry.precipitationChance}%</small>}
                                <i style={{ height: Math.round(entry.precipitationChance * 0.44) }} />
                            </span>
                        </div>
                    ))}
                </div>
            </section>
            <Week days={forecast.daily} />
        </div>
    );
}

function DayColumn({ title, day, children }: { title: string; day: ForecastDay; children: ReactNode }) {
    return (
        <div className="w-col w-day">
            <div className="label">
                {title} · {weekdayOf(day, true)}
            </div>
            <div className="w-day-row">
                <WeatherIcon condition={day.condition} size={50} />
                <span className="w-day-high num">{day.high}°</span>
                <span className="w-day-low num">{day.low}°</span>
            </div>
            {children}
        </div>
    );
}

/** One column a day, each with its high and low on a bar scaled to the whole week. */
function Week({ days }: { days: ForecastDay[] }) {
    const lowest = Math.min(...days.map((day) => day.low));
    const highest = Math.max(...days.map((day) => day.high));
    const spread = Math.max(1, highest - lowest);
    const span = (day: ForecastDay) => ({
        top: `${((highest - day.high) / spread) * 100}%`,
        height: `${((day.high - day.low) / spread) * 100}%`,
    });

    return (
        <section className="w-week">
            <div className="label">Next 7 days</div>
            <div className="w-days">
                {days.map((day, index) => (
                    <div key={day.date} className={`w-wd${index === 0 ? ' is-today' : ''}`}>
                        <b className="w-wd-name">{weekdayOf(day, false)}</b>
                        <span className="w-wd-date">{index === 0 ? 'Today' : dateOf(day)}</span>
                        <WeatherIcon condition={day.condition} size={34} />
                        <span className="w-wd-rain">
                            {day.precipitationChance >= 20 ? `${day.precipitationChance}%` : ''}
                        </span>
                        <div className="w-wd-range">
                            <span className="w-wd-bar">
                                <i style={span(day)} />
                            </span>
                            <span className="w-wd-temps" style={span(day)}>
                                <b className="num">{day.high}°</b>
                                <span className="num">{day.low}°</span>
                            </span>
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
}

function localDate(day: ForecastDay): Date {
    const [year, month, date] = day.date.split('-').map(Number);
    return new Date(year, month - 1, date);
}

function weekdayOf(day: ForecastDay, long: boolean): string {
    const date = localDate(day);
    return long ? weekday(date) : weekdayShort(date);
}

function dateOf(day: ForecastDay): string {
    const date = localDate(day);
    return `${monthShort(date)} ${date.getDate()}`;
}
