import { createContext, useContext, type CSSProperties } from 'react';

import type { Household, Person, PersonId } from '@/types/dashboard';

export const HouseholdContext = createContext<Household>({
    members: [],
    family: {
        id: 'family',
        name: 'Family',
        color: '#111111',
        rgb: '17 17 17',
        ink: '#FFFFFF',
        age: null,
        home: true,
        status: '',
        etaMinutes: null,
    },
});

export function useHousehold(): Household {
    return useContext(HouseholdContext);
}

/** The member with `id`; "family", "any" and unknown ids fall back to the family. */
export function personIn(household: Household, id: PersonId): Person {
    return household.members.find((member) => member.id === id) ?? household.family;
}

export function usePerson(id: PersonId): Person {
    return personIn(useHousehold(), id);
}

/** The CSS variables that colour an element for a person (`--c`, `--c-rgb`, `--c-ink`). */
export function personStyle(person: Person): CSSProperties {
    return { '--c': person.color, '--c-rgb': person.rgb, '--c-ink': person.ink } as CSSProperties;
}
