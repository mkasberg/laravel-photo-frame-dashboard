import { useState } from 'react';

import Icon from '@/components/Icon';

import { now } from './clock';
import { time } from './format';
import { useHold } from './hold';
import { closeTakeover, openTakeover, toast } from './shell';

/** Critical takeover for the laundry-room leak sensor. */
export function leakAlert(): void {
    openTakeover(<Leak at={time(now())} />);
}

function Leak({ at }: { at: string }) {
    const [closed, setClosed] = useState(false);
    const { holding, handlers } = useHold(1200, {
        done: () => setClosed(true),
        cancel: () => toast('Keep holding to shut off the water main', { ms: 2000, icon: 'drop' }),
    });

    function acknowledge() {
        closeTakeover();
        toast('Leak acknowledged by the kitchen display', { icon: 'check' });
    }

    return (
        <div className="takeover takeover--alarm is-open">
            <div className="tk-alarm">
                <div className="tk-alarm-icon">
                    <Icon name="drop" size={88} />
                </div>
                <div className="label label--light">Critical alert · {at}</div>
                <h1 className="tk-huge">Water leak</h1>
                <p className="tk-sub">Laundry room sensor detected water on the floor.</p>
                <div className="tk-actions">
                    <button
                        className={`tk-btn tk-btn--hold tk-btn--light${closed ? ' is-on' : ''}${holding ? ' is-holding' : ''}`}
                        {...handlers}
                    >
                        <Icon name="drop" size={30} />
                        <span>{closed ? 'Water main closed' : 'Hold to shut off water'}</span>
                    </button>
                    <button className="tk-btn tk-btn--solid tk-btn--light" onClick={acknowledge}>
                        <Icon name="check" size={30} />
                        <span>Acknowledge</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
