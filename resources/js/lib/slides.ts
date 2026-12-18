import type { Photo, PhotoLibrary } from '@/types/dashboard';

import { now } from './clock';
import { dayStart, month } from './format';

export type Layout = 'cover' | 'pair' | 'collage' | 'polaroid';
/** `single` shows one photo at a time: landscapes cover the screen, portraits sit in a polaroid. */
export type LayoutChoice = Layout | 'auto' | 'single';

export type Slide = {
    key: number;
    layout: Layout;
    photos: Photo[];
    /** Ken Burns drift for each photo, and the polaroid's tilt; fixed per slide so re-renders don't jump. */
    drift: { dx: string; dy: string }[];
    tilt: string;
};

const NO_PHOTOS: Photo[] = [];

/** The photos to show: none unless Immich answered. Always the same empty list, so memoized slideshows stay put. */
export function libraryPhotos(library: PhotoLibrary): Photo[] {
    return library.status === 'online' && library.photos.length ? library.photos : NO_PHOTOS;
}

/** Why there are no photos to show, or null when there are. */
export function photoTrouble(library: PhotoLibrary): string | null {
    if (library.status === 'unconfigured') return 'Photos aren’t connected';
    if (library.status === 'unreachable') return 'Can’t reach the photos';
    if (!library.photos.length) return 'No favourites yet';
    return null;
}

export type PhotoMeta = { date: string; monthYear: string; kicker: string; onThisDay: boolean };

export function photoMeta(photo: Photo): PhotoMeta {
    const [year, monthNumber, day] = photo.takenOn.split('-').map(Number);
    const taken = new Date(year, monthNumber - 1, day);
    const today = now();
    const onThisDay =
        taken.getFullYear() < today.getFullYear() &&
        taken.getMonth() === today.getMonth() &&
        taken.getDate() === today.getDate();

    return {
        date: `${month(taken)} ${taken.getDate()}, ${taken.getFullYear()}`,
        monthYear: `${month(taken)} ${taken.getFullYear()}`,
        kicker: onThisDay ? `${ago(taken, today)} today` : ago(taken, today),
        onThisDay,
    };
}

/** How long ago a photo was taken, in whole years, months, weeks or days: "3 years ago", "5 months ago". */
function ago(taken: Date, today: Date): string {
    const months =
        (today.getFullYear() - taken.getFullYear()) * 12 +
        today.getMonth() -
        taken.getMonth() -
        (today.getDate() < taken.getDate() ? 1 : 0);
    if (months >= 12) return count(Math.floor(months / 12), 'year');
    if (months >= 1) return count(months, 'month');

    const days = Math.round((dayStart(today).getTime() - taken.getTime()) / 86_400_000);
    if (days >= 7) return count(Math.floor(days / 7), 'week');
    if (days >= 2) return count(days, 'day');
    return days === 1 ? 'Yesterday' : 'Today';
}

function count(amount: number, unit: string): string {
    return `${amount} ${unit}${amount === 1 ? '' : 's'} ago`;
}

/**
 * Deals photos into slides: a shuffled cycle through the library with on-this-day photos first,
 * choosing a layout that suits each photo when the layout is "auto". Portraits taken the same day pair up.
 */
export class SlidePicker {
    private queue: Photo[] = [];
    private count = 0;
    private keys = 0;

    constructor(private photos: Photo[]) {}

    setPhotos(photos: Photo[]): void {
        this.photos = photos;
    }

    next(choice: LayoutChoice): Slide | null {
        const n = this.count++;
        let first = this.take();
        if (!first) return null;

        let layout: Layout;
        if (choice === 'single') layout = first.orientation === 'portrait' ? 'polaroid' : 'cover';
        else if (choice !== 'auto') layout = choice;
        else if (first.orientation === 'portrait')
            layout = this.photos.some((photo) => photo !== first && photo.takenOn === first!.takenOn)
                ? 'pair'
                : 'polaroid';
        else layout = n % 5 === 3 ? 'collage' : n % 5 === 4 ? 'polaroid' : 'cover';

        const chosen = [first];
        if (layout === 'pair') {
            if (first.orientation !== 'portrait') {
                first = this.sibling(first, (photo) => photo.orientation === 'portrait') ?? first;
                chosen[0] = first;
            }
            const lead = first;
            const partner =
                this.sibling(
                    lead,
                    (photo) => photo !== lead && photo.orientation === 'portrait' && photo.takenOn === lead.takenOn,
                ) ?? this.sibling(lead, (photo) => photo !== lead && photo.orientation === 'portrait');
            if (partner) chosen.push(partner);
        }
        if (layout === 'collage') {
            for (let i = 0; i < 2; i++) {
                const extra = this.sibling(first, (photo) => !chosen.includes(photo));
                if (extra) chosen.push(extra);
            }
        }

        return {
            key: ++this.keys,
            layout: chosen.length < (layout === 'pair' ? 2 : layout === 'collage' ? 3 : 1) ? 'cover' : layout,
            photos: chosen,
            drift: chosen.map(() => ({
                dx: `${sign() * (1 + Math.random() * 2.5)}%`,
                dy: `${sign() * (0.5 + Math.random() * 1.5)}%`,
            })),
            tilt: (Math.random() * 5 - 2.5).toFixed(1),
        };
    }

    private take(predicate?: (photo: Photo) => boolean): Photo | null {
        if (!this.queue.length) this.refill();
        const index = this.queue.findIndex((photo) => !predicate || predicate(photo));
        return index < 0 ? null : this.queue.splice(index, 1)[0];
    }

    private sibling(first: Photo, predicate: (photo: Photo) => boolean): Photo | null {
        return this.take(predicate) ?? this.photos.find((photo) => photo !== first && predicate(photo)) ?? null;
    }

    private refill(): void {
        const cycle = [...this.photos];
        shuffle(cycle);
        const onThisDay = new Set(cycle.filter((photo) => photoMeta(photo).onThisDay));
        this.queue = cycle
            .filter((photo) => onThisDay.has(photo))
            .concat(cycle.filter((photo) => !onThisDay.has(photo)));
    }
}

function shuffle<T>(items: T[]): void {
    for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
    }
}

function sign(): number {
    return Math.random() > 0.5 ? 1 : -1;
}
