import { bannerStore } from '@/lib/shell';
import { useStore } from '@/lib/store';

import Icon from './Icon';

export default function Banners() {
    const banners = useStore(bannerStore);
    const dismiss = (id: number) => bannerStore.set(bannerStore.get().filter((banner) => banner.id !== id));

    return (
        <div className="banners">
            {banners.map((banner) => (
                <div key={banner.id} className={`banner banner--${banner.tone ?? 'amber'} is-in`}>
                    <Icon name={banner.icon ?? 'bell'} size={30} />
                    <div className="banner-text">
                        <b>{banner.title}</b>
                        <span>{banner.subtitle}</span>
                    </div>
                    {banner.action && (
                        <button
                            className="banner-btn banner-btn--solid"
                            onClick={() => {
                                dismiss(banner.id);
                                banner.onAction?.();
                            }}
                        >
                            {banner.action}
                        </button>
                    )}
                    <button className="banner-btn" onClick={() => dismiss(banner.id)}>
                        {banner.dismiss ?? 'Dismiss'}
                    </button>
                </div>
            ))}
        </div>
    );
}
