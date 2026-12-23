import { useMemo, useState } from 'react';

export function useTableSelection<TId extends string | number = string>(
    visibleIds: TId[],
) {
    const [selectedSet, setSelectedSet] = useState<Set<TId>>(() => new Set());

    const visibleKey = visibleIds.join('|');

    const selectedIds = useMemo(() => {
        const visible = new Set(visibleIds);

        return Array.from(selectedSet).filter((id) => visible.has(id));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedSet, visibleKey]);

    const allSelected =
        visibleIds.length > 0 && selectedIds.length === visibleIds.length;
    const someSelected =
        selectedIds.length > 0 && selectedIds.length < visibleIds.length;

    const isSelected = (id: TId): boolean => selectedSet.has(id);

    const toggleRow = (id: TId, checked?: boolean): void => {
        setSelectedSet((prev) => {
            const next = new Set(prev);
            const shouldSelect = checked ?? !next.has(id);

            if (shouldSelect) {
                next.add(id);
            } else {
                next.delete(id);
            }

            return next;
        });
    };

    const toggleAll = (checked?: boolean): void => {
        const shouldSelect = checked ?? !allSelected;

        setSelectedSet((prev) => {
            const next = new Set(prev);

            if (shouldSelect) {
                visibleIds.forEach((id) => next.add(id));
            } else {
                visibleIds.forEach((id) => next.delete(id));
            }

            return next;
        });
    };

    const clearSelection = (): void => {
        setSelectedSet(new Set());
    };

    return {
        selectedIds,
        allSelected,
        someSelected,
        isSelected,
        toggleRow,
        toggleAll,
        clearSelection,
    } as const;
}
