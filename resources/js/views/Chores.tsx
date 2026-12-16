import { memo, useEffect, useRef, useState } from 'react';

import Avatar from '@/components/Avatar';
import Icon from '@/components/Icon';
import Ring from '@/components/Ring';
import { currentRoutine } from '@/lib/chores';
import { now, useHour } from '@/lib/clock';
import { personIn, personStyle, useHousehold } from '@/lib/household';
import { closeSheet, openSheet, toast } from '@/lib/shell';
import { save } from '@/lib/visit';
import type { Chore, ChoreBoard, Household, PersonId, Routine } from '@/types/dashboard';

const CHECK_DELAY = 350;
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Chores: one lane per person plus "Anyone", scoped to a time-of-day routine. */
export default memo(function Chores({ chores }: { chores: ChoreBoard }) {
    const household = useHousehold();
    const hour = useHour();
    const [pick, setPick] = useState<{ id: string; hour: number } | null>(null);
    const [checking, setChecking] = useState<Set<number>>(new Set());
    const timers = useRef(new Set<number>());

    useEffect(() => {
        const pending = timers.current;
        return () => pending.forEach((timer) => clearTimeout(timer));
    }, []);

    const automatic = currentRoutine(chores.routines, hour);
    const routine = (pick?.hour === hour && chores.routines.find((entry) => entry.id === pick.id)) || automatic;
    const inRoutine = chores.items.filter((chore) => chore.routine === routine.id);
    const done = inRoutine.filter((chore) => chore.done).length;
    const lanes = household.members.map((person) => person.id).concat('any');

    function setPending(id: number, pending: boolean) {
        setChecking((previous) => {
            const next = new Set(previous);
            if (pending) next.add(id);
            else next.delete(id);
            return next;
        });
    }

    function complete(chore: Chore, by?: PersonId) {
        setPending(chore.id, true);
        const timer = window.setTimeout(() => {
            timers.current.delete(timer);
            setPending(chore.id, false);
            submit(chore, by);
        }, CHECK_DELAY);
        timers.current.add(timer);
    }

    function submit(chore: Chore, by?: PersonId) {
        const earner = earnerOf(chore.assignee, by ?? null, chores.stars);
        const routineDone = inRoutine.every((entry) => entry.done || entry.id === chore.id);

        save('post', `/chores/${chore.id}/completion`, 'chores', {
            data: { by },
            optimistic: (props) => ({ chores: withDone(props.chores, chore.id, by ?? null) }),
        });

        if (routineDone) {
            toast(
                <>
                    <b>{routine.name} routine complete!</b> Everyone crushed it.
                </>,
                { icon: 'star', ms: 5000 },
            );
            return;
        }

        toast(
            <>
                <b>{chore.title}</b> done
                {earner && chore.stars ? ` · +${chore.stars}★ ${personIn(household, earner).name}` : ''}
            </>,
            { icon: 'check', undo: () => undoCompletion(chore.id) },
        );
    }

    function tap(chore: Chore) {
        if (checking.has(chore.id)) return;
        if (chore.done) return undoCompletion(chore.id);
        if (chore.assignee === 'any') return openSheet(<WhoDidIt chore={chore} onPick={(by) => complete(chore, by)} />);
        complete(chore);
    }

    return (
        <div className="tasks">
            <header className="t-head">
                <div className="t-title">
                    <div className="label">
                        {routine.id === automatic.id ? 'Right now · ' : ''}
                        {routine.range}
                    </div>
                    <h1 className="serif">{routine.name}</h1>
                </div>
                <div className="seg">
                    {chores.routines.map((entry) => (
                        <button
                            key={entry.id}
                            className={entry.id === routine.id ? 'is-on' : ''}
                            onClick={() => setPick({ id: entry.id, hour })}
                        >
                            {entry.name}
                        </button>
                    ))}
                </div>
                <div className="t-progress">
                    <span className="num">
                        {done}
                        <small>/{inRoutine.length}</small>
                    </span>
                    <div className="t-bar">
                        <i style={{ width: `${inRoutine.length ? (done / inRoutine.length) * 100 : 0}%` }} />
                    </div>
                    <span className="label">done</span>
                </div>
            </header>
            <div className="ch-lanes">
                {lanes.map((id) => (
                    <Lane
                        key={id}
                        id={id}
                        household={household}
                        routine={routine}
                        items={chores.items}
                        stars={chores.stars[id]}
                        week={chores.week[id]}
                        checking={checking}
                        onTap={tap}
                    />
                ))}
            </div>
        </div>
    );
});

function undoCompletion(id: number) {
    save('delete', `/chores/${id}/completion`, 'chores', {
        optimistic: (props) => ({ chores: withUndone(props.chores, id) }),
    });
}

/** Who gets a chore's stars; mirrors the server: the assignee, else whoever did it, if they keep a tally. */
function earnerOf(assignee: PersonId, doneBy: PersonId | null, stars: Record<PersonId, number>): PersonId | null {
    return [assignee, doneBy].find((id): id is PersonId => id !== null && id in stars) ?? null;
}

function withDone(board: ChoreBoard, id: number, by: PersonId | null): ChoreBoard {
    const chore = board.items.find((entry) => entry.id === id);
    if (!chore || chore.done) return board;
    const earner = earnerOf(chore.assignee, by, board.stars);

    return {
        ...board,
        items: board.items.map((entry) => (entry.id === id ? { ...entry, done: true, doneBy: by } : entry)),
        stars: earner ? { ...board.stars, [earner]: board.stars[earner] + chore.stars } : board.stars,
    };
}

function withUndone(board: ChoreBoard, id: number): ChoreBoard {
    const chore = board.items.find((entry) => entry.id === id);
    if (!chore || !chore.done) return board;
    const earner = earnerOf(chore.assignee, chore.doneBy, board.stars);

    return {
        ...board,
        items: board.items.map((entry) => (entry.id === id ? { ...entry, done: false, doneBy: null } : entry)),
        stars: earner ? { ...board.stars, [earner]: Math.max(0, board.stars[earner] - chore.stars) } : board.stars,
    };
}

type LaneProps = {
    id: PersonId;
    household: Household;
    routine: Routine;
    items: Chore[];
    stars: number | undefined;
    week: boolean[] | undefined;
    checking: Set<number>;
    onTap: (chore: Chore) => void;
};

const Lane = memo(function Lane({ id, household, routine, items, stars, week, checking, onTap }: LaneProps) {
    const person = personIn(household, id);
    const list = items
        .filter((chore) => chore.routine === routine.id && chore.assignee === id)
        .sort((a, b) => Number(a.done) - Number(b.done) || Number(b.overdue) - Number(a.overdue));
    const done = list.filter((chore) => chore.done).length;
    const complete = list.length > 0 && done === list.length;

    return (
        <section className={`ch-lane${complete ? ' is-complete' : ''}`} data-lane={id} style={personStyle(person)}>
            <header className="ch-head">
                <Avatar person={person} size={42} />
                <div>
                    <b>{id === 'any' ? 'Anyone' : person.name}</b>
                    {stars !== undefined ? (
                        <span className="ch-stars">
                            <Icon name="star" size={18} className="i--fill" />
                            <span className="num">{stars}</span>
                        </span>
                    ) : (
                        <span className="ch-sub">
                            {id === 'any' ? 'Up for grabs' : list.length ? `${done} of ${list.length}` : 'Nothing'}
                        </span>
                    )}
                </div>
                <div className="ch-ring">
                    <Ring done={done} total={list.length || 1} size={46} />
                    <span className="num">{complete ? '✓' : list.length ? `${done}/${list.length}` : '–'}</span>
                </div>
            </header>
            <div className="ch-list">
                {list.length ? (
                    list.map((chore) => (
                        <Row
                            key={chore.id}
                            chore={chore}
                            household={household}
                            checking={checking.has(chore.id)}
                            onTap={onTap}
                        />
                    ))
                ) : (
                    <div className="ch-none serif">
                        <i>Nothing this {routine.id === 'after' ? 'afternoon' : routine.id}</i>
                    </div>
                )}
                {complete && (
                    <div className="ch-alldone serif">
                        All done<i>!</i>
                    </div>
                )}
            </div>
            {week && <WeekGrid week={week} />}
        </section>
    );
});

const Row = memo(function Row({
    chore,
    household,
    checking,
    onTap,
}: {
    chore: Chore;
    household: Household;
    checking: boolean;
    onTap: (chore: Chore) => void;
}) {
    const late = chore.overdue && !chore.done;
    const doneBy = chore.doneBy ? personIn(household, chore.doneBy).name : null;
    const className = `ch${chore.done ? ' is-done' : ''}${checking ? ' is-checking' : ''}${late ? ' is-overdue' : ''}`;

    return (
        <button className={className} onClick={() => onTap(chore)}>
            <span className="ch-emoji">
                {chore.emoji}
                <span className="ch-check">
                    <svg viewBox="0 0 24 24" width="30" height="30">
                        <path d="M5 12.5l4.5 4.5L19 7" />
                    </svg>
                </span>
            </span>
            <span className="ch-text">
                <b>{chore.title}</b>
                {late ? (
                    <small className="ch-late">Overdue</small>
                ) : chore.stars ? (
                    <small>
                        <Icon name="star" size={14} className="i--fill" />
                        {chore.stars}
                        {doneBy && ` · ${doneBy}`}
                    </small>
                ) : (
                    doneBy && <small>by {doneBy}</small>
                )}
            </span>
        </button>
    );
});

function WeekGrid({ week }: { week: boolean[] }) {
    const today = (now().getDay() + 6) % 7;
    useHour();

    return (
        <div className="ch-week">
            <div className="label">This week</div>
            <div className="ch-week-row">
                {WEEKDAYS.map((letter, index) => (
                    <span
                        key={index}
                        className={
                            index > today
                                ? 'is-future'
                                : index === today
                                  ? 'is-today'
                                  : week[index]
                                    ? 'is-hit'
                                    : 'is-miss'
                        }
                    >
                        <i />
                        {letter}
                    </span>
                ))}
            </div>
        </div>
    );
}

// Chores anyone may do ask who did it, so the stars go to the right kid.
function WhoDidIt({ chore, onPick }: { chore: Chore; onPick: (by: PersonId) => void }) {
    const household = useHousehold();

    return (
        <div className="sheet-pad">
            <div className="label">
                {chore.emoji} {chore.title}
            </div>
            <h2 className="serif sheet-h">Who did it?</h2>
            <div className="add-who add-who--big">
                {household.members.map((person) => (
                    <button
                        key={person.id}
                        className="who-btn"
                        style={personStyle(person)}
                        onClick={() => {
                            closeSheet();
                            onPick(person.id);
                        }}
                    >
                        <Avatar person={person} size={88} />
                        <span>{person.name}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}
