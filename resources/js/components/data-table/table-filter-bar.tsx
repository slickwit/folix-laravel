import { Loader2, Printer, Search, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type TableFilterBarProps = {
    searchValue?: string;
    onSearchChange?: (value: string) => void;
    onDebouncedSearch?: (value: string) => void;
    searchPlaceholder?: string;
    searchAriaLabel?: string;
    isLoading?: boolean;
    printMenu?: ReactNode;
    selectedCount?: number;
    onClearSelection?: () => void;
    onPrintSelected?: () => void;
    selectionActions?: ReactNode;
    children?: ReactNode;
    className?: string;
};

export function TableFilterBar({
    searchValue,
    onSearchChange,
    onDebouncedSearch,
    searchPlaceholder = 'Search…',
    searchAriaLabel = 'Search',
    isLoading = false,
    printMenu,
    selectedCount = 0,
    onClearSelection,
    onPrintSelected,
    selectionActions,
    children,
    className,
}: TableFilterBarProps) {
    const initialSearchRef = useRef(searchValue ?? '');
    const isFirstRenderRef = useRef(true);

    useEffect(() => {
        if (!onDebouncedSearch) {
            return;
        }

        if (isFirstRenderRef.current) {
            isFirstRenderRef.current = false;

            return;
        }

        if ((searchValue ?? '') === initialSearchRef.current) {
            return;
        }

        const timer = window.setTimeout(() => {
            initialSearchRef.current = searchValue ?? '';
            onDebouncedSearch(searchValue ?? '');
        }, 300);

        return () => window.clearTimeout(timer);
    }, [searchValue, onDebouncedSearch]);

    const hasSelection = selectedCount > 0;

    return (
        <div
            className={cn(
                'flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between',
                className,
            )}
        >
            <div
                aria-hidden={hasSelection || undefined}
                className={cn(
                    'flex w-full flex-1 flex-wrap items-center gap-2.5 transition-opacity',
                    hasSelection && 'pointer-events-none opacity-0',
                )}
            >
                {onSearchChange !== undefined && (
                    <div className="relative w-full min-w-0 lg:min-w-[220px] lg:max-w-xs lg:flex-1">
                        {isLoading ? (
                            <Loader2
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-primary"
                            />
                        ) : (
                            <Search
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                        )}
                        <Input
                            type="search"
                            value={searchValue ?? ''}
                            onChange={(event) =>
                                onSearchChange(event.target.value)
                            }
                            placeholder={searchPlaceholder}
                            aria-label={searchAriaLabel}
                            className="h-9 pr-8 pl-9"
                        />
                        {searchValue && (
                            <button
                                type="button"
                                onClick={() => {
                                    initialSearchRef.current = '';
                                    onSearchChange('');
                                    onDebouncedSearch?.('');
                                }}
                                aria-label="Clear search"
                                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                            >
                                <X className="size-3.5" />
                            </button>
                        )}
                    </div>
                )}

                {children}
            </div>

            {printMenu && (
                <div
                    aria-hidden={hasSelection || undefined}
                    className={cn(
                        'flex flex-wrap items-center gap-2 transition-opacity',
                        hasSelection && 'pointer-events-none opacity-0',
                    )}
                >
                    {printMenu}
                </div>
            )}

            {hasSelection && (
                <div className="absolute inset-0 z-20 flex flex-wrap items-center justify-between gap-2 overflow-y-auto rounded-xl border border-primary/50 bg-card px-3 py-2 shadow-xs sm:gap-3 sm:px-5">
                    <div className="flex shrink-0 items-center gap-2.5 text-xs">
                        <span className="font-semibold text-foreground tabular-nums">
                            {selectedCount} selected
                        </span>
                        {onClearSelection && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                onClick={onClearSelection}
                                className="text-muted-foreground hover:text-foreground"
                            >
                                Clear
                            </Button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                        {selectionActions}
                        {onPrintSelected && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={onPrintSelected}
                                className="gap-1.5"
                            >
                                <Printer
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                                <span>Print Selected ({selectedCount})</span>
                            </Button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
