import { timeRange, month, relativeDay, time } from '@/lib/format';
import { personIn, personStyle, useHousehold } from '@/lib/household';
import { eventColor, isFamilyEvent, leaveBy, type ScheduledEvent } from '@/lib/schedule';
import { openSheet } from '@/lib/shell';

import Avatar from './Avatar';
import Icon from './Icon';

export function openEventSheet(event: ScheduledEvent): void {
    openSheet(<EventSheet event={event} />, { className: 'sheet--event' });
}

function EventSheet({ event }: { event: ScheduledEvent }) {
    const household = useHousehold();
    const people = isFamilyEvent(event, household)
        ? household.members
        : event.people.map((id) => personIn(household, id));

    return (
        <div className="evs" style={personStyle(eventColor(event, household))}>
            <div className="evs-band">
                <div className="label label--on">
                    {relativeDay(event.start)} · {month(event.start)} {event.start.getDate()}
                </div>
                <h2 className="serif">{event.title}</h2>
                <div className="evs-time num">{event.allDay ? 'All day' : timeRange(event.start, event.end)}</div>
            </div>
            <div className="evs-body">
                {event.travelMinutes ? (
                    <div className="evs-row evs-leave">
                        <Icon name="car" size={28} />
                        <div>
                            <b>Leave by {time(leaveBy(event))}</b>
                            <span>{event.travelMinutes} min drive in current traffic</span>
                        </div>
                    </div>
                ) : null}
                {event.location && (
                    <div className="evs-row">
                        <Icon name="pin" size={28} />
                        <div>
                            <b>{event.location}</b>
                            <span>Tap to send directions to phone</span>
                        </div>
                    </div>
                )}
                <div className="evs-row">
                    <Icon name="person" size={28} />
                    <div className="evs-people">
                        {people.map((person) => (
                            <span key={person.id} className="chip" style={personStyle(person)}>
                                <Avatar person={person} size={32} />
                                {person.name}
                            </span>
                        ))}
                    </div>
                </div>
                {event.notes && <div className="evs-notes serif">“{event.notes}”</div>}
            </div>
        </div>
    );
}
