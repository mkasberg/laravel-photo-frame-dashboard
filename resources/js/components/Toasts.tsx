import { useEffect, type CSSProperties } from 'react';

import { toastStore } from '@/lib/shell';
import { useStore } from '@/lib/store';

import Icon from './Icon';

/** One toast at a time; a new toast replaces the current one. */
export default function Toasts() {
    const toast = useStore(toastStore);
    const ms = toast?.ms ?? 5000;

    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => toastStore.get() === toast && toastStore.set(null), ms);
        return () => clearTimeout(timer);
    }, [toast, ms]);

    return (
        <div className="toasts" aria-live="polite">
            {toast && (
                <div
                    key={toast.id}
                    className={`toast is-in${toast.tone ? ` toast--${toast.tone}` : ''}${toast.undo ? '' : ' toast--plain'}`}
                    style={{ '--ms': `${ms}ms` } as CSSProperties}
                >
                    {toast.icon && <Icon name={toast.icon} size={26} />}
                    <span className="toast-msg">{toast.message}</span>
                    {toast.undo && (
                        <button
                            className="toast-undo"
                            onClick={() => {
                                toastStore.set(null);
                                toast.undo?.();
                            }}
                        >
                            <Icon name="undo" size={22} />
                            Undo
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
