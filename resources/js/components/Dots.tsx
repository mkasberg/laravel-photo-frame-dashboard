import { personIn, personStyle, useHousehold } from '@/lib/household';
import type { PersonId } from '@/types/dashboard';

export default function Dots({ people, size }: { people: PersonId[]; size?: number }) {
    const household = useHousehold();

    return (
        <span className="dots">
            {people.map((id) => (
                <i
                    key={id}
                    style={{ ...personStyle(personIn(household, id)), ...(size ? { width: size, height: size } : {}) }}
                />
            ))}
        </span>
    );
}
