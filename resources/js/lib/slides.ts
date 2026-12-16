import type { Photo } from '@/types/dashboard';

import { now } from './clock';
import { month } from './format';

export type Layout = 'cover' | 'pair' | 'collage' | 'polaroid';
export type LayoutChoice = Layout | 'auto';

export type Slide = {
    key: number;
    layout: Layout;
    photos: Photo[];
    /** Ken Burns drift for each photo, and the polaroid's tilt; fixed per slide so re-renders don't jump. */
    drift: { dx: string; dy: string }[];
    tilt: string;
};

export type PhotoMeta = { date: string; monthYear: string; kicker: string; onThisDay: boolean; place: string };

export function photoMeta(photo: Photo): PhotoMeta {
    const [year, monthNumber, day] = photo.takenOn.split('-').map(Number);
    const taken = new Date(year, monthNumber - 1, day);
    const today = now();
    const years = today.getFullYear() - taken.getFullYear();
    const onThisDay = taken.getMonth() === today.getMonth() && taken.getDate() === today.getDate();
    const plural = years === 1 ? 'year' : 'years';
    const kicker = onThisDay ? `${years} ${plural} ago today` : years > 0 ? `${years} ${plural} ago` : 'This year';

    return {
        date: `${month(taken)} ${taken.getDate()}, ${taken.getFullYear()}`,
        monthYear: `${month(taken)} ${taken.getFullYear()}`,
        kicker,
        onThisDay,
        place: photo.place,
    };
}

/**
 * Deals photos into slides: a shuffled cycle through the library with on-this-day photos first and
 * favourites twice, choosing a layout that suits each photo when the layout is "auto".
 */
export class SlidePicker {
    private queue: Photo[] = [];
    private count = 0;
    private keys = 0;

    constructor(
        private photos: Photo[],
        private favorites: Set<string> = new Set(),
    ) {}

    setPhotos(photos: Photo[], favorites: Set<string>): void {
        this.photos = photos;
        this.favorites = favorites;
    }

    next(choice: LayoutChoice): Slide | null {
        const n = this.count++;
        let first = this.take();
        if (!first) return null;

        let layout: Layout;
        if (choice !== 'auto') layout = choice;
        else if (first.orientation === 'portrait')
            layout = this.photos.some((photo) => photo !== first && photo.album === first!.album) ? 'pair' : 'polaroid';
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
                    (photo) => photo !== lead && photo.orientation === 'portrait' && photo.album === lead.album,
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
        const cycle: Photo[] = [];
        this.photos.forEach((photo) => {
            cycle.push(photo);
            if (this.favorites.has(photo.id)) cycle.push(photo);
        });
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
