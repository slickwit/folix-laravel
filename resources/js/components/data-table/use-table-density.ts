import { useUiPreferencesStore } from '@/stores/use-ui-preferences-store';

export type TableDensity = 'comfortable' | 'compact';

export function useTableDensity() {
    const isDense = useUiPreferencesStore((state) => state.tableDense);
    const setTableDense = useUiPreferencesStore((state) => state.setTableDense);
    const toggleDensity = useUiPreferencesStore(
        (state) => state.toggleTableDense,
    );

    const density: TableDensity = isDense ? 'compact' : 'comfortable';
    const setDensity = (next: TableDensity): void => {
        setTableDense(next === 'compact');
    };

    const cellPaddingClass = isDense ? 'px-3 py-1.5' : 'px-4 py-3';
    const headPaddingClass = isDense ? 'px-3 py-2' : 'px-4 py-2.5';

    return {
        density,
        isDense,
        toggleDensity,
        setDensity,
        cellPaddingClass,
        headPaddingClass,
    } as const;
}
