import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type ActiveFilterChip = {
    key: string;
    label: string;
    value: string;
    onRemove: () => void;
};

type TableActiveFiltersProps = {
    filters: ActiveFilterChip[];
    onClearAll: () => void;
    totalResults?: number;
};

export function TableActiveFilters({
    filters,
    onClearAll,
    totalResults,
}: TableActiveFiltersProps) {
    if (filters.length === 0) {
        return null;
    }

    return (
        <div className="flex flex-wrap items-center gap-2 text-xs">
            {totalResults !== undefined && (
                <span className="font-medium text-muted-foreground tabular-nums">
                    {totalResults} {totalResults === 1 ? 'result' : 'results'}{' '}
                    found
                </span>
            )}

            {filters.map((filter) => (
                <span
                    key={filter.key}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-foreground"
                >
                    <span className="text-muted-foreground">
                        {filter.label}:
                    </span>
                    <span className="font-medium">{filter.value}</span>
                    <button
                        type="button"
                        onClick={filter.onRemove}
                        aria-label={`Remove ${filter.label} filter`}
                        className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                        <X className="size-3" />
                    </button>
                </span>
            ))}

            <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClearAll}
                className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
                Clear all
            </Button>
        </div>
    );
}
