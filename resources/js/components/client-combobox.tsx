import { Check, ChevronsUpDown, Loader2, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { search as searchClients } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatMinorAmount } from '@/components/workspace/format-money';
import {
    formatPhPhoneDisplay,
    normalizePhPhoneSearch,
} from '@/lib/format-phone';
import { cn } from '@/lib/utils';
import type { PaymentServiceRecordOption } from '@/types';

export type ClientSearchResult = {
    id: string;
    displayName: string;
    phone: string | null;
    balanceDueMinor: number;
    serviceRecords?: PaymentServiceRecordOption[];
};

type ClientComboboxProps = {
    id?: string;
    value: string;
    selectedLabel?: string;
    onSelect: (client: ClientSearchResult | null) => void;
    placeholder?: string;
    emptyOptionLabel?: string;
    clearable?: boolean;
    includeServiceRecords?: boolean;
    currency?: string;
    disabled?: boolean;
};

export function ClientCombobox({
    id,
    value,
    selectedLabel = '',
    onSelect,
    placeholder = 'Search by name or phone…',
    emptyOptionLabel,
    clearable = true,
    includeServiceRecords = false,
    currency = 'PHP',
    disabled = false,
}: ClientComboboxProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<ClientSearchResult[]>([]);
    const [loading, setLoading] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [chosenLabel, setChosenLabel] = useState(selectedLabel);
    const containerRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (value === '') {
            setChosenLabel('');
            return;
        }
        if (selectedLabel !== '') {
            setChosenLabel(selectedLabel);
        }
    }, [value, selectedLabel]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (
                containerRef.current &&
                !containerRef.current.contains(event.target as Node)
            ) {
                setOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () =>
            document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (!open) {
            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            setLoading(true);
            try {
                const normalizedQuery = normalizePhPhoneSearch(query);
                const url = searchClients.url({
                    query: {
                        ...(normalizedQuery !== ''
                            ? { q: normalizedQuery }
                            : {}),
                        ...(includeServiceRecords
                            ? { include_service_records: '1' }
                            : {}),
                    },
                });
                const response = await fetch(url, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                });

                if (response.ok) {
                    const json = (await response.json()) as {
                        clients?: ClientSearchResult[];
                    };
                    setResults(json.clients ?? []);
                    setActiveIndex(-1);
                }
            } catch {
                // Ignore aborted requests
            } finally {
                setLoading(false);
            }
        }, 180);

        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [open, query, includeServiceRecords]);

    const handleChoose = (client: ClientSearchResult | null) => {
        setChosenLabel(
            client
                ? `${client.displayName}${client.phone ? ` (${client.phone})` : ''}`
                : '',
        );
        onSelect(client);
        setOpen(false);
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Escape') {
            setOpen(false);
            return;
        }

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveIndex((prev) =>
                results.length === 0 ? -1 : (prev + 1) % results.length,
            );
            return;
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIndex((prev) =>
                results.length === 0
                    ? -1
                    : prev <= 0
                      ? results.length - 1
                      : prev - 1,
            );
            return;
        }

        if (
            event.key === 'Enter' &&
            open &&
            activeIndex >= 0 &&
            results[activeIndex]
        ) {
            event.preventDefault();
            handleChoose(results[activeIndex]);
        }
    };

    const triggerText =
        value !== '' && chosenLabel !== ''
            ? chosenLabel
            : (emptyOptionLabel ?? placeholder);

    return (
        <div ref={containerRef} className="relative">
            <div className="flex items-center gap-1.5">
                <Button
                    id={id}
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    disabled={disabled}
                    onClick={() => {
                        setOpen((prev) => !prev);
                        window.setTimeout(() => inputRef.current?.focus(), 0);
                    }}
                    className={cn(
                        'h-10 w-full justify-between px-3 font-normal',
                        value === '' && 'text-muted-foreground',
                    )}
                >
                    <span className="truncate">{triggerText}</span>
                    <ChevronsUpDown
                        aria-hidden="true"
                        className="ml-2 size-4 shrink-0 opacity-50"
                    />
                </Button>

                {clearable && value !== '' && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9 shrink-0"
                        aria-label="Clear selection"
                        onClick={() => handleChoose(null)}
                    >
                        <X aria-hidden="true" className="size-4" />
                    </Button>
                )}
            </div>

            {open && (
                <div className="absolute right-0 left-0 z-50 mt-1.5 min-w-[260px] rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-xl ring-1 ring-black/10 dark:ring-white/10">
                    <div className="relative mb-2">
                        <Search
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                        />
                        <Input
                            ref={inputRef}
                            type="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={handleKeyDown}
                            placeholder={placeholder}
                            className="h-8 pr-8 pl-8 text-xs"
                        />
                        {loading && (
                            <Loader2
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground"
                            />
                        )}
                    </div>

                    <ul
                        role="listbox"
                        className="flex h-52 flex-col gap-1 overflow-y-auto pr-1 text-sm"
                    >
                        {clearable && emptyOptionLabel && (
                            <li>
                                <button
                                    type="button"
                                    onClick={() => handleChoose(null)}
                                    className={cn(
                                        'flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-muted',
                                        value === '' &&
                                            'bg-accent font-medium text-accent-foreground',
                                    )}
                                >
                                    <span>{emptyOptionLabel}</span>
                                    {value === '' && (
                                        <Check
                                            aria-hidden="true"
                                            className="size-3.5 text-primary"
                                        />
                                    )}
                                </button>
                            </li>
                        )}

                        {results.length === 0 ? (
                            <li className="flex h-36 items-center justify-center text-center text-xs text-muted-foreground">
                                {loading
                                    ? 'Searching…'
                                    : 'No matching records found.'}
                            </li>
                        ) : (
                            results.map((client, index) => {
                                const isSelected = client.id === value;
                                const isHighlighted = index === activeIndex;

                                return (
                                    <li key={client.id}>
                                        <button
                                            type="button"
                                            role="option"
                                            aria-selected={isSelected}
                                            onClick={() => handleChoose(client)}
                                            className={cn(
                                                'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors hover:bg-muted',
                                                isSelected &&
                                                    'bg-accent text-accent-foreground',
                                                isHighlighted &&
                                                    !isSelected &&
                                                    'bg-muted',
                                            )}
                                        >
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate font-medium text-foreground">
                                                    {client.displayName}
                                                </p>
                                                {client.phone && (
                                                    <p className="text-[11px] text-muted-foreground tabular-nums">
                                                        {formatPhPhoneDisplay(
                                                            client.phone,
                                                        )}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="flex shrink-0 items-center gap-1.5">
                                                {client.balanceDueMinor > 0 && (
                                                    <Badge
                                                        variant="warning"
                                                        className="text-[10px] tabular-nums"
                                                    >
                                                        {formatMinorAmount(
                                                            client.balanceDueMinor,
                                                            currency,
                                                        )}
                                                    </Badge>
                                                )}
                                                {isSelected && (
                                                    <Check
                                                        aria-hidden="true"
                                                        className="size-3.5 text-primary"
                                                    />
                                                )}
                                            </div>
                                        </button>
                                    </li>
                                );
                            })
                        )}
                    </ul>
                </div>
            )}
        </div>
    );
}
