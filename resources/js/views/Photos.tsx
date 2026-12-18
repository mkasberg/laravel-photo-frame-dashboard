import { memo, useContext, useRef, useState } from 'react';

import Icon from '@/components/Icon';
import Slideshow, { type SlideshowHandle } from '@/components/Slideshow';
import { ViewActive } from '@/lib/clock';
import { setMode } from '@/lib/shell';
import type { LayoutChoice } from '@/lib/slides';
import type { Photo } from '@/types/dashboard';

const LAYOUTS: { layout: LayoutChoice; label: string }[] = [
    { layout: 'auto', label: 'Auto' },
    { layout: 'cover', label: 'Cover' },
    { layout: 'pair', label: 'Pair' },
    { layout: 'collage', label: 'Collage' },
    { layout: 'polaroid', label: 'Polaroid' },
];

/** Photos: the full-bleed slideshow. Tap the sides to step, the middle to show captions, Play for the photo frame. */
export default memo(function Photos({ photos }: { photos: Photo[] }) {
    const active = useContext(ViewActive);
    const show = useRef<SlideshowHandle>(null);
    const [layout, setLayout] = useState<LayoutChoice>('auto');
    const [loud, setLoud] = useState(false);

    return (
        <div className={`photos${loud ? ' is-loud' : ''}`}>
            <div className="ph-stage">
                <Slideshow key={layout} ref={show} photos={photos} layout={layout} interval={15000} playing={active} />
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
                <button className="ph-btn" onClick={() => setMode('ambient')}>
                    <Icon name="play" size={24} />
                    Play
                </button>
                <button className="ph-btn" aria-label="Previous" onClick={() => show.current?.previous()}>
                    <Icon name="left" size={30} />
                </button>
                <button className="ph-btn" aria-label="Next" onClick={() => show.current?.next()}>
                    <Icon name="right" size={30} />
                </button>
            </div>
        </div>
    );
});
