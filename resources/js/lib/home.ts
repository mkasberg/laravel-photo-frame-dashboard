import type { IconName } from '@/components/Icon';
import type { Sensor } from '@/types/dashboard';

/** The icon for each kind of Home Assistant sensor. */
export const SENSOR_ICONS: Record<Sensor['kind'], IconName> = {
    garage: 'garage',
    door: 'door',
    temperature: 'thermo',
    humidity: 'drop',
    other: 'home',
};
