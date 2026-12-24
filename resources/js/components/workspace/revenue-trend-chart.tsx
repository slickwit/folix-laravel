import {
    Area,
    AreaChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { formatMinorAmount } from '@/components/workspace/format-money';
import type { DashboardTrendPoint } from '@/types';

type RevenueTrendChartProps = {
    data: DashboardTrendPoint[];
    currency: string;
    rangeLabel: string;
    serviceRecordsLabel: string;
};

type TooltipPayloadItem = {
    payload?: DashboardTrendPoint;
};

function formatCompactAxisValue(value: number, currency: string): string {
    const symbol = currency === 'PHP' ? '₱' : `${currency} `;

    if (value >= 1000) {
        const k = value / 1000;
        return `${symbol}${Number.isInteger(k) ? k : k.toFixed(1)}k`;
    }

    return `${symbol}${value}`;
}

function CustomTooltip({
    active,
    payload,
    currency,
    serviceRecordsLabel,
}: {
    active?: boolean;
    payload?: TooltipPayloadItem[];
    currency: string;
    serviceRecordsLabel: string;
}) {
    if (!active || !payload || payload.length === 0) {
        return null;
    }

    const point = payload[0]?.payload;

    if (!point) {
        return null;
    }

    return (
        <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
            <p className="font-semibold text-foreground">
                {point.label} ({point.date})
            </p>
            <div className="mt-1.5 flex flex-col gap-1">
                <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">
                        Confirmed revenue
                    </span>
                    <span className="font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                        {formatMinorAmount(point.revenueMinor, currency)}
                    </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">
                        {serviceRecordsLabel}
                    </span>
                    <span className="font-medium text-foreground tabular-nums">
                        {point.visitsCount}
                    </span>
                </div>
            </div>
        </div>
    );
}

export function RevenueTrendChart({
    data,
    currency,
    rangeLabel,
    serviceRecordsLabel,
}: RevenueTrendChartProps) {
    const hasRevenue = data.some((point) => point.revenueMinor > 0);
    const hasVisits = data.some((point) => point.visitsCount > 0);

    return (
        <Card>
            <CardHeader>
                <CardTitle>Revenue &amp; Activity Trend</CardTitle>
                <CardDescription>
                    Daily confirmed revenue ({rangeLabel}) with{' '}
                    {serviceRecordsLabel.toLowerCase()} in tooltip
                </CardDescription>
            </CardHeader>
            <CardContent>
                {!hasRevenue && !hasVisits ? (
                    <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                        No confirmed revenue or{' '}
                        {serviceRecordsLabel.toLowerCase()} recorded in this
                        period yet.
                    </div>
                ) : (
                    <div className="h-[280px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart
                                data={data}
                                margin={{
                                    top: 8,
                                    right: 12,
                                    left: 4,
                                    bottom: 0,
                                }}
                            >
                                <defs>
                                    <linearGradient
                                        id="folixRevenueFill"
                                        x1="0"
                                        y1="0"
                                        x2="0"
                                        y2="1"
                                    >
                                        <stop
                                            offset="5%"
                                            stopColor="#10B981"
                                            stopOpacity={0.28}
                                        />
                                        <stop
                                            offset="95%"
                                            stopColor="#10B981"
                                            stopOpacity={0.02}
                                        />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid
                                    vertical={false}
                                    strokeDasharray="3 3"
                                    stroke="var(--border)"
                                />
                                <XAxis
                                    dataKey="label"
                                    axisLine={false}
                                    tickLine={false}
                                    minTickGap={24}
                                    tick={{
                                        fill: 'var(--muted-foreground)',
                                        fontSize: 12,
                                    }}
                                />
                                <YAxis
                                    axisLine={false}
                                    tickLine={false}
                                    width={64}
                                    tickFormatter={(value: number) =>
                                        formatCompactAxisValue(value, currency)
                                    }
                                    tick={{
                                        fill: 'var(--muted-foreground)',
                                        fontSize: 12,
                                    }}
                                />
                                <Tooltip
                                    cursor={{
                                        stroke: '#10B981',
                                        strokeDasharray: '3 3',
                                    }}
                                    content={
                                        <CustomTooltip
                                            currency={currency}
                                            serviceRecordsLabel={
                                                serviceRecordsLabel
                                            }
                                        />
                                    }
                                />
                                <Area
                                    type="monotone"
                                    dataKey="revenueMajor"
                                    stroke="#059669"
                                    strokeWidth={2}
                                    fillOpacity={1}
                                    fill="url(#folixRevenueFill)"
                                    activeDot={{
                                        r: 5,
                                        fill: '#10B981',
                                        stroke: 'var(--background)',
                                        strokeWidth: 2,
                                    }}
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
