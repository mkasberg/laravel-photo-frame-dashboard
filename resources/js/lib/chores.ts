import type { Routine } from '@/types/dashboard';

/** The routine that covers the current hour (the last one late at night). */
export function currentRoutine(routines: Routine[], hour: number): Routine {
    return (
        routines.find((routine) => hour >= routine.fromHour && hour < routine.toHour) ?? routines[routines.length - 1]
    );
}
