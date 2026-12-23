import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { formatMinorAmount } from '@/components/workspace/format-money';
import type { DashboardMethodTotal } from '@/types';

type PaymentMethodMixCardProps = {
    methods: DashboardMethodTotal[];
    currency: string;
    confirmedTotalMinor: number;
    rangeLabel: string;
};

export function PaymentMethodMixCard({
    methods,
    currency,
    confirmedTotalMinor,
    rangeLabel,
}: PaymentMethodMixCardProps) {
    return (
        <Card>
            <CardHeader>
                <CardTitle>Payment Method Mix</CardTitle>
                <CardDescription>
                    Share of confirmed revenue ({rangeLabel})
                </CardDescription>
            </CardHeader>
            <CardContent>
                {confirmedTotalMinor === 0 ? (
                    <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed px-4 text-center text-sm text-muted-foreground">
                        No confirmed payments in this period yet.
                    </div>
                ) : (
                    <ul className="flex flex-col gap-4">
                        {methods.map((method) => {
                            const widthPercent = Math.min(
                                100,
                                Math.max(0, method.sharePercent),
                            );

                            return (
                                <li
                                    key={method.key}
                                    className="flex flex-col gap-1.5"
                                >
                                    <div className="flex items-baseline justify-between gap-3 text-sm">
                                        <div className="min-w-0">
                                            <span className="font-medium text-foreground">
                                                {method.label}
                                            </span>
                                            <span className="ml-2 text-xs text-muted-foreground tabular-nums">
                                                {method.count}{' '}
                                                {method.count === 1
                                                    ? 'txn'
                                                    : 'txns'}
                                            </span>
                                        </div>

                                        <div className="flex shrink-0 items-baseline gap-2 tabular-nums">
                                            <span className="text-xs text-muted-foreground">
                                                {method.sharePercent.toFixed(1)}
                                                %
                                            </span>
                                            <span className="font-semibold text-foreground">
                                                {formatMinorAmount(
                                                    method.totalMinor,
                                                    currency,
                                                )}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                                        <div
                                            className="h-full rounded-full bg-emerald-500 transition-[width] duration-300 dark:bg-emerald-400"
                                            style={{
                                                width: `${widthPercent}%`,
                                            }}
                                        />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </CardContent>
        </Card>
    );
}
