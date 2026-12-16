import { useEffect, useState } from 'react';

import Icon from '@/components/Icon';
import type { Camera } from '@/types/dashboard';

import { now } from './clock';
import { time } from './format';
import { useHold } from './hold';
import { moveGarage, openCameraSheet, updateDevice } from './home';
import { closeTakeover, openTakeover, showBanner, toast } from './shell';

const DOORBELL_TIMEOUT_MS = 45000;
const PACKAGE_BANNER_MS = 9000;

/** Full-screen live view when someone rings; `lockId` is the door the unlock button opens. */
export function ringDoorbell(camera: Camera, lockId = 'e-door'): void {
    openTakeover(<Doorbell camera={camera} lockId={lockId} at={time(now())} />);
}

/** Critical takeover for the laundry-room leak sensor. */
export function leakAlert(): void {
    openTakeover(<Leak at={time(now())} />);
}

/** Banner for a garage left open, offering to close it. */
export function garageBanner(garageId = 'g-door'): void {
    updateDevice(garageId, { door: 'open' });
    showBanner({
        icon: 'garage',
        title: 'Garage open for 15 min',
        subtitle: 'No one is in the garage · Wes is 12 min away',
        action: 'Close garage',
        dismiss: 'Leave open',
        onAction: () => moveGarage(garageId, false),
    });
}

/** Banner for a delivery, with a shortcut to the porch camera. */
export function packageBanner(camera: Camera): void {
    showBanner({
        tone: 'ink',
        icon: 'box',
        title: 'Package delivered',
        subtitle: `Front porch · ${time(now())}`,
        action: 'View camera',
        dismiss: 'OK',
        ms: PACKAGE_BANNER_MS,
        onAction: () => openCameraSheet(camera),
    });
}

function Doorbell({ camera, lockId, at }: { camera: Camera; lockId: string; at: string }) {
    const [talking, setTalking] = useState(false);
    const [unlocked, setUnlocked] = useState(false);
    const { holding, handlers } = useHold(1000, {
        done: () => {
            updateDevice(lockId, { locked: false });
            setUnlocked(true);
            toast('Front door unlocked · relocks in 2 min', { icon: 'unlock' });
        },
        cancel: () => toast('Keep holding to unlock', { ms: 2000, icon: 'lock' }),
    });

    useEffect(() => {
        const timer = setTimeout(closeTakeover, DOORBELL_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, []);

    return (
        <div className="takeover takeover--door is-open">
            <div className="tk-cam">
                <img src={camera.snapshotUrl} alt="" />
                <span className="tk-live">
                    <i />
                    LIVE · {camera.name}
                </span>
            </div>
            <div className="tk-door">
                <div className="label label--light">
                    <Icon name="bell" size={20} /> Doorbell · {at}
                </div>
                <h1 className="serif tk-title">
                    Someone’s at
                    <br />
                    the front door
                </h1>
                <div className="tk-actions">
                    <button className={`tk-btn${talking ? ' is-on' : ''}`} onClick={() => setTalking(!talking)}>
                        <Icon name="mic" size={30} />
                        <span>{talking ? 'Talking…' : 'Talk'}</span>
                    </button>
                    <button
                        className={`tk-btn tk-btn--hold${unlocked ? ' is-on' : ''}${holding ? ' is-holding' : ''}`}
                        {...handlers}
                    >
                        <Icon name="unlock" size={30} />
                        <span>{unlocked ? 'Unlocked' : 'Hold to unlock'}</span>
                    </button>
                    <button className="tk-btn tk-btn--solid" onClick={closeTakeover}>
                        <Icon name="x" size={30} />
                        <span>Dismiss</span>
                    </button>
                </div>
            </div>
        </div>
    );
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
