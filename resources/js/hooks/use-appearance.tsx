import {
    registerSystemThemeListener,
    resolveTheme,
    syncUiPreferencesToDocument,
    useUiPreferencesStore,
    type ContentWidthPreference,
    type ResolvedTheme,
    type ThemePreference,
} from '@/stores/use-ui-preferences-store';

export type ResolvedAppearance = ResolvedTheme;
export type Appearance = ThemePreference;
export type ContentWidth = ContentWidthPreference;

export type UseAppearanceReturn = {
    readonly appearance: Appearance;
    readonly resolvedAppearance: ResolvedAppearance;
    readonly updateAppearance: (mode: Appearance) => void;
};

export type UseContentWidthReturn = {
    readonly contentWidth: ContentWidth;
    readonly updateContentWidth: (width: ContentWidth) => void;
};

export function initializeTheme(): void {
    if (typeof window === 'undefined') {
        return;
    }

    syncUiPreferencesToDocument(useUiPreferencesStore.getState());
    registerSystemThemeListener();
}

export function useAppearance(): UseAppearanceReturn {
    const appearance = useUiPreferencesStore((state) => state.theme);
    const updateAppearance = useUiPreferencesStore((state) => state.setTheme);

    return {
        appearance,
        resolvedAppearance: resolveTheme(appearance),
        updateAppearance,
    } as const;
}

export function useContentWidth(): UseContentWidthReturn {
    const contentWidth = useUiPreferencesStore((state) => state.contentWidth);
    const updateContentWidth = useUiPreferencesStore(
        (state) => state.setContentWidth,
    );

    return { contentWidth, updateContentWidth } as const;
}
