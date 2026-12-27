<?php

namespace App\Services;

use App\Models\CounterSale;
use App\Models\CounterSaleItem;
use App\Models\Organization;
use App\Models\Product;
use Carbon\CarbonImmutable;

final class RetailReportService
{
    public function __construct(private ModuleAccessService $modules) {}

    /**
     * @return array{
     *     showSection: bool,
     *     canViewCost: bool,
     *     completedSlipsCount: int,
     *     voidedSlipsCount: int,
     *     retailGrossCentavos: int,
     *     retailVatExemptCentavos: int,
     *     retailDiscountsCentavos: int,
     *     retailRevenueCentavos: int,
     *     serviceSettlementCentavos: int,
     *     grandTotalCentavos: int,
     *     retailCogsCentavos: ?int,
     *     retailGrossProfitCentavos: ?int,
     *     retailMarginPercent: ?float,
     *     paymentsByMethod: array<string, array{count: int, totalMinor: int}>,
     *     dailyTotals: array<string, array{count: int, totalMinor: int, retailNetMinor: int}>,
     *     dailyVoidedCounts: array<string, int>,
     *     topProducts: list<array{
     *         productId: string,
     *         name: string,
     *         sku: ?string,
     *         unitsSold: int,
     *         revenueCentavos: int,
     *         cogsCentavos: ?int,
     *         grossProfitCentavos: ?int,
     *         marginPercent: ?float
     *     }>,
     *     inventoryAlerts: ?array{lowStockCount: int, outOfStockCount: int}
     * }
     */
    public function buildPeriodRollup(
        Organization $organization,
        CarbonImmutable $startUtc,
        CarbonImmutable $endUtc,
        bool $includeCost,
    ): array {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $inventoryActive = $this->modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY);
        $checkoutActive = $this->modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT);

        $completedSales = CounterSale::query()
            ->with(['items', 'payments'])
            ->where('status', CounterSale::STATUS_COMPLETED)
            ->whereBetween('completed_at', [$startUtc, $endUtc])
            ->get();

        $voidedSales = CounterSale::query()
            ->where('status', CounterSale::STATUS_VOIDED)
            ->whereRaw('COALESCE(voided_at, completed_at) BETWEEN ? AND ?', [$startUtc, $endUtc])
            ->get(['voided_at', 'completed_at']);

        $completedSlipsCount = $completedSales->count();
        $voidedSlipsCount = $voidedSales->count();

        $retailGross = 0;
        $retailVatExempt = 0;
        $retailDiscounts = 0;
        $retailNet = 0;
        $serviceSettlement = 0;
        $grandTotal = 0;
        $cogsTotal = 0;

        /** @var array<string, array{count: int, totalMinor: int}> $paymentsByMethod */
        $paymentsByMethod = [];
        /** @var array<string, array{count: int, totalMinor: int, retailNetMinor: int}> $dailyTotals */
        $dailyTotals = [];
        /** @var array<string, int> $dailyVoidedCounts */
        $dailyVoidedCounts = [];
        /** @var array<string, array{productId: string, name: string, sku: ?string, unitsSold: int, revenueCentavos: int, cogsCentavos: int}> $productAgg */
        $productAgg = [];

        foreach ($completedSales as $sale) {
            $retailGross += $sale->retail_gross_centavos;
            $retailVatExempt += $sale->retail_vat_exempt_centavos;
            $retailDiscounts += $sale->retail_discount_centavos;
            $retailNet += $sale->retail_net_centavos;
            $serviceSettlement += $sale->service_settlement_centavos;
            $grandTotal += $sale->grand_total_centavos;

            $dayKey = $sale->completed_at->setTimezone($timezone)->format('Y-m-d');
            if (! isset($dailyTotals[$dayKey])) {
                $dailyTotals[$dayKey] = ['count' => 0, 'totalMinor' => 0, 'retailNetMinor' => 0];
            }
            $dailyTotals[$dayKey]['count']++;
            $dailyTotals[$dayKey]['totalMinor'] += $sale->grand_total_centavos;
            $dailyTotals[$dayKey]['retailNetMinor'] += $sale->retail_net_centavos;

            foreach ($sale->payments as $payment) {
                $method = $payment->method;
                if (! isset($paymentsByMethod[$method])) {
                    $paymentsByMethod[$method] = ['count' => 0, 'totalMinor' => 0];
                }
                $paymentsByMethod[$method]['count']++;
                $paymentsByMethod[$method]['totalMinor'] += $payment->amount_centavos;
            }

            // Allocate slip's retail_net_centavos across retail/custom lines proportionally
            // so product net revenues reconcile cleanly with retail_net_centavos.
            $retailLines = [];
            foreach ($sale->items as $item) {
                if ($item->item_type === CounterSaleItem::TYPE_PRODUCT || $item->item_type === CounterSaleItem::TYPE_CUSTOM) {
                    $retailLines[] = $item;
                }
            }

            $allocatedNetByItemId = $this->allocateNetAcrossRetailLines($retailLines, $sale->retail_gross_centavos, $sale->retail_net_centavos);

            foreach ($retailLines as $item) {
                if ($item->item_type !== CounterSaleItem::TYPE_PRODUCT) {
                    continue;
                }

                $lineCogs = $item->quantity * $item->unit_cost_centavos;
                $cogsTotal += $lineCogs;
                $netLine = $allocatedNetByItemId[$item->id] ?? $item->line_total_centavos;

                $key = $item->product_id ?? ('name:'.$item->description);
                if (! isset($productAgg[$key])) {
                    $productAgg[$key] = [
                        'productId' => $item->product_id ?? $key,
                        'name' => $item->description,
                        'sku' => $item->sku_snapshot,
                        'unitsSold' => 0,
                        'revenueCentavos' => 0,
                        'cogsCentavos' => 0,
                    ];
                }

                $productAgg[$key]['unitsSold'] += $item->quantity;
                $productAgg[$key]['revenueCentavos'] += $netLine;
                $productAgg[$key]['cogsCentavos'] += $lineCogs;
            }
        }

        foreach ($voidedSales as $voidedSale) {
            $ts = $voidedSale->voided_at ?? $voidedSale->completed_at;
            $dayKey = $ts->setTimezone($timezone)->format('Y-m-d');
            $dailyVoidedCounts[$dayKey] = ($dailyVoidedCounts[$dayKey] ?? 0) + 1;
        }

        usort(
            $productAgg,
            static fn (array $a, array $b): int => ($b['revenueCentavos'] <=> $a['revenueCentavos'])
                ?: ($b['unitsSold'] <=> $a['unitsSold'])
                ?: strcmp($a['name'], $b['name']),
        );

        $topProducts = [];
        foreach (array_slice($productAgg, 0, 10) as $row) {
            $profit = $row['revenueCentavos'] - $row['cogsCentavos'];
            $margin = $row['revenueCentavos'] > 0
                ? round(($profit / $row['revenueCentavos']) * 100, 1)
                : null;

            $topProducts[] = [
                'productId' => $row['productId'],
                'name' => $row['name'],
                'sku' => $row['sku'],
                'unitsSold' => $row['unitsSold'],
                'revenueCentavos' => $row['revenueCentavos'],
                'cogsCentavos' => $includeCost ? $row['cogsCentavos'] : null,
                'grossProfitCentavos' => $includeCost ? $profit : null,
                'marginPercent' => $includeCost ? $margin : null,
            ];
        }

        $grossProfit = $retailNet - $cogsTotal;
        $marginPercent = $retailNet > 0 ? round(($grossProfit / $retailNet) * 100, 1) : null;

        $inventoryAlerts = $inventoryActive ? $this->inventoryAlerts() : null;
        $showSection = $checkoutActive || $inventoryActive || $completedSlipsCount > 0 || $voidedSlipsCount > 0;

        return [
            'showSection' => $showSection,
            'canViewCost' => $includeCost,
            'completedSlipsCount' => $completedSlipsCount,
            'voidedSlipsCount' => $voidedSlipsCount,
            'retailGrossCentavos' => $retailGross,
            'retailVatExemptCentavos' => $retailVatExempt,
            'retailDiscountsCentavos' => $retailDiscounts,
            'retailRevenueCentavos' => $retailNet,
            'serviceSettlementCentavos' => $serviceSettlement,
            'grandTotalCentavos' => $grandTotal,
            'retailCogsCentavos' => $includeCost ? $cogsTotal : null,
            'retailGrossProfitCentavos' => $includeCost ? $grossProfit : null,
            'retailMarginPercent' => $includeCost ? $marginPercent : null,
            'paymentsByMethod' => $paymentsByMethod,
            'dailyTotals' => $dailyTotals,
            'dailyVoidedCounts' => $dailyVoidedCounts,
            'topProducts' => $topProducts,
            'inventoryAlerts' => $inventoryAlerts,
        ];
    }

    /**
     * @return array{lowStockCount: int, outOfStockCount: int}
     */
    public function inventoryAlerts(): array
    {
        $lowStockCount = Product::query()
            ->where('is_active', true)
            ->where('track_inventory', true)
            ->where('stock_on_hand', '>', 0)
            ->whereColumn('stock_on_hand', '<=', 'low_stock_threshold')
            ->count();

        $outOfStockCount = Product::query()
            ->where('is_active', true)
            ->where('track_inventory', true)
            ->where('stock_on_hand', '<=', 0)
            ->count();

        return [
            'lowStockCount' => $lowStockCount,
            'outOfStockCount' => $outOfStockCount,
        ];
    }

    /**
     * @param  list<CounterSaleItem>  $lines
     * @return array<string, int>
     */
    private function allocateNetAcrossRetailLines(array $lines, int $grossTotal, int $netTotal): array
    {
        $allocated = [];
        if ($lines === []) {
            return $allocated;
        }

        if ($grossTotal <= 0 || $grossTotal === $netTotal) {
            foreach ($lines as $line) {
                $allocated[$line->id] = $grossTotal <= 0 ? 0 : $line->line_total_centavos;
            }

            return $allocated;
        }

        $remaining = $netTotal;
        $largestId = $lines[0]->id;
        $largestGross = $lines[0]->line_total_centavos;

        foreach ($lines as $line) {
            $share = (int) round(($line->line_total_centavos / $grossTotal) * $netTotal, 0, PHP_ROUND_HALF_UP);
            $allocated[$line->id] = $share;
            $remaining -= $share;

            if ($line->line_total_centavos > $largestGross) {
                $largestGross = $line->line_total_centavos;
                $largestId = $line->id;
            }
        }

        if ($remaining !== 0) {
            $allocated[$largestId] += $remaining;
        }

        return $allocated;
    }
}
