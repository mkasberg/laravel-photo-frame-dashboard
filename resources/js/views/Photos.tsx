import { memo, useContext, useRef, useState } from 'react';

import Icon from '@/components/Icon';
import Slideshow, { type SlideshowHandle } from '@/components/Slideshow';
import { ViewActive } from '@/lib/clock';
import { toast } from '@/lib/shell';
import type { LayoutChoice, Slide } from '@/lib/slides';
import type { Photo } from '@/types/dashboard';

const LAYOUTS: { layout: LayoutChoice; label: string }[] = [
    { layout: 'auto', label: 'Auto' },
    { layout: 'cover', label: 'Cover' },
    { layout: 'pair', label: 'Pair' },
    { layout: 'collage', label: 'Collage' },
    { layout: 'polaroid', label: 'Polaroid' },
];

/**
 * Photos: the full-bleed slideshow. Tap the sides to step, the middle to show captions. Favourites
 * are kept on this screen only, as in the original demo; they make a photo come up twice as often.
 */
export default memo(function Photos({ photos }: { photos: Photo[] }) {
    const active = useContext(ViewActive);
    const show = useRef<SlideshowHandle>(null);
    const [layout, setLayout] = useState<LayoutChoice>('auto');
    const [loud, setLoud] = useState(false);
    const [favorites, setFavorites] = useState<Set<string>>(new Set());
    const [slide, setSlide] = useState<Slide | null>(null);
    const current = slide?.photos[0];
    const favorite = !!current && favorites.has(current.id);

    function toggleFavorite() {
        if (!current) return;
        const next = new Set(favorites);
        if (favorite) next.delete(current.id);
        else next.add(current.id);
        setFavorites(next);
        toast(favorite ? 'Removed from favourites' : 'Added to favourites · it’ll show up more often', {
            icon: 'heart',
            ms: 2500,
        });
    }

    return (
        <div className={`photos${loud ? ' is-loud' : ''}`}>
            <div className="ph-stage">
                <Slideshow
                    key={layout}
                    ref={show}
                    photos={photos}
                    layout={layout}
                    interval={15000}
                    playing={active}
                    favorites={favorites}
                    onChange={setSlide}
                />
            </div>
            <button className="ph-zone ph-zone--l" aria-label="Previous" onClick={() => show.current?.previous()} />
            <button className="ph-zone ph-zone--c" aria-label="Show details" onClick={() => setLoud(!loud)} />
            <button className="ph-zone ph-zone--r" aria-label="Next" onClick={() => show.current?.next()} />
            <div className="ph-top">
                <div className="seg seg--glass">
                    {LAYOUTS.map((entry) => (
                        <button
                            key={entry.layout}
                            className={entry.layout === layout ? 'is-on' : ''}
                            onClick={() => setLayout(entry.layout)}
                        >
                            {entry.label}
                        </button>
                    ))}
                </div>
            </div>
            <div className="ph-bottom">
                <button className="ph-btn" aria-label="Previous" onClick={() => show.current?.previous()}>
                    <Icon name="left" size={30} />
                </button>
                <button className={`ph-btn ph-btn--fav${favorite ? ' is-on' : ''}`} onClick={toggleFavorite}>
                    <Icon name="heart" size={30} />
                    <span>Favourite</span>
                </button>
                <button className="ph-btn" aria-label="Next" onClick={() => show.current?.next()}>
                    <Icon name="right" size={30} />
                </button>
            </div>
        </div>
    );
});
