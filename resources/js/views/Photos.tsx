import { memo, useContext, useRef, useState } from 'react';

import Icon from '@/components/Icon';
import Note from '@/components/Note';
import Slideshow, { type SlideshowHandle } from '@/components/Slideshow';
import { ViewActive } from '@/lib/clock';
import { setMode } from '@/lib/shell';
import type { LayoutChoice } from '@/lib/slides';
import type { Photo, PhotoLibrary } from '@/types/dashboard';

const LAYOUTS: { layout: LayoutChoice; label: string }[] = [
    { layout: 'auto', label: 'Auto' },
    { layout: 'cover', label: 'Cover' },
    { layout: 'pair', label: 'Pair' },
    { layout: 'collage', label: 'Collage' },
    { layout: 'polaroid', label: 'Polaroid' },
];

/** Photos: the favourites in Immich, or why they aren't there. */
export default memo(function Photos({ photos }: { photos: PhotoLibrary }) {
    if (photos.status === 'unconfigured') {
        return (
            <div className="photos photos--off">
                <Note icon="photo" title="Immich isn’t connected">
                    Set <b>IMMICH_URL</b> and <b>IMMICH_API_KEY</b> on the server to show your favourite photos.
                </Note>
            </div>
        );
    }
    if (photos.status === 'unreachable') {
        return (
            <div className="photos photos--off">
                <Note icon="photo" title="Can’t reach the photos">
                    They will be back as soon as Immich answers. Checking again every minute and a half.
                </Note>
            </div>
        );
    }
    if (!photos.photos.length) {
        return (
            <div className="photos photos--off">
                <Note icon="photo" title="No favourites yet">
                    Mark photos as favourites in Immich to show them here.
                </Note>
            </div>
        );
    }

    return <Slides photos={photos.photos} />;
});

/** The full-bleed slideshow. Tap the sides to step, the middle to show captions, Play for the photo frame. */
function Slides({ photos }: { photos: Photo[] }) {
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
}
