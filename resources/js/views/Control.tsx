import { memo, type ReactNode } from 'react';

import Icon from '@/components/Icon';
import { SENSOR_ICONS } from '@/lib/home';
import { save } from '@/lib/visit';
import type { HomeControl, Sensor, Thermostat } from '@/types/dashboard';

const SETPOINT_STEP = 1;

const MODE_NAMES: Record<string, string> = {
    heat: 'Heat',
    cool: 'Cool',
    heat_cool: 'Auto',
    auto: 'Auto',
    dry: 'Dry',
    fan_only: 'Fan',
    off: 'Off',
};

const ACTION_NAMES: Record<string, string> = {
    heating: 'Heating',
    preheating: 'Heating',
    cooling: 'Cooling',
    drying: 'Drying',
    fan: 'Fan',
    defrosting: 'Defrosting',
    idle: 'Idle',
    off: 'Off',
};

/** Home control: the thermostat and a few sensors, from Home Assistant. */
export default memo(function Control({ homeControl }: { homeControl: HomeControl }) {
    if (homeControl.status === 'unconfigured') {
        return (
            <Note title="Home Assistant isn’t connected">
                Set <b>HOME_ASSISTANT_URL</b> and <b>HOME_ASSISTANT_TOKEN</b> on the server to show the thermostat and
                sensors here.
            </Note>
        );
    }
    if (homeControl.status === 'unreachable') {
        return (
            <Note title="Can’t reach Home Assistant">
                The thermostat and sensors will be back as soon as it answers. Checking again every minute and a half.
            </Note>
        );
    }

    const { thermostat, sensors } = homeControl;
    if (!thermostat && !sensors.length) {
        return (
            <Note title="Nothing to show yet">
                Choose the entities with <b>HOME_ASSISTANT_THERMOSTAT</b> and <b>HOME_ASSISTANT_SENSORS</b>.
            </Note>
        );
    }

    return (
        <div className="hc">
            {thermostat && (
                <section className="hc-climate">
                    <ThermostatCard thermostat={thermostat} />
                </section>
            )}
            {sensors.length > 0 && (
                <section className="hc-side">
                    <div className="label">Around the house</div>
                    <div className="hc-sensors">
                        {sensors.map((sensor) => (
                            <SensorTile key={sensor.id} sensor={sensor} />
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
});

function Note({ title, children }: { title: string; children: ReactNode }) {
    return (
        <div className="hc-note">
            <Icon name="home" size={56} />
            <h2 className="serif">{title}</h2>
            <p>{children}</p>
        </div>
    );
}

function SensorTile({ sensor }: { sensor: Sensor }) {
    return (
        <div className={`tile${sensor.alert ? ' is-warn' : ''}`}>
            <span className="tile-icon">
                <Icon name={SENSOR_ICONS[sensor.kind]} size={28} />
            </span>
            <span className="tile-name">{sensor.name}</span>
            <span className="tile-state">{sensor.value}</span>
        </div>
    );
}

// ---------------------------------------------------------------- thermostat

function ThermostatCard({ thermostat }: { thermostat: Thermostat }) {
    const { setpoint, low, high, min, max } = thermostat;
    const range = setpoint === null && low !== null && high !== null ? { low, high } : null;
    const adjustable = thermostat.available && (setpoint !== null || range !== null);
    const action = thermostat.action ? (ACTION_NAMES[thermostat.action] ?? thermostat.action) : null;
    const modes = [...thermostat.modes].sort((a, b) => Number(a === 'off') - Number(b === 'off'));

    function nudge(step: number) {
        if (setpoint !== null) {
            const next = Math.max(min, Math.min(max, Math.round(setpoint + step)));
            if (next !== setpoint) updateClimate({ setpoint: next }, (state) => ({ ...state, setpoint: next }));
        } else if (range) {
            const next = { low: Math.round(range.low + step), high: Math.round(range.high + step) };
            if (next.low >= min && next.high <= max) updateClimate(next, (state) => ({ ...state, ...next }));
        }
    }

    return (
        <>
            <div className="label label--light">Climate · {thermostat.name}</div>
            <div className="th-body">
                <div className="th-main">
                    <button
                        className="th-btn"
                        aria-label="Cooler"
                        disabled={!adjustable}
                        onClick={() => nudge(-SETPOINT_STEP)}
                    >
                        <Icon name="minus" size={44} />
                    </button>
                    <div className={`th-set${range ? ' th-set--range' : ''}`}>
                        <span className="num">{target(thermostat, range)}</span>
                        <small>{adjustable ? (range ? 'Keep between' : 'Set to') : '\u00a0'}</small>
                    </div>
                    <button
                        className="th-btn"
                        aria-label="Warmer"
                        disabled={!adjustable}
                        onClick={() => nudge(SETPOINT_STEP)}
                    >
                        <Icon name="plus" size={44} />
                    </button>
                </div>
                <div className="th-now">
                    <span>
                        <b className="num">
                            {thermostat.current === null ? '–' : `${Math.round(thermostat.current)}°`}
                        </b>{' '}
                        inside
                    </span>
                    {action && <span className={`th-verb th-verb--${action.toLowerCase()}`}>{action}</span>}
                    <span>
                        <b className="num">
                            {thermostat.humidity === null ? '–' : `${Math.round(thermostat.humidity)}%`}
                        </b>{' '}
                        humidity
                    </span>
                </div>
            </div>
            {thermostat.available && modes.length > 0 && (
                <div className="seg seg--dark">
                    {modes.map((mode) => (
                        <button
                            key={mode}
                            className={thermostat.mode === mode ? 'is-on' : ''}
                            onClick={() =>
                                thermostat.mode !== mode && updateClimate({ mode }, (state) => ({ ...state, mode }))
                            }
                        >
                            {MODE_NAMES[mode] ?? mode}
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}

function target(thermostat: Thermostat, range: { low: number; high: number } | null): string {
    if (!thermostat.available) return 'Unavailable';
    if (range) return `${degrees(range.low)}–${degrees(range.high)}°`;
    if (thermostat.setpoint !== null) return `${degrees(thermostat.setpoint)}°`;
    return thermostat.mode === 'off' ? 'Off' : '–';
}

function degrees(value: number): string {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function updateClimate(
    data: { setpoint?: number; low?: number; high?: number; mode?: string },
    apply: (thermostat: Thermostat) => Thermostat,
) {
    save('patch', '/climate', 'homeControl', {
        data,
        optimistic: (props) => {
            const home = props.homeControl;
            if (home.status !== 'online' || !home.thermostat) return;
            return { homeControl: { ...home, thermostat: apply(home.thermostat) } };
        },
    });
}
