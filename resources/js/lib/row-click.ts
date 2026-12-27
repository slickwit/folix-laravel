import type { MouseEvent } from 'react';

const INTERACTIVE_ROW_SELECTOR =
    'a, button, input, select, textarea, label, [role="checkbox"], [role="menuitem"], [data-slot="checkbox"], [data-row-click-ignore="true"]';

/**
 * Guard helper for whole-row clickable tables/lists.
 * Returns true when the user clicked an interactive child control,
 * used a modifier key, or selected text — so the row should NOT open its sheet.
 */
export function isInteractiveRowClick(event: MouseEvent<Element>): boolean {
    if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
    ) {
        return true;
    }

    if (
        typeof window !== 'undefined' &&
        (window.getSelection()?.toString().trim().length ?? 0) > 0
    ) {
        return true;
    }

    const target = event.target as HTMLElement | null;
    if (!target) {
        return false;
    }

    return target.closest(INTERACTIVE_ROW_SELECTOR) !== null;
}
