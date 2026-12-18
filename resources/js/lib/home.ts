import type { IconName } from '@/components/Icon';
import type { HomeControl, Sensor } from '@/types/dashboard';

import { relativeDay, time } from './format';

/** The icon for each kind of Home Assistant sensor. */
export const SENSOR_ICONS: Record<Sensor['kind'], IconName> = {
    garage: 'garage',
    door: 'door',
    lock: 'lock',
    temperature: 'thermo',
    humidity: 'drop',
    other: 'home',
};

/** Doors, garage doors and locks left open or unlocked: what the dashboard's door alerts are about. */
export function openings(homeControl: HomeControl): Sensor[] {
    if (homeControl.status !== 'online') return [];

    return homeControl.sensors.filter(
        (sensor) => sensor.alert && (sensor.kind === 'garage' || sensor.kind === 'door' || sensor.kind === 'lock'),
    );
}

/** Garage doors Home Assistant reports closed: the night clock's all-clear. */
export function closedGarages(homeControl: HomeControl): Sensor[] {
    if (homeControl.status !== 'online') return [];

    return homeControl.sensors.filter((sensor) => sensor.kind === 'garage' && sensor.value === 'Closed');
}

export function isDark(homeControl: HomeControl): boolean {
    return homeControl.status === 'online' && homeControl.dark;
}

/** "Garage is open", or "Garage open · Front door unlocked" for several. */
export function openingTitle(open: Sensor[]): string {
    if (open.length === 1) return `${open[0].name} is ${open[0].value.toLowerCase()}`;

    return open.map((sensor) => `${sensor.name} ${sensor.value.toLowerCase()}`).join(' · ');
}

/** "Open since 8:14 PM", or "Since Tuesday 8:14 PM" for several, from the earliest. */
export function openingSince(open: Sensor[]): string | null {
    const times = open.flatMap((sensor) => (sensor.since ? [new Date(sensor.since)] : []));
    if (!times.length) return null;
    const first = new Date(Math.min(...times.map((date) => date.getTime())));
    const day = relativeDay(first);
    const prefix = day === 'Today' ? '' : day === 'Yesterday' ? 'yesterday ' : `${day} `;
    const when = `${prefix}${time(first)}`;

    return open.length === 1 ? `${open[0].value} since ${when}` : `Since ${when}`;
}
