import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ContentWidthPreference = 'standard' | 'wide' | 'full';
export type ResolvedTheme = 'light' | 'dark';

export const UI_PREFERENCES_STORAGE_KEY = 'folix-ui-preferences';

export type UiPreferencesState = {
    theme: ThemePreference;
    contentWidth: ContentWidthPreference;
    tableDense: boolean;
    setTheme: (theme: ThemePreference) => void;
    setContentWidth: (contentWidth: ContentWidthPreference) => void;
    setTableDense: (tableDense: boolean) => void;
    toggleTableDense: () => void;
};

function prefersDark(): boolean {
    if (typeof window === 'undefined') {
        return false;
    }

    return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveTheme(theme: ThemePreference): ResolvedTheme {
    if (theme === 'dark') {
        return 'dark';
    }

    if (theme === 'light') {
        return 'light';
    }

    return prefersDark() ? 'dark' : 'light';
}

function setAppearanceCookie(theme: ThemePreference): void {
    if (typeof document === 'undefined') {
        return;
    }

    const maxAge = 365 * 24 * 60 * 60;
    document.cookie = `appearance=${theme};path=/;max-age=${maxAge};SameSite=Lax`;
}

export function applyThemeToDocument(theme: ThemePreference): void {
    if (typeof document === 'undefined') {
        return;
    }

    const isDark = resolveTheme(theme) === 'dark';

    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
}

export function applyContentWidthToDocument(
    contentWidth: ContentWidthPreference,
): void {
    if (typeof document === 'undefined') {
        return;
    }

    document.documentElement.dataset.contentWidth = contentWidth;
}

export function syncUiPreferencesToDocument(
    state: Pick<UiPreferencesState, 'theme' | 'contentWidth'>,
): void {
    applyThemeToDocument(state.theme);
    applyContentWidthToDocument(state.contentWidth);
}

let systemThemeListenerRegistered = false;

export function registerSystemThemeListener(): void {
    if (typeof window === 'undefined' || systemThemeListenerRegistered) {
        return;
    }

    systemThemeListenerRegistered = true;

    window
        .matchMedia('(prefers-color-scheme: dark)')
        .addEventListener('change', () => {
            const { theme } = useUiPreferencesStore.getState();

            if (theme === 'system') {
                applyThemeToDocument(theme);
            }
        });
}

export const useUiPreferencesStore = create<UiPreferencesState>()(
    persist(
        (set) => ({
            theme: 'system',
            contentWidth: 'wide',
            tableDense: false,
            setTheme: (theme) => {
                set({ theme });
                setAppearanceCookie(theme);
                applyThemeToDocument(theme);
            },
            setContentWidth: (contentWidth) => {
                set({ contentWidth });
                applyContentWidthToDocument(contentWidth);
            },
            setTableDense: (tableDense) => set({ tableDense }),
            toggleTableDense: () =>
                set((state) => ({ tableDense: !state.tableDense })),
        }),
        {
            name: UI_PREFERENCES_STORAGE_KEY,
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({
                theme: state.theme,
                contentWidth: state.contentWidth,
                tableDense: state.tableDense,
            }),
            onRehydrateStorage: () => (state) => {
                if (!state) {
                    return;
                }

                syncUiPreferencesToDocument(state);
                registerSystemThemeListener();
            },
        },
    ),
);
