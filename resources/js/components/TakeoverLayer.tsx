import { takeoverStore } from '@/lib/shell';
import { useStore } from '@/lib/store';

/** Full-screen alerts (doorbell, leak) render their own `.takeover` element here. */
export default function TakeoverLayer() {
    return <>{useStore(takeoverStore)}</>;
}
