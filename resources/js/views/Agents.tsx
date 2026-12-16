import { router } from '@inertiajs/react';
import { memo, useState, type CSSProperties } from 'react';

import Icon from '@/components/Icon';
import { now, useHour, useMinute } from '@/lib/clock';
import { addDays, weekdayShort } from '@/lib/format';
import type { Agent } from '@/types/dashboard';

type Meter = Agent['meters'][number];

const HOT_PERCENT = 85;

/** Agents: AI plan usage at a glance. Display only. */
export default memo(function Agents({ agents }: { agents: Agent[] }) {
    const [syncedAt, setSyncedAt] = useState(() => Date.now());

    function refresh() {
        setSyncedAt(Date.now());
        router.reload({ only: ['agents'] });
    }

    return (
        <div className="agents">
            <header className="ag-top">
                <div>
                    <div className="label">AI plans · usage limits</div>
                    <h1 className="serif">Agents</h1>
                </div>
                <div className="ag-sync">
                    <SyncedLabel syncedAt={syncedAt} />
                    <button className="icon-btn" aria-label="Refresh" onClick={refresh}>
                        <Icon name="undo" size={26} />
                    </button>
                </div>
            </header>
            <div className="ag-grid">
                {agents.map((agent) => (
                    <AgentCard key={agent.id} agent={agent} />
                ))}
                <Summary agents={agents} />
            </div>
        </div>
    );
});

function SyncedLabel({ syncedAt }: { syncedAt: number }) {
    useMinute();
    const minutesAgo = Math.round((Date.now() - syncedAt) / 60000);

    return <span className="label">{minutesAgo < 1 ? 'Updated just now' : `Updated ${minutesAgo} min ago`}</span>;
}

function colorOf(agent: Agent): CSSProperties {
    return { '--c': agent.color, '--c-rgb': agent.rgb } as CSSProperties;
}

const AgentCard = memo(function AgentCard({ agent }: { agent: Agent }) {
    const hot = agent.meters.some((meter) => meter.usedPercent >= HOT_PERCENT);

    return (
        <section className="ag-card" style={colorOf(agent)}>
            <header className="ag-head">
                <div className="ag-id">
                    <i className="ag-swatch" />
                    <b>{agent.name}</b>
                    <span className="ag-plan">{agent.plan}</span>
                </div>
                {agent.status === 'ok' ? (
                    <span className="ag-status">
                        <i />
                        Operational
                    </span>
                ) : (
                    <span className="ag-status is-warn">
                        <i />
                        Degraded
                    </span>
                )}
            </header>
            {agent.incident ? (
                <div className="ag-incident">
                    <Icon name="bolt" size={16} />
                    {agent.incident}
                </div>
            ) : (
                hot && (
                    <div className="ag-incident ag-incident--hot">
                        <Icon name="clock" size={16} />
                        Near the session limit
                    </div>
                )
            )}
            {agent.meters.map((meter) => (
                <MeterRow key={meter.label} meter={meter} />
            ))}
            <footer className="ag-foot">
                <div>
                    <span className="num">{formatTokens(agent.tokensToday)}</span>
                    <small>tokens today</small>
                </div>
                <div>
                    <span className="num">{agent.costToday ? `$${agent.costToday.toFixed(2)}` : 'Incl.'}</span>
                    <small>{agent.costToday ? 'API cost' : 'in plan'}</small>
                </div>
                <Spark values={agent.week} />
            </footer>
        </section>
    );
});

// Re-renders each minute so the countdown and the pace marker keep moving.
function MeterRow({ meter }: { meter: Meter }) {
    useMinute();
    const left = Math.max(0, (new Date(meter.resetsAt).getTime() - now().getTime()) / 60000);
    const pace = Math.min(100, Math.max(0, Math.round((1 - left / meter.windowMinutes) * 100)));
    const diff = meter.usedPercent - pace;
    const paceText = Math.abs(diff) < 3 ? 'On pace' : diff > 0 ? `${diff}% over pace` : `${-diff}% under pace`;

    return (
        <div className={`ag-meter${meter.usedPercent >= HOT_PERCENT ? ' is-hot' : ''}`}>
            <div className="ag-meter-top">
                <span className="ag-label">{meter.label}</span>
                <span className="ag-pct num">
                    {meter.usedPercent}
                    <small>%</small>
                </span>
            </div>
            <div className="ag-bar">
                <i style={{ width: `${meter.usedPercent}%` }} />
                <em style={{ left: `${pace}%` }} title="Even pace" />
            </div>
            <div className="ag-meter-foot">
                <span>
                    {meter.detail ? `${meter.detail} · ` : ''}Resets in <b>{formatLeft(left)}</b>
                </span>
                <span className={`ag-pace${diff >= 3 ? ' is-over' : ''}`}>{paceText}</span>
            </div>
        </div>
    );
}

function Spark({ values }: { values: number[] }) {
    const width = 112;
    const height = 34;
    const max = Math.max(...values, 1);
    const points = values.map((value, index) => [
        (index / Math.max(values.length - 1, 1)) * width,
        height - 3 - (value / max) * (height - 6),
    ]);
    const last = points[points.length - 1] ?? [0, height];

    return (
        <svg className="ag-spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            <polyline points={points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} />
            <circle cx={last[0].toFixed(1)} cy={last[1].toFixed(1)} r={3.5} />
        </svg>
    );
}

function Summary({ agents }: { agents: Agent[] }) {
    useHour();
    const today = now();
    const days = [0, 1, 2, 3, 4, 5, 6];
    const totals = days.map((day) => agents.reduce((sum, agent) => sum + (agent.week[day] ?? 0), 0));
    const max = Math.max(...totals, 1);
    const week = totals.reduce((sum, total) => sum + total, 0);
    const cost = agents.reduce((sum, agent) => sum + agent.costToday, 0);

    return (
        <section className="ag-card ag-sum">
            <header className="ag-head">
                <div className="ag-id">
                    <b>All agents</b>
                    <span className="ag-plan">Last 7 days</span>
                </div>
            </header>
            <div className="ag-sum-stats">
                <div>
                    <span className="num">{formatTokens(week)}</span>
                    <small>tokens</small>
                </div>
                <div>
                    <span className="num">${cost.toFixed(0)}</span>
                    <small>API cost today</small>
                </div>
            </div>
            <div className="ag-chart">
                {days.map((day) => (
                    <div key={day} className={`ag-col${day === 6 ? ' is-today' : ''}`}>
                        <div className="ag-stack" style={{ height: `${(totals[day] / max) * 100}%` }}>
                            {agents.map((agent) => (
                                <i key={agent.id} style={{ ...colorOf(agent), flexGrow: agent.week[day] ?? 0 }} />
                            ))}
                        </div>
                        <span>{day === 6 ? 'Today' : weekdayShort(addDays(today, day - 6))}</span>
                    </div>
                ))}
            </div>
            <div className="ag-legend">
                {agents.map((agent) => (
                    <span key={agent.id} style={colorOf(agent)}>
                        <i />
                        {agent.name}
                    </span>
                ))}
            </div>
        </section>
    );
}

function formatLeft(minutes: number): string {
    const total = Math.round(minutes);
    if (total < 60) return `${total}m`;
    if (total < 1440) return `${Math.floor(total / 60)}h ${total % 60}m`;
    return `${Math.floor(total / 1440)}d ${Math.floor((total % 1440) / 60)}h`;
}

function formatTokens(millions: number): string {
    return millions >= 10 ? `${Math.round(millions)}M` : `${millions.toFixed(1)}M`;
}
