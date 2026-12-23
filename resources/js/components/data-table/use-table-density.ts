import { useSyncExternalStore } from 'react';

export type TableDensity = 'comfortable' | 'compact';

const STORAGE_KEY = 'folix_table_density';
const listeners = new Set<() => void>();

function getStoredDensity(): TableDensity {
    if (typeof window === 'undefined') {
        return 'comfortable';
    }

    return localStorage.getItem(STORAGE_KEY) === 'compact'
        ? 'compact'
        : 'comfortable';
}

let currentDensity: TableDensity = getStoredDensity();

function subscribe(callback: () => void): () => void {
    listeners.add(callback);

    return () => listeners.delete(callback);
}

function setGlobalDensity(next: TableDensity): void {
    currentDensity = next;

    if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, next);
    }

    listeners.forEach((listener) => listener());
}

export function useTableDensity() {
    const density = useSyncExternalStore(
        subscribe,
        () => currentDensity,
        () => 'comfortable' as TableDensity,
    );

    const isDense = density === 'compact';

    const toggleDensity = () => {
        setGlobalDensity(isDense ? 'comfortable' : 'compact');
    };

    const cellPaddingClass = isDense ? 'px-3 py-1.5' : 'px-4 py-3';
    const headPaddingClass = isDense ? 'px-3 py-2' : 'px-4 py-2.5';

    return {
        density,
        isDense,
        toggleDensity,
        setDensity: setGlobalDensity,
        cellPaddingClass,
        headPaddingClass,
    } as const;
}
