import { garageBanner, leakAlert, packageBanner, ringDoorbell } from '@/lib/alerts';
import { now, setDemoTime, useMinute } from '@/lib/clock';
import { time } from '@/lib/format';
import type { CalendarMode } from '@/lib/schedule';
import { demo, setMode } from '@/lib/shell';
import { useStore } from '@/lib/store';
import type { Camera } from '@/types/dashboard';

import Icon from './Icon';

const TIMES = [
    { label: '7:10 AM', hour: 7, minute: 10 },
    { label: '3:18 PM', hour: 15, minute: 18 },
    { label: '7:45 PM', hour: 19, minute: 45 },
    { label: '11:40 PM', hour: 23, minute: 40 },
];

const CALENDAR_MODES: { mode: CalendarMode; label: string }[] = [
    { mode: 'normal', label: 'Normal day' },
    { mode: 'empty', label: 'Empty day' },
    { mode: 'busy', label: 'Overloaded' },
];

/** The hidden demo controls: hold the rail clock, or press D. */
export default function DemoDrawer({ doorCamera }: { doorCamera?: Camera }) {
    useMinute();
    const state = useStore(demo);
    const close = () => demo.set({ ...demo.get(), drawerOpen: false });

    return (
        <div
            className={`demo${state.drawerOpen ? ' is-open' : ''}`}
            onClick={(event) => event.target === event.currentTarget && close()}
        >
            {state.drawerOpen && (
                <div className="demo-panel">
                    <div className="demo-head">
                        <div>
                            <div className="label label--light">Prototype</div>
                            <h2 className="serif">Demo controls</h2>
                        </div>
                        <button className="demo-x" onClick={close}>
                            <Icon name="x" size={28} />
                        </button>
                    </div>
                    <div className="demo-sec">
                        <div className="label label--light">Time of day · now {time(now())}</div>
                        <div className="demo-grid">
                            {TIMES.map((entry) => (
                                <button key={entry.label} onClick={() => setDemoTime(entry)}>
                                    {entry.label}
                                </button>
                            ))}
                            <button onClick={() => setDemoTime(null)}>Real time</button>
                        </div>
                    </div>
                    <div className="demo-sec">
                        <div className="label label--light">Modes</div>
                        <div className="demo-grid">
                            <button
                                onClick={() => {
                                    close();
                                    setMode('ambient');
                                }}
                            >
                                Ambient
                            </button>
                            <button
                                onClick={() => {
                                    close();
                                    setMode('night');
                                }}
                            >
                                Night
                            </button>
                            <button onClick={() => demo.set({ ...state, fastIdle: !state.fastIdle })}>
                                {state.fastIdle ? 'Idle: fast ✓' : 'Idle: fast'}
                            </button>
                        </div>
                    </div>
                    <div className="demo-sec">
                        <div className="label label--light">Alerts</div>
                        <div className="demo-grid">
                            {doorCamera && (
                                <button
                                    onClick={() => {
                                        close();
                                        ringDoorbell(doorCamera);
                                    }}
                                >
                                    Doorbell
                                </button>
                            )}
                            <button
                                onClick={() => {
                                    close();
                                    leakAlert();
                                }}
                            >
                                Water leak
                            </button>
                            <button
                                onClick={() => {
                                    close();
                                    garageBanner();
                                }}
                            >
                                Garage open
                            </button>
                            {doorCamera && (
                                <button
                                    onClick={() => {
                                        close();
                                        packageBanner(doorCamera);
                                    }}
                                >
                                    Package
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="demo-sec">
                        <div className="label label--light">Calendar data</div>
                        <div className="demo-grid">
                            {CALENDAR_MODES.map((entry) => (
                                <button
                                    key={entry.mode}
                                    className={state.calendar === entry.mode ? 'is-on' : ''}
                                    onClick={() => demo.set({ ...state, calendar: entry.mode })}
                                >
                                    {entry.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <p className="demo-note">
                        Keyboard: <b>D</b> demo · <b>A</b> ambient · <b>N</b> night · <b>1–7</b> views
                    </p>
                </div>
            )}
        </div>
    );
}
