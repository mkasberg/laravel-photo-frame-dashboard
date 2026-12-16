import { useSecond } from './clock';
import { openSheet, toast } from './shell';
import { createStore } from './store';
import { save } from './visit';
import type { Camera, Device, GarageDoor, HomeControl } from '@/types/dashboard';

/** The fields the server lets a request change on a device (PATCH /devices/{id}). */
export type DeviceChanges = { on?: boolean; level?: number; position?: number; locked?: boolean; door?: GarageDoor };

const GARAGE_TRAVEL_MS = 4000;

/** The latest home state, mirrored from page props so sheets opened from a view stay live. */
export const homeStore = createStore<HomeControl | null>(null);
/** Devices with a request in flight. */
export const pendingStore = createStore<ReadonlySet<string>>(new Set());
/** The scene the house is currently "in" until someone adjusts a device by hand. */
export const activeScene = createStore<string | null>(null);

export function applyChanges(device: Device, changes: DeviceChanges): Device {
    switch (device.kind) {
        case 'light':
            return { ...device, on: changes.on ?? device.on, level: changes.level ?? device.level };
        case 'blind':
            return { ...device, position: changes.position ?? device.position };
        case 'lock':
            return { ...device, locked: changes.locked ?? device.locked };
        case 'garage':
            return { ...device, door: changes.door ?? device.door };
    }
}

/** What it takes to put a device back as it is now. */
export function stateOf(device: Device): DeviceChanges {
    switch (device.kind) {
        case 'light':
            return { on: device.on, level: device.level };
        case 'blind':
            return { position: device.position };
        case 'lock':
            return { locked: device.locked };
        case 'garage':
            return { door: device.door };
    }
}

export function withDevices(home: HomeControl, changes: Record<string, DeviceChanges>): HomeControl {
    return {
        ...home,
        devices: home.devices.map((device) =>
            device.id in changes ? applyChanges(device, changes[device.id]) : device,
        ),
    };
}

function setPending(ids: string[], pending: boolean) {
    const next = new Set(pendingStore.get());
    ids.forEach((id) => (pending ? next.add(id) : next.delete(id)));
    pendingStore.set(next);
}

/** Changes one device at once; the screen rolls back (and toasts) if it can't be reached. */
export function updateDevice(id: string, changes: DeviceChanges): void {
    activeScene.set(null);
    setPending([id], true);
    save('patch', `/devices/${id}`, 'homeControl', {
        data: changes,
        optimistic: (props) => ({ homeControl: withDevices(props.homeControl, { [id]: changes }) }),
        onFinish: () => setPending([id], false),
    });
}

/** Changes several devices in one request. */
export function updateDevices(changes: Record<string, DeviceChanges>): void {
    const ids = Object.keys(changes);
    if (!ids.length) return;
    setPending(ids, true);
    save('patch', '/device-states', 'homeControl', {
        data: { devices: ids.map((id) => ({ id, ...changes[id] })) },
        optimistic: (props) => ({ homeControl: withDevices(props.homeControl, changes) }),
        onFinish: () => setPending(ids, false),
    });
}

/** The door travels for a few seconds, then settles. */
export function moveGarage(id: string, opening: boolean): void {
    updateDevice(id, { door: opening ? 'opening' : 'closing' });
    setTimeout(() => {
        updateDevice(id, { door: opening ? 'open' : 'closed' });
        toast(`Garage ${opening ? 'open' : 'closed'}`, { icon: 'garage', ms: 2500 });
    }, GARAGE_TRAVEL_MS);
}

/** Camera snapshots refresh every 20 s; this is how stale the one on screen is. */
export function CamAge() {
    return <>{(useSecond() % 20) + 1}s ago</>;
}

export function openCameraSheet(camera: Camera) {
    openSheet(
        <div className="cam-big">
            <img src={camera.snapshotUrl} alt="" />
            <div className="cam-big-bar">
                <span className="tk-live">
                    <i />
                    {camera.name}
                </span>
                <span className="label label--light">
                    Snapshot · <CamAge />
                </span>
            </div>
        </div>,
        { className: 'sheet--cam' },
    );
}
