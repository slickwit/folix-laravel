import { useTableDensity } from '@/components/data-table/use-table-density';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

const PER_PAGE_OPTIONS = [10, 25, 50, 100];

type TablePaginationBarProps = {
    currentPage?: number;
    lastPage?: number;
    total: number;
    from?: number | null;
    to?: number | null;
    perPage?: number;
    onPerPageChange?: (perPage: number) => void;
    onPageChange?: (url: string | null) => void;
    prevPageUrl?: string | null;
    nextPageUrl?: string | null;
    itemLabel?: string;
    showPagination?: boolean;
};

export function TablePaginationBar({
    currentPage = 1,
    lastPage = 1,
    total,
    from = null,
    to = null,
    perPage = 10,
    onPerPageChange,
    onPageChange,
    prevPageUrl = null,
    nextPageUrl = null,
    itemLabel = 'entries',
    showPagination = true,
}: TablePaginationBarProps) {
    const { isDense, toggleDensity } = useTableDensity();
    const resolvedPerPage = String(perPage);

    return (
        <div className="flex flex-col gap-3 border-t border-border/70 px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button
                    type="button"
                    role="switch"
                    aria-checked={isDense}
                    onClick={toggleDensity}
                    className={cn(
                        'inline-flex h-7 items-center gap-2 rounded-md border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
                        isDense
                            ? 'border-primary/40 bg-primary/10 text-primary'
                            : 'border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    )}
                >
                    <span
                        aria-hidden="true"
                        className={cn(
                            'inline-flex h-3.5 w-6 items-center rounded-full p-0.5 transition-colors',
                            isDense ? 'bg-primary' : 'bg-muted-foreground/30',
                        )}
                    >
                        <span
                            className={cn(
                                'size-2.5 rounded-full bg-white shadow-xs transition-transform',
                                isDense ? 'translate-x-2.5' : 'translate-x-0',
                            )}
                        />
                    </span>
                    <span>Dense</span>
                </button>

                {showPagination && onPerPageChange && (
                    <div className="flex items-center gap-2">
                        <label htmlFor="table-rows-per-page">
                            Rows per page:
                        </label>
                        <Select
                            value={resolvedPerPage}
                            onValueChange={(value) =>
                                onPerPageChange(Number.parseInt(value, 10))
                            }
                        >
                            <SelectTrigger
                                id="table-rows-per-page"
                                size="sm"
                                className="h-7 w-[72px] text-xs tabular-nums"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent side="top">
                                {!PER_PAGE_OPTIONS.includes(perPage) && (
                                    <SelectItem value={String(perPage)}>
                                        {perPage}
                                    </SelectItem>
                                )}
                                {PER_PAGE_OPTIONS.map((option) => (
                                    <SelectItem
                                        key={option}
                                        value={String(option)}
                                    >
                                        {option}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                )}

                <span className="tabular-nums">
                    {showPagination
                        ? total > 0
                            ? `Showing ${from ?? 0}–${to ?? 0} of ${total} ${itemLabel}`
                            : `0 ${itemLabel}`
                        : `${total} ${itemLabel}`}
                </span>
            </div>

            {showPagination && onPageChange && (
                <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                    <span className="mr-1 tabular-nums">
                        Page {currentPage} of {Math.max(1, lastPage)}
                    </span>
                    <div className="flex items-center gap-1.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!prevPageUrl}
                            onClick={() => onPageChange(prevPageUrl)}
                        >
                            Previous
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!nextPageUrl}
                            onClick={() => onPageChange(nextPageUrl)}
                        >
                            Next
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
