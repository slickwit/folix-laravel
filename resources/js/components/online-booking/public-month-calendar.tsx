import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

export type CalendarDateAvailability = {
    date: string;
    status: 'open' | 'full' | 'closed';
    available_slots: number;
};

type PublicMonthCalendarProps = {
    dates: CalendarDateAvailability[];
    selectedDate: string;
    todayDate: string;
    maxAdvanceDate: string;
    accentColor: string;
    onSelectDate: (date: string) => void;
};

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

function parseYearMonth(dateStr: string): { year: number; month: number } {
    const [y, m] = dateStr.split('-').map(Number);
    return {
        year: y || 2026,
        month: m || 1,
    };
}

function toMonthKey(year: number, month: number): string {
    return `${year}-${String(month).padStart(2, '0')}`;
}

function addMonths(
    year: number,
    month: number,
    delta: number,
): { year: number; month: number } {
    const total = year * 12 + (month - 1) + delta;
    return {
        year: Math.floor(total / 12),
        month: (total % 12) + 1,
    };
}

function formatMonthHeading(year: number, month: number): string {
    const utcDate = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0));
    return new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(utcDate);
}

function formatShortBoundaryDate(dateStr: string): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) {
        return dateStr;
    }
    const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(utcDate);
}

export function PublicMonthCalendar({
    dates,
    selectedDate,
    todayDate,
    maxAdvanceDate,
    accentColor,
    onSelectDate,
}: PublicMonthCalendarProps) {
    const initialTarget = selectedDate || todayDate;
    const [visibleMonth, setVisibleMonth] = useState<{
        year: number;
        month: number;
    }>(() => parseYearMonth(initialTarget));

    useEffect(() => {
        if (!selectedDate) {
            return;
        }
        const target = parseYearMonth(selectedDate);
        setVisibleMonth((prev) =>
            prev.year === target.year && prev.month === target.month
                ? prev
                : target,
        );
    }, [selectedDate]);

    const availabilityMap = useMemo(() => {
        const map = new Map<string, CalendarDateAvailability>();
        for (const item of dates) {
            map.set(item.date, item);
        }
        return map;
    }, [dates]);

    const minMonthKey = todayDate.slice(0, 7);
    const maxMonthKey = maxAdvanceDate.slice(0, 7);
    const currentMonthKey = toMonthKey(visibleMonth.year, visibleMonth.month);

    const canGoPrev = currentMonthKey > minMonthKey;
    const canGoNext = currentMonthKey < maxMonthKey;

    const cells = useMemo(() => {
        const { year, month } = visibleMonth;
        const firstDayWeekday = new Date(
            Date.UTC(year, month - 1, 1),
        ).getUTCDay();
        const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

        const result: Array<
            | { kind: 'blank'; key: string }
            | {
                  kind: 'day';
                  key: string;
                  dateStr: string;
                  dayNumber: number;
              }
        > = [];

        for (let i = 0; i < firstDayWeekday; i++) {
            result.push({ kind: 'blank', key: `lead-${i}` });
        }

        const monthStr = String(month).padStart(2, '0');
        for (let day = 1; day <= daysInMonth; day++) {
            const dateStr = `${year}-${monthStr}-${String(day).padStart(2, '0')}`;
            result.push({
                kind: 'day',
                key: dateStr,
                dateStr,
                dayNumber: day,
            });
        }

        const remainder = result.length % 7;
        if (remainder !== 0) {
            const trailing = 7 - remainder;
            for (let i = 0; i < trailing; i++) {
                result.push({ kind: 'blank', key: `trail-${i}` });
            }
        }

        return result;
    }, [visibleMonth]);

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                    {formatMonthHeading(visibleMonth.year, visibleMonth.month)}
                </h3>
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        aria-label="Previous month"
                        disabled={!canGoPrev}
                        onClick={() =>
                            setVisibleMonth((prev) =>
                                addMonths(prev.year, prev.month, -1),
                            )
                        }
                        className="flex size-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                        <ChevronLeft className="size-4" />
                    </button>
                    <button
                        type="button"
                        aria-label="Next month"
                        disabled={!canGoNext}
                        onClick={() =>
                            setVisibleMonth((prev) =>
                                addMonths(prev.year, prev.month, 1),
                            )
                        }
                        className="flex size-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                        <ChevronRight className="size-4" />
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS.map((day) => (
                    <div
                        key={day}
                        className="py-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase"
                    >
                        {day}
                    </div>
                ))}

                {cells.map((cell) => {
                    if (cell.kind === 'blank') {
                        return (
                            <div
                                key={cell.key}
                                aria-hidden="true"
                                className="min-h-[42px]"
                            />
                        );
                    }

                    const { dateStr, dayNumber } = cell;
                    const inWindow =
                        dateStr >= todayDate && dateStr <= maxAdvanceDate;
                    const info = inWindow
                        ? availabilityMap.get(dateStr)
                        : undefined;
                    const dayStatus = inWindow
                        ? (info?.status ?? 'closed')
                        : 'out_of_range';

                    const isSelected = selectedDate === dateStr;
                    const isToday = dateStr === todayDate;
                    const isAvailable = dayStatus === 'open';
                    const isFull = dayStatus === 'full';
                    const isClosedInWindow = dayStatus === 'closed';
                    const isDisabled = !isAvailable;

                    return (
                        <button
                            key={cell.key}
                            type="button"
                            disabled={isDisabled}
                            aria-disabled={isDisabled}
                            aria-current={isSelected ? 'date' : undefined}
                            title={
                                isFull
                                    ? 'Fully booked'
                                    : isClosedInWindow
                                      ? 'Closed'
                                      : undefined
                            }
                            onClick={() => onSelectDate(dateStr)}
                            className={`relative flex min-h-[42px] flex-col items-center justify-center rounded-xl text-sm tabular-nums transition-all ${
                                isSelected
                                    ? 'font-bold text-white shadow-xs'
                                    : isAvailable
                                      ? 'font-semibold text-slate-900 hover:bg-slate-100 hover:ring-1 hover:ring-slate-300'
                                      : isFull
                                        ? 'cursor-not-allowed bg-slate-50 font-medium text-slate-400'
                                        : 'cursor-not-allowed text-slate-300'
                            } ${
                                isToday && !isSelected
                                    ? 'ring-1 ring-slate-300'
                                    : ''
                            }`}
                            style={
                                isSelected
                                    ? { backgroundColor: accentColor }
                                    : undefined
                            }
                        >
                            <span
                                className={
                                    isClosedInWindow && !isSelected
                                        ? 'line-through decoration-slate-300'
                                        : undefined
                                }
                            >
                                {dayNumber}
                            </span>

                            {!isSelected && isAvailable && (
                                <span
                                    aria-hidden="true"
                                    className="mt-0.5 size-1 rounded-full"
                                    style={{ backgroundColor: accentColor }}
                                />
                            )}
                            {!isSelected && isFull && (
                                <span
                                    aria-hidden="true"
                                    className="mt-0.5 size-1 rounded-full bg-amber-400"
                                />
                            )}
                        </button>
                    );
                })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1.5">
                        <span
                            className="size-1.5 rounded-full"
                            style={{ backgroundColor: accentColor }}
                        />
                        Available
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="size-1.5 rounded-full bg-amber-400" />
                        Full
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-400">
                        <span className="line-through">12</span>
                        Closed
                    </span>
                </div>
                <span className="text-slate-400">
                    Booking open through{' '}
                    {formatShortBoundaryDate(maxAdvanceDate)}
                </span>
            </div>
        </div>
    );
}
