import { openingSince, openingTitle, SENSOR_ICONS } from '@/lib/home';
import type { Sensor } from '@/types/dashboard';

import Icon from './Icon';

/** The red strip along the bottom of the photo frame and the night clock while a door is left open after dark. */
export default function DoorStrip({ open, dark }: { open: Sensor[]; dark: boolean }) {
    const since = openingSince(open);

    return (
        <div className="door-strip" role="alert">
            <Icon name={SENSOR_ICONS[open[0].kind]} size={52} />
            <b>{openingTitle(open)}</b>
            <span>{[dark && 'It’s dark out', since].filter(Boolean).join(' · ')}</span>
        </div>
    );
}
