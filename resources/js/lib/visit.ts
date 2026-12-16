import { router } from '@inertiajs/react';

import type { DashboardProps } from '@/types/dashboard';

import { toast } from './shell';

type VisitData = NonNullable<Parameters<typeof router.visit>[1]>['data'];
type Method = 'post' | 'put' | 'patch' | 'delete';
type PropName = keyof DashboardProps;

type SaveOptions = {
    data?: Record<string, unknown>;
    /** Applied to the page's props at once and rolled back if the server refuses the change. */
    optimistic?: (props: DashboardProps) => Partial<DashboardProps> | void;
    onSuccess?: () => void;
    /** Runs once the request ends, whether it worked or not. */
    onFinish?: () => void;
};

/**
 * Sends a change to the server and refreshes only the props it touched. Failures roll back the
 * optimistic update and show a toast, so a flaky connection never leaves the screen wrong.
 */
export function save(method: Method, url: string, props: PropName | PropName[], options: SaveOptions = {}): void {
    router.visit(url, {
        method,
        data: (options.data ?? {}) as VisitData,
        only: Array.isArray(props) ? props : [props],
        preserveScroll: true,
        preserveState: true,
        showProgress: false,
        optimistic: options.optimistic as ((props: unknown) => Partial<unknown> | void) | undefined,
        onSuccess: () => options.onSuccess?.(),
        onFinish: () => options.onFinish?.(),
        onError: (errors) => {
            const message = Object.values(errors)[0];
            toast(typeof message === 'string' ? message : "That didn't work · try again", {
                tone: 'error',
                icon: 'bolt',
            });
        },
        onNetworkError: () => {
            toast("Couldn't reach the server · try again", { tone: 'error', icon: 'bolt' });
            return false;
        },
    });
}
