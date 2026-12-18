import type { Condition } from '@/types/dashboard';

import Icon from './Icon';

/** A condition's icon in its colour: yellow sun, blue rain. */
export default function WeatherIcon({ condition, size }: { condition: Condition; size: number }) {
    return <Icon name={condition} size={size} className={`wx wx--${condition}`} />;
}
