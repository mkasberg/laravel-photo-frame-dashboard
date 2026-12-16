import { memo, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

import Icon, { type IconName } from '@/components/Icon';
import { useHold } from '@/lib/hold';
import {
    activeScene,
    CamAge,
    homeStore,
    moveGarage,
    openCameraSheet,
    pendingStore,
    stateOf,
    updateDevice,
    updateDevices,
    withDevices,
    type DeviceChanges,
} from '@/lib/home';
import { closeSheet, openSheet, toast } from '@/lib/shell';
import { useStore } from '@/lib/store';
import { save } from '@/lib/visit';
import type { Device, GarageDoor, HomeControl, Scene } from '@/types/dashboard';

type Climate = HomeControl['climate'];
type Pulse = 'climate' | 'media' | null;

const DRAG_THRESHOLD = 10;
const SETPOINT_STEP = 0.5;
const SETPOINT_RANGE = { min: 15, max: 28 };
const MODES = [
    ['heat', 'Heat'],
    ['cool', 'Cool'],
    ['auto', 'Auto'],
    ['off', 'Off'],
] as const;

/** Home control: status summary, scenes, rooms of tiles, climate, cameras, media. */
export default memo(function Control({ homeControl }: { homeControl: HomeControl }) {
    const pending = useStore(pendingStore);
    const scene = useStore(activeScene);
    const [pulse, setPulse] = useState<Pulse>(null);

    useEffect(() => {
        homeStore.set(homeControl);
    }, [homeControl]);

    useEffect(() => {
        if (!pulse) return;
        const timer = setTimeout(() => setPulse(null), 900);
        return () => clearTimeout(timer);
    }, [pulse]);

    return (
        <div className="hc">
            <div className="hc-left">
                <Summary home={homeControl} onPulse={setPulse} />
                <div className="hc-scenes">
                    {homeControl.scenes.map((item) => (
                        <button
                            key={item.id}
                            className={`scene${scene === item.id ? ' is-on' : ''}`}
                            onClick={() => activateScene(homeControl, item)}
                        >
                            <Icon name={item.icon as IconName} size={26} />
                            <span>{item.name}</span>
                        </button>
                    ))}
                </div>
                <div className="hc-rooms">
                    {homeControl.rooms.map((room) => {
                        const devices = homeControl.devices.filter((device) => device.room === room.id);
                        const lit = devices.filter((device) => device.kind === 'light' && device.on).length;

                        return (
                            <section className="room" key={room.id}>
                                <div className="room-h">
                                    <h3 className="serif">{room.name}</h3>
                                    <span className="label">{lit ? `${lit} on` : 'All off'}</span>
                                </div>
                                <div className="tiles">
                                    {devices.map((device) => (
                                        <Tile key={device.id} device={device} pending={pending.has(device.id)} />
                                    ))}
                                </div>
                            </section>
                        );
                    })}
                </div>
            </div>
            <div className="hc-right">
                <div className={`hc-climate${pulse === 'climate' ? ' is-pulse' : ''}`}>
                    <Thermostat climate={homeControl.climate} />
                </div>
                <div className="hc-cams">
                    <div className="label">Cameras · snapshots every 20s</div>
                    <div className="cams">
                        {homeControl.cameras.slice(0, 2).map((camera) => (
                            <button className="cam" key={camera.id} onClick={() => openCameraSheet(camera)}>
                                <img src={camera.snapshotUrl} alt="" />
                                <span className="cam-name">{camera.name}</span>
                                <span className="cam-age">
                                    <CamAge />
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
                <div className={`hc-media card${pulse === 'media' ? ' is-pulse' : ''}`}>
                    <NowPlaying media={homeControl.media} />
                </div>
            </div>
        </div>
    );
});

// ---------------------------------------------------------------- summary

function Summary({ home, onPulse }: { home: HomeControl; onPulse: (target: Pulse) => void }) {
    const lights = home.devices.filter((device) => device.kind === 'light' && device.on);
    const rooms = new Set(lights.map((light) => light.room)).size;
    const unlocked = home.devices.filter((device) => device.kind === 'lock' && !device.locked);
    const garage = home.devices.find((device) => device.kind === 'garage');
    const garageOpen = garage?.kind === 'garage' && garage.door !== 'closed';
    const secure = !unlocked.length && !garageOpen;
    const { climate, media } = home;

    const insecure = [
        garageOpen && garage?.kind === 'garage' ? `Garage ${garage.door}` : null,
        ...unlocked.map((lock) => lock.name),
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <div className="hc-sum">
            <button className={`sum${lights.length ? ' sum--warm' : ''}`} onClick={() => openListSheet('lights')}>
                <span className="label">Lights</span>
                <b className="num">{lights.length}</b>
                <small>on in {rooms} rooms</small>
            </button>
            <button className={`sum${secure ? '' : ' sum--warn'}`} onClick={() => openListSheet('security')}>
                <span className="label">Security</span>
                <b className="num">{secure ? 'Locked' : unlocked.length + (garageOpen ? 1 : 0)}</b>
                <small>{secure ? 'All doors + garage' : `${insecure} open`}</small>
            </button>
            <button className="sum" onClick={() => onPulse('climate')}>
                <span className="label">Climate</span>
                <b className="num">{climate.current}°</b>
                <small>{climate.mode === 'off' ? 'System off' : `${verb(climate)} to ${climate.setpoint}°`}</small>
            </button>
            <button className="sum" onClick={() => onPulse('media')}>
                <span className="label">Media</span>
                <b className="num">{media.playing ? 'Playing' : 'Paused'}</b>
                <small>{media.room} speaker</small>
            </button>
        </div>
    );
}

function verb(climate: Climate): 'Off' | 'Heating' | 'Cooling' | 'Holding' {
    if (climate.mode === 'off') return 'Off';
    if (climate.setpoint > climate.current) return 'Heating';
    return climate.setpoint < climate.current ? 'Cooling' : 'Holding';
}

// ---------------------------------------------------------------- tiles

const Tile = memo(
    function Tile({ device, pending }: { device: Device; pending: boolean }) {
        switch (device.kind) {
            case 'light':
            case 'blind':
                return <SliderTile device={device} pending={pending} />;
            case 'lock':
                return <LockTile device={device} pending={pending} />;
            case 'garage':
                return <GarageTile device={device} pending={pending} />;
        }
    },
    (a, b) => a.pending === b.pending && sameDevice(a.device, b.device),
);

function sameDevice(a: Device, b: Device): boolean {
    return (Object.keys(a) as (keyof Device)[]).every((key) => a[key] === b[key as keyof typeof b]);
}

function Pending({ show }: { show: boolean }) {
    return show ? <i className="pend" /> : null;
}

type Slider = Extract<Device, { kind: 'light' | 'blind' }>;

function levelOf(device: Slider): number {
    if (device.kind === 'blind') return device.position;
    return device.on ? device.level : 0;
}

function SliderTile({ device, pending }: { device: Slider; pending: boolean }) {
    const [drag, setDrag] = useState<number | null>(null);
    const gesture = useRef<{ x: number; start: number; width: number; level: number; moved: boolean } | null>(null);
    const level = drag ?? levelOf(device);
    const isLight = device.kind === 'light';

    function press(event: PointerEvent<HTMLDivElement>) {
        const width = event.currentTarget.getBoundingClientRect().width;
        gesture.current = { x: event.clientX, start: levelOf(device), width, level: levelOf(device), moved: false };
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
            // Capture is a nicety; dragging still works without it.
        }
    }

    function move(event: PointerEvent) {
        const current = gesture.current;
        if (!current) return;
        const dx = event.clientX - current.x;
        if (!current.moved && Math.abs(dx) <= DRAG_THRESHOLD) return;
        current.moved = true;
        current.level = Math.max(0, Math.min(100, Math.round(current.start + (dx / current.width) * 100)));
        setDrag(current.level);
    }

    function release() {
        const current = gesture.current;
        gesture.current = null;
        if (!current) return;
        setDrag(null);

        if (current.moved) {
            if (isLight) updateDevice(device.id, current.level ? { on: true, level: current.level } : { on: false });
            else updateDevice(device.id, { position: current.level });
        } else if (isLight) {
            updateDevice(device.id, { on: !device.on, level: device.level || 100 });
        } else {
            updateDevice(device.id, { position: device.position > 0 ? 0 : 100 });
        }
    }

    function cancel() {
        gesture.current = null;
        setDrag(null);
    }

    const state = isLight
        ? level
            ? `${level}%`
            : 'Off'
        : level === 0
          ? 'Closed'
          : level === 100
            ? 'Open'
            : `${level}% open`;

    return (
        <div
            className={`tile tile--${device.kind}${level > 0 ? ' is-on' : ''}${drag !== null ? ' is-drag' : ''}`}
            style={{ '--lvl': `${level}%` } as CSSProperties}
            onPointerDown={press}
            onPointerMove={move}
            onPointerUp={release}
            onPointerCancel={cancel}
        >
            <span className="tile-fill" />
            <Pending show={pending} />
            <span className="tile-icon">
                <Icon name={isLight ? 'bulb' : 'blinds'} size={28} />
            </span>
            <span className="tile-name">{device.name}</span>
            <span className="tile-state num">{state}</span>
        </div>
    );
}

function LockTile({ device, pending }: { device: Extract<Device, { kind: 'lock' }>; pending: boolean }) {
    const lastHold = useRef(0);
    const { holding, handlers } = useHold(1000, {
        enabled: () => device.locked,
        done: () => {
            lastHold.current = Date.now();
            updateDevice(device.id, { locked: false });
            toast(
                <>
                    <b>{device.name}</b> unlocked
                </>,
                { icon: 'unlock' },
            );
        },
        cancel: () =>
            toast(
                <>
                    Hold for a second to unlock <b>{device.name}</b>
                </>,
                { icon: 'lock', ms: 2200 },
            ),
    });

    function tap() {
        if (!device.locked && Date.now() - lastHold.current > 800) updateDevice(device.id, { locked: true });
    }

    return (
        <div
            className={`tile tile--lock${device.locked ? '' : ' is-warn'}${holding ? ' is-holding' : ''}`}
            onClick={tap}
            {...handlers}
        >
            <Pending show={pending} />
            <span className="tile-icon">
                <Icon name={device.locked ? 'lock' : 'unlock'} size={28} />
            </span>
            <span className="tile-name">{device.name}</span>
            <span className="tile-state">
                {device.locked ? 'Locked' : 'Unlocked'}
                <small>{device.locked ? 'Hold to unlock' : 'Tap to lock'}</small>
            </span>
            <svg className="hold-ring" viewBox="0 0 40 40">
                <circle cx="20" cy="20" r="17" />
            </svg>
        </div>
    );
}

const DOOR_LABEL: Record<GarageDoor, string> = {
    closed: 'Closed',
    open: 'Open',
    opening: 'Opening…',
    closing: 'Closing…',
};

function GarageTile({ device, pending }: { device: Extract<Device, { kind: 'garage' }>; pending: boolean }) {
    const moving = device.door === 'opening' || device.door === 'closing';

    return (
        <div
            className={`tile tile--garage${device.door !== 'closed' ? ' is-warn' : ''}${moving ? ' is-moving' : ''}`}
            onClick={() => openGarageSheet(device)}
        >
            <Pending show={pending} />
            <span className="tile-icon">
                <Icon name="garage" size={28} />
            </span>
            <span className="tile-name">{device.name}</span>
            <span className="tile-state">{DOOR_LABEL[device.door]}</span>
        </div>
    );
}

// ---------------------------------------------------------------- garage sheet

function openGarageSheet(garage: Extract<Device, { kind: 'garage' }>) {
    const opening = garage.door === 'closed';

    openSheet(
        <div className="sheet-pad">
            <div className="label">Garage door · currently {garage.door}</div>
            <h2 className="serif sheet-h">{opening ? 'Open' : 'Close'} the garage?</h2>
            <p className="sheet-p">
                {opening
                    ? 'Make sure the driveway is clear.'
                    : 'The door will stop and reverse if anything is in the way.'}
            </p>
            <SlideConfirm
                label={`Slide to ${opening ? 'open' : 'close'} →`}
                onConfirm={() => {
                    closeSheet();
                    activeScene.set(null);
                    moveGarage(garage.id, opening);
                }}
            />
        </div>,
    );
}

const KNOB_SIZE = 88;

function SlideConfirm({ label, onConfirm }: { label: string; onConfirm: () => void }) {
    const track = useRef<HTMLDivElement>(null);
    const start = useRef<{ x: number; max: number; scale: number } | null>(null);
    const [x, setX] = useState(0);

    function press(event: PointerEvent<HTMLSpanElement>) {
        const box = track.current;
        if (!box) return;
        const scale = box.getBoundingClientRect().width / box.offsetWidth || 1;
        start.current = { x: event.clientX, max: box.offsetWidth - KNOB_SIZE, scale };
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    function move(event: PointerEvent) {
        const origin = start.current;
        if (!origin) return;
        setX(Math.max(0, Math.min(origin.max, (event.clientX - origin.x) / origin.scale)));
    }

    function release() {
        const origin = start.current;
        start.current = null;
        if (origin && x >= origin.max - 6) onConfirm();
        else setX(0);
    }

    return (
        <div className="slide-confirm" ref={track}>
            <span className="sc-label">{label}</span>
            <span className="sc-fill" style={{ width: x + 76 }} />
            <span
                className="sc-knob"
                style={{ transform: `translateX(${x}px)` }}
                onPointerDown={press}
                onPointerMove={move}
                onPointerUp={release}
                onPointerCancel={release}
            >
                <Icon name="garage" size={30} />
            </span>
        </div>
    );
}

// ---------------------------------------------------------------- lights + security sheet

function openListSheet(kind: 'lights' | 'security') {
    openSheet(<ListSheet kind={kind} />, { className: 'sheet--wide' });
}

function ListSheet({ kind }: { kind: 'lights' | 'security' }) {
    const home = useStore(homeStore);
    const pending = useStore(pendingStore);
    if (!home) return null;

    const lights = kind === 'lights';
    const list = home.devices
        .filter((device) => (lights ? device.kind === 'light' : device.kind === 'lock' || device.kind === 'garage'))
        .sort((a, b) => Number(b.kind === 'light' && b.on) - Number(a.kind === 'light' && a.on));

    return (
        <div className="sheet-pad">
            <div className="label">{lights ? 'Every light in the house' : 'Doors + garage'}</div>
            <h2 className="serif sheet-h">{lights ? 'Lights' : 'Security'}</h2>
            <div className="tiles tiles--sheet">
                {list.map((device) => (
                    <Tile key={device.id} device={device} pending={pending.has(device.id)} />
                ))}
            </div>
            <div className="sheet-actions">
                <button
                    className="btn btn--solid"
                    onClick={() => (lights ? turnEverythingOff(home) : lockAllDoors(home))}
                >
                    {lights ? 'Turn everything off' : 'Lock all doors'}
                </button>
            </div>
        </div>
    );
}

function turnEverythingOff(home: HomeControl) {
    const lit = home.devices.filter((device) => device.kind === 'light' && device.on);
    closeSheet();
    updateDevices(Object.fromEntries(lit.map((light) => [light.id, { on: false }])));
    toast(`Turned off ${lit.length} lights`, {
        icon: 'bulb',
        undo: () => updateDevices(Object.fromEntries(lit.map((light) => [light.id, { on: true }]))),
    });
}

function lockAllDoors(home: HomeControl) {
    const locks = home.devices.filter((device) => device.kind === 'lock');
    closeSheet();
    updateDevices(Object.fromEntries(locks.map((lock) => [lock.id, { locked: true }])));
    toast('All doors locked', { icon: 'lock' });
}

// ---------------------------------------------------------------- scenes

/** Mirrors the server: scenes set lights and blinds, and leaving or bedtime locks every lock. */
function sceneChanges(home: HomeControl, scene: Scene): Record<string, DeviceChanges> {
    const changes: Record<string, DeviceChanges> = {};
    const locksUp = scene.id === 'away' || scene.id === 'night';

    for (const device of home.devices) {
        const setting = scene.settings.find((entry) => entry.device === device.id);
        if (device.kind === 'blind' && setting) changes[device.id] = { position: setting.value };
        else if (device.kind === 'light' && setting) {
            changes[device.id] = setting.value > 0 ? { on: true, level: setting.value } : { on: false };
        } else if (device.kind === 'lock' && locksUp) changes[device.id] = { locked: true };
    }

    return changes;
}

function activateScene(home: HomeControl, scene: Scene) {
    const changes = sceneChanges(home, scene);
    const before = Object.fromEntries(
        home.devices.filter((device) => device.id in changes).map((device) => [device.id, stateOf(device)]),
    );
    const previous = activeScene.get();

    save('post', `/scenes/${scene.id}/activation`, 'homeControl', {
        optimistic: (props) => ({ homeControl: withDevices(props.homeControl, changes) }),
    });
    activeScene.set(scene.id);

    toast(
        <>
            <b>{scene.name}</b> scene on
        </>,
        {
            icon: scene.icon as IconName,
            undo: () => {
                updateDevices(before);
                activeScene.set(previous);
            },
        },
    );
}

// ---------------------------------------------------------------- climate

function Thermostat({ climate }: { climate: Climate }) {
    const current = verb(climate);

    function nudge(step: number) {
        const setpoint = Math.max(SETPOINT_RANGE.min, Math.min(SETPOINT_RANGE.max, climate.setpoint + step));
        updateClimate({ setpoint }, (state) => ({
            ...state,
            setpoint,
            mode: state.mode === 'off' ? 'heat' : state.mode,
        }));
    }

    return (
        <>
            <div className="label label--light">Climate · Main floor</div>
            <div className="th-main">
                <button className="th-btn" aria-label="Cooler" onClick={() => nudge(-SETPOINT_STEP)}>
                    <Icon name="minus" size={36} />
                </button>
                <div className="th-set">
                    <span className="num">{climate.setpoint.toFixed(1).replace('.0', '')}°</span>
                    <small>Set to</small>
                </div>
                <button className="th-btn" aria-label="Warmer" onClick={() => nudge(SETPOINT_STEP)}>
                    <Icon name="plus" size={36} />
                </button>
            </div>
            <div className="th-now">
                <span>
                    <b className="num">{climate.current}°</b> inside
                </span>
                <span className={`th-verb th-verb--${current.toLowerCase()}`}>{current}</span>
                <span>
                    <b className="num">{climate.humidity}%</b> humidity
                </span>
            </div>
            <div className="seg seg--dark">
                {MODES.map(([mode, name]) => (
                    <button
                        key={mode}
                        className={climate.mode === mode ? 'is-on' : ''}
                        onClick={() => updateClimate({ mode }, (state) => ({ ...state, mode }))}
                    >
                        {name}
                    </button>
                ))}
            </div>
        </>
    );
}

function updateClimate(data: { setpoint?: number; mode?: Climate['mode'] }, apply: (climate: Climate) => Climate) {
    save('patch', '/climate', 'homeControl', {
        data,
        optimistic: (props) => ({ homeControl: { ...props.homeControl, climate: apply(props.homeControl.climate) } }),
    });
}

// ---------------------------------------------------------------- media

function NowPlaying({ media }: { media: HomeControl['media'] }) {
    const [volume, setVolume] = useState<number | null>(null);

    function commitVolume() {
        if (volume === null) return;
        save('patch', '/media', 'homeControl', {
            data: { volume },
            optimistic: (props) => ({
                homeControl: { ...props.homeControl, media: { ...props.homeControl.media, volume } },
            }),
        });
        setVolume(null);
    }

    function togglePlaying() {
        const playing = !media.playing;
        save('patch', '/media', 'homeControl', {
            data: { playing },
            optimistic: (props) => ({
                homeControl: { ...props.homeControl, media: { ...props.homeControl.media, playing } },
            }),
        });
    }

    return (
        <>
            <img className="np-art" src={media.artUrl} alt="" />
            <div className="np-text">
                <span className="label">{media.room}</span>
                <b>{media.title}</b>
                <span>{media.artist}</span>
            </div>
            <button className="np-btn" aria-label="Play/Pause" onClick={togglePlaying}>
                <Icon name={media.playing ? 'pause' : 'play'} size={30} />
            </button>
            <input
                className="np-volume"
                type="range"
                min={0}
                max={100}
                aria-label="Volume"
                value={volume ?? media.volume}
                onChange={(event) => setVolume(Number(event.target.value))}
                onPointerUp={commitVolume}
                onKeyUp={commitVolume}
            />
        </>
    );
}
