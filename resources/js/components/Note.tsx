import type { ReactNode } from 'react';

import Icon, { type IconName } from './Icon';

/** A whole screen's calm message, for when its data isn't there: not set up, or out of reach. */
export default function Note({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
    return (
        <div className="note">
            <Icon name={icon} size={56} />
            <h2 className="serif">{title}</h2>
            <p>{children}</p>
        </div>
    );
}
