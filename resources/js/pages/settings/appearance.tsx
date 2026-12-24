import { Head } from '@inertiajs/react';
import { Columns3, Maximize2, RectangleHorizontal } from 'lucide-react';
import AppearanceTabs from '@/components/appearance-tabs';
import Heading from '@/components/heading';
import { cn } from '@/lib/utils';
import { edit as editAppearance } from '@/routes/appearance';
import {
    useUiPreferencesStore,
    type ContentWidthPreference,
} from '@/stores/use-ui-preferences-store';

const WIDTH_OPTIONS: {
    value: ContentWidthPreference;
    label: string;
    description: string;
    icon: typeof Columns3;
}[] = [
    {
        value: 'standard',
        label: 'Standard',
        description: 'Centered with generous side margins (max 6xl)',
        icon: Columns3,
    },
    {
        value: 'wide',
        label: 'Wide',
        description: 'Balanced workspace container (default, max 7xl)',
        icon: RectangleHorizontal,
    },
    {
        value: 'full',
        label: 'Full Width',
        description: 'Stretches across the full available screen',
        icon: Maximize2,
    },
];

export default function Appearance() {
    const contentWidth = useUiPreferencesStore((state) => state.contentWidth);
    const setContentWidth = useUiPreferencesStore(
        (state) => state.setContentWidth,
    );

    return (
        <>
            <Head title="Appearance settings" />

            <h1 className="sr-only">Appearance settings</h1>

            <div className="space-y-8">
                <div className="space-y-6">
                    <Heading
                        variant="small"
                        title="Appearance settings"
                        description="Update the appearance settings for your account"
                    />
                    <AppearanceTabs />
                </div>

                <div className="space-y-4">
                    <Heading
                        variant="small"
                        title="Content width"
                        description="Choose how wide workspace pages span on larger screens"
                    />

                    <div
                        role="radiogroup"
                        aria-label="Content width"
                        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                    >
                        {WIDTH_OPTIONS.map((option) => {
                            const Icon = option.icon;
                            const isSelected = contentWidth === option.value;

                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={isSelected}
                                    onClick={() =>
                                        setContentWidth(option.value)
                                    }
                                    className={cn(
                                        'flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all',
                                        isSelected
                                            ? 'border-primary bg-primary/5 ring-1 ring-primary'
                                            : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40',
                                    )}
                                >
                                    <div className="flex items-center gap-2">
                                        <Icon
                                            aria-hidden="true"
                                            className={cn(
                                                'size-4',
                                                isSelected
                                                    ? 'text-primary'
                                                    : 'text-muted-foreground',
                                            )}
                                        />
                                        <span className="text-sm font-medium text-foreground">
                                            {option.label}
                                        </span>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        {option.description}
                                    </p>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </>
    );
}

Appearance.layout = {
    breadcrumbs: [
        {
            title: 'Appearance settings',
            href: editAppearance(),
        },
    ],
};
