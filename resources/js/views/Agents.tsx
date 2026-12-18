import { router } from '@inertiajs/react';
import { memo, type CSSProperties } from 'react';

import Icon from '@/components/Icon';
import { now, useMinute } from '@/lib/clock';
import type { Agent } from '@/types/dashboard';

type Meter = Agent['meters'][number];

const HOT_PERCENT = 85;

/** Agents: AI plan usage limits at a glance. Display only. */
export default memo(function Agents({ agents }: { agents: Agent[] }) {
    const checked = agents.map((agent) => agent.checkedAt).filter((at): at is string => at !== null);
    const latest = checked.length ? Math.max(...checked.map((at) => new Date(at).getTime())) : null;

    return (
        <div className="agents">
            <header className="ag-top">
                <div>
                    <div className="label">AI plans · usage limits</div>
                    <h1 className="serif">Agents</h1>
                </div>
                <div className="ag-sync">
                    {latest !== null && <CheckedLabel at={latest} />}
                    <button
                        className="icon-btn"
                        aria-label="Refresh"
                        onClick={() => router.reload({ only: ['agents'] })}
                    >
                        <Icon name="undo" size={26} />
                    </button>
                </div>
            </header>
            <div className="ag-grid">
                {agents.map((agent) => (
                    <AgentCard key={agent.id} agent={agent} />
                ))}
            </div>
        </div>
    );
});

function CheckedLabel({ at, prefix = 'Checked' }: { at: number; prefix?: string }) {
    useMinute();
    return <span className="label">{`${prefix} ${ago(at)}`}</span>;
}

function colorOf(agent: Agent): CSSProperties {
    return { '--c': agent.color, '--c-rgb': agent.rgb } as CSSProperties;
}

const AgentCard = memo(function AgentCard({ agent }: { agent: Agent }) {
    const hot = agent.meters.find((meter) => meter.usedPercent >= HOT_PERCENT);
    const quiet = agent.meters.length === 0;
    const classes = ['ag-card', quiet ? 'ag-card--quiet' : '', agent.stale ? 'is-stale' : ''].filter(Boolean);

    return (
        <section className={classes.join(' ')} style={colorOf(agent)}>
            <header className="ag-head">
                <div className="ag-id">
                    <i className="ag-swatch" />
                    <b>{agent.name}</b>
                    <span className="ag-plan">{agent.plan}</span>
                </div>
            </header>
            {agent.problem ? (
                <div className="ag-incident">
                    <Icon name="bolt" size={16} />
                    <span>
                        {agent.problem}
                        {agent.stale && agent.checkedAt && (
                            <>
                                {' · '}
                                <CheckedLabel at={new Date(agent.checkedAt).getTime()} prefix="showing usage from" />
                            </>
                        )}
                    </span>
                </div>
            ) : (
                hot && (
                    <div className="ag-incident ag-incident--hot">
                        <Icon name="clock" size={16} />
                        Near the {hot.label.split(' · ')[0].toLowerCase()} limit
                    </div>
                )
            )}
            {agent.meters.map((meter) => (
                <MeterRow key={meter.label} meter={meter} />
            ))}
            {agent.breakdown.length > 0 && <Breakdown agent={agent} />}
            {agent.note && <p className="ag-note">{agent.note}</p>}
            {quiet && !agent.note && !agent.problem && <p className="ag-note">No usage to show yet.</p>}
        </section>
    );
});

// Re-renders each minute so the countdown and the pace marker keep moving.
function MeterRow({ meter }: { meter: Meter }) {
    useMinute();
    const left =
        meter.resetsAt === null ? null : Math.max(0, (new Date(meter.resetsAt).getTime() - now().getTime()) / 60000);
    const pace = left === null ? null : Math.min(100, Math.max(0, Math.round((1 - left / meter.windowMinutes) * 100)));
    const diff = pace === null ? 0 : meter.usedPercent - pace;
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
                {pace !== null && <em style={{ left: `${pace}%` }} title="Even pace" />}
            </div>
            <div className="ag-meter-foot">
                {left === null ? (
                    <span>Starts with the next message</span>
                ) : (
                    <span>
                        Resets in <b>{formatLeft(left)}</b>
                    </span>
                )}
                {pace !== null && <span className={`ag-pace${diff >= 3 ? ' is-over' : ''}`}>{paceText}</span>}
            </div>
        </div>
    );
}

function Breakdown({ agent }: { agent: Agent }) {
    return (
        <div className="ag-split">
            <span className="ag-label">This week by surface</span>
            <div className="ag-split-bar">
                {agent.breakdown.map((share, index) => (
                    <i key={share.label} style={{ flexGrow: share.percent, opacity: shade(index) }} />
                ))}
            </div>
            <div className="ag-split-legend">
                {agent.breakdown.map((share, index) => (
                    <span key={share.label}>
                        <i style={{ opacity: shade(index) }} />
                        {share.label} <b className="num">{share.percent}%</b>
                    </span>
                ))}
            </div>
        </div>
    );
}

/** Fades each smaller share of the agent's colour a little more. */
function shade(index: number): number {
    return Math.max(0.25, 1 - index * 0.3);
}

function ago(at: number): string {
    const minutes = Math.round((now().getTime() - at) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    return `${Math.round(minutes / 60)}h ago`;
}

function formatLeft(minutes: number): string {
    const total = Math.round(minutes);
    if (total < 60) return `${total}m`;
    if (total < 1440) return `${Math.floor(total / 60)}h ${total % 60}m`;
    return `${Math.floor(total / 1440)}d ${Math.floor((total % 1440) / 60)}h`;
}
