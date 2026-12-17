import type { CSSProperties } from 'react';

import { personStyle } from '@/lib/household';
import type { Person } from '@/types/dashboard';

export default function Avatar({ person, size = 48 }: { person: Person; size?: number }) {
    const style: CSSProperties = {
        ...personStyle(person),
        width: size,
        height: size,
        fontSize: Math.round(size * 0.46),
    };

    return (
        <span className="avatar" style={style}>
            {person.id === 'family' ? '★' : person.name[0]}
        </span>
    );
}
