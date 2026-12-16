import { closeSheet, sheetStore } from '@/lib/shell';
import { useStore } from '@/lib/store';

import Icon from './Icon';

/** The modal card any view can open with `openSheet`. */
export default function SheetLayer() {
    const sheet = useStore(sheetStore);

    return (
        <div className={`sheet-layer${sheet ? ' is-open' : ''}`}>
            {sheet && (
                <>
                    <div className="sheet-scrim" onClick={closeSheet} />
                    <div className={`sheet ${sheet.className ?? ''}`}>
                        <button className="sheet-x" aria-label="Close" onClick={closeSheet}>
                            <Icon name="x" size={28} />
                        </button>
                        {sheet.content}
                    </div>
                </>
            )}
        </div>
    );
}
