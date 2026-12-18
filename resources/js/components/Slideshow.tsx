import {
    forwardRef,
    memo,
    useCallback,
    useEffect,
    useImperativeHandle,
    useRef,
    useState,
    type CSSProperties,
} from 'react';

import { photoMeta, SlidePicker, type LayoutChoice, type Slide } from '@/lib/slides';
import type { Photo } from '@/types/dashboard';

export type SlideshowHandle = {
    next(): void;
    previous(): void;
    current(): Slide | null;
};

type Props = {
    photos: Photo[];
    layout?: LayoutChoice;
    interval: number;
    /** Where each slide shows its photo's date: along the bottom, or small in the top-right corner. */
    captions?: 'bottom' | 'corner' | 'none';
    playing: boolean;
    onChange?: (slide: Slide) => void;
};

/** A crossfading photo slideshow: the next slide stays hidden until its photo has loaded. */
export default memo(
    forwardRef<SlideshowHandle, Props>(function Slideshow(
        { photos, layout = 'auto', interval, captions = 'bottom', playing, onChange },
        ref,
    ) {
        const picker = useRef(new SlidePicker(photos));
        const history = useRef<Slide[]>([]);
        const [slides, setSlides] = useState<{ slide: Slide; ready: boolean }[]>([]);
        const onChangeRef = useRef(onChange);
        onChangeRef.current = onChange;

        picker.current.setPhotos(photos);

        const show = useCallback((slide: Slide) => {
            setSlides((shown) => [...shown.filter((entry) => entry.ready).slice(-1), { slide, ready: false }]);
            onChangeRef.current?.(slide);
        }, []);

        const advance = useCallback(() => {
            const slide = picker.current.next(layout);
            if (!slide) return;
            const current = slides[slides.length - 1]?.slide;
            if (current) history.current.push(current);
            show(slide);
        }, [layout, show, slides]);

        const [restart, setRestart] = useState(0);

        useImperativeHandle(ref, () => ({
            next() {
                advance();
                setRestart((count) => count + 1);
            },
            previous() {
                const slide = history.current.pop();
                if (!slide) return;
                show({ ...slide, key: slide.key + 100000 });
                setRestart((count) => count + 1);
            },
            current: () => slides[slides.length - 1]?.slide ?? null,
        }));

        useEffect(() => {
            if (playing && !slides.length) advance();
        }, [playing, slides.length, advance]);

        useEffect(() => {
            if (!playing) return;
            const timer = setInterval(advance, interval);
            return () => clearInterval(timer);
        }, [playing, interval, advance, restart]);

        const markReady = useCallback((key: number) => {
            setSlides((shown) => {
                const index = shown.findIndex((entry) => entry.slide.key === key);
                if (index < 0 || shown[index].ready) return shown;
                return [{ ...shown[index], ready: true }];
            });
        }, []);

        return (
            <>
                {slides.map(({ slide, ready }) => (
                    <SlideView key={slide.key} slide={slide} ready={ready} captions={captions} onReady={markReady} />
                ))}
            </>
        );
    }),
);

const SlideView = memo(function SlideView({
    slide,
    ready,
    captions,
    onReady,
}: {
    slide: Slide;
    ready: boolean;
    captions: 'bottom' | 'corner' | 'none';
    onReady: (key: number) => void;
}) {
    useEffect(() => {
        const fallback = setTimeout(() => onReady(slide.key), 2500);
        return () => clearTimeout(fallback);
    }, [slide.key, onReady]);

    const loaded = () => onReady(slide.key);
    const [first, second, third] = slide.photos;
    const className = `slide slide--${slide.layout === 'cover' && first.orientation === 'portrait' ? 'fit' : slide.layout}${ready ? ' is-in' : ''}`;
    const style: CSSProperties | undefined = ready ? undefined : { opacity: 0 };

    if (slide.layout === 'polaroid') {
        const meta = photoMeta(first);
        return (
            <div className={className} style={style}>
                <Picture className="blurfill" src={first.thumbnailUrl} />
                <figure
                    className={`polaroid polaroid--${first.orientation === 'portrait' ? 'p' : 'l'}`}
                    style={{ transform: `rotate(${slide.tilt}deg)` }}
                >
                    <div className="polaroid-img">
                        <Picture src={first.url} onLoad={loaded} />
                    </div>
                    <figcaption className="serif">
                        {captions === 'corner' ? (
                            <>
                                <i>{meta.kicker}</i>
                                <span>{meta.date}</span>
                            </>
                        ) : (
                            <i>
                                {meta.kicker}, {meta.monthYear}
                            </i>
                        )}
                    </figcaption>
                </figure>
            </div>
        );
    }

    if (slide.layout === 'pair' || slide.layout === 'collage') {
        const panes = slide.layout === 'pair' ? [first, second] : [first, second, third];
        return (
            <div className={className} style={style}>
                {panes.map((photo, index) => (
                    <div
                        key={photo.id + index}
                        className={`pane${slide.layout === 'collage' ? ` pane--${'abc'[index]}` : ''}`}
                    >
                        <KenBurns
                            photo={photo}
                            drift={slide.drift[index]}
                            still
                            onLoad={index === 0 ? loaded : undefined}
                        />
                    </div>
                ))}
                {captions !== 'none' && <Caption photos={slide.photos} size={captions === 'corner' ? 'corner' : 'm'} />}
            </div>
        );
    }

    if (first.orientation === 'portrait') {
        return (
            <div className={className} style={style}>
                <Picture className="blurfill" src={first.thumbnailUrl} />
                <Picture className="fitimg" src={first.url} onLoad={loaded} />
                {captions !== 'none' && <Caption photos={slide.photos} size={captions === 'corner' ? 'corner' : 'l'} />}
            </div>
        );
    }

    return (
        <div className={className} style={style}>
            <KenBurns photo={first} drift={slide.drift[0]} onLoad={loaded} />
            {captions !== 'none' && <Caption photos={slide.photos} size={captions === 'corner' ? 'corner' : 'l'} />}
        </div>
    );
});

function KenBurns({
    photo,
    drift,
    still = false,
    onLoad,
}: {
    photo: Photo;
    drift: { dx: string; dy: string };
    still?: boolean;
    onLoad?: () => void;
}) {
    return (
        <div
            className={`kb${still ? ' kb--still' : ''}`}
            style={{ '--dx': drift.dx, '--dy': drift.dy } as CSSProperties}
        >
            <Picture src={photo.url} onLoad={onLoad} />
        </div>
    );
}

function Caption({ photos, size = 'l' }: { photos: Photo[]; size?: 'l' | 'm' | 'corner' }) {
    const meta = photoMeta(photos[0]);

    return (
        <div className={`cap cap--${size}`}>
            <div className="cap-kicker">
                {meta.onThisDay && <b>On this day · </b>}
                {meta.kicker}
            </div>
            <div className="cap-date serif">{photos.length > 1 ? meta.monthYear : meta.date}</div>
        </div>
    );
}

/** An image that falls back to the offline look when it can't load, and reports either outcome. */
function Picture({ src, className = '', onLoad }: { src: string; className?: string; onLoad?: () => void }) {
    const [broken, setBroken] = useState(false);

    return (
        <img
            className={`${className}${broken ? ' is-broken' : ''}`}
            src={src}
            alt=""
            onLoad={onLoad}
            onError={() => {
                setBroken(true);
                onLoad?.();
            }}
        />
    );
}
