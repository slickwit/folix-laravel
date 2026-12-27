<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Client;
use App\Models\CounterSale;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use Carbon\CarbonImmutable;

final class DesktopBootstrapService
{
    public function __construct(
        private DesktopPayloadSerializer $serializer,
        private ModuleAccessService $modules,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function build(Organization $organization, ?CarbonImmutable $since, ?User $actor = null): array
    {
        $serverTime = CarbonImmutable::now('UTC');
        $isDelta = $since !== null;
        $includeCost = $actor instanceof User && $actor->can('manage', [Product::class, $organization]);

        if (! $isDelta) {
            return $this->buildInitial($organization, $serverTime, $includeCost);
        }

        return $this->buildDelta($organization, $serverTime, $since, $includeCost);
    }

    /**
     * @return array<string, mixed>
     */
    private function buildInitial(Organization $organization, CarbonImmutable $serverTime, bool $includeCost): array
    {
        $windowStart = $serverTime->subDays(30);
        $windowEnd = $serverTime->addDays(60);

        $providers = $organization->users()
            ->where('users.is_active', true)
            ->orderBy('users.name')
            ->get(['users.id', 'users.name', 'users.is_active', 'users.updated_at']);

        $services = ServiceCatalogItem::query()
            ->active()
            ->orderBy('name')
            ->get();

        $clients = Client::query()
            ->whereNull('archived_at')
            ->orderBy('display_name')
            ->get();

        $appointments = Appointment::query()
            ->whereBetween('scheduled_start_at', [$windowStart, $windowEnd])
            ->orderBy('scheduled_start_at')
            ->get();

        $serviceRecords = ServiceRecord::query()
            ->where('occurred_at', '>=', $windowStart)
            ->orderByDesc('occurred_at')
            ->get();

        $payments = Payment::query()
            ->whereRaw('COALESCE(paid_at, created_at) >= ?', [$windowStart])
            ->orderByDesc('created_at')
            ->get();

        $inventoryActive = $this->modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY);
        $checkoutActive = $this->modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT);

        $products = $inventoryActive
            ? Product::query()
                ->with('media')
                ->where('is_active', true)
                ->orderBy('name')
                ->get()
            : collect();

        $counterSales = $checkoutActive
            ? CounterSale::query()
                ->with(['items', 'payments'])
                ->where('completed_at', '>=', $windowStart)
                ->orderByDesc('completed_at')
                ->get()
            : collect();

        $appointmentIdsByRecord = $this->resolveAppointmentIdsByRecord(
            array_values($serviceRecords->map(static fn (ServiceRecord $record): string => $record->id)->all()),
        );

        return [
            'server_time' => $serverTime->toIso8601String(),
            'is_delta' => false,
            'organization' => $this->serializer->organization($organization),
            'providers' => $providers
                ->map(fn (User $member): array => $this->serializer->provider($member))
                ->values()
                ->all(),
            'services' => $services
                ->map(fn (ServiceCatalogItem $item): array => $this->serializer->service($item))
                ->values()
                ->all(),
            'clients' => $clients
                ->map(fn (Client $client): array => $this->serializer->client($client))
                ->values()
                ->all(),
            'appointments' => $appointments
                ->map(fn (Appointment $appointment): array => $this->serializer->appointment($appointment))
                ->values()
                ->all(),
            'service_records' => $serviceRecords
                ->map(fn (ServiceRecord $record): array => $this->serializer->serviceRecord(
                    $record,
                    $appointmentIdsByRecord[$record->id] ?? null,
                ))
                ->values()
                ->all(),
            'payments' => $payments
                ->map(fn (Payment $payment): array => $this->serializer->payment($payment, $organization))
                ->values()
                ->all(),
            'products' => $products
                ->map(fn (Product $product): array => $this->serializer->product($product, $includeCost))
                ->values()
                ->all(),
            'counter_sales' => $counterSales
                ->map(fn (CounterSale $sale): array => $this->serializer->counterSale($sale, $includeCost))
                ->values()
                ->all(),
            'deleted_ids' => [
                'providers' => [],
                'services' => [],
                'clients' => [],
                'appointments' => [],
                'service_records' => [],
                'payments' => [],
                'products' => [],
                'counter_sales' => [],
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function buildDelta(
        Organization $organization,
        CarbonImmutable $serverTime,
        CarbonImmutable $since,
        bool $includeCost,
    ): array {
        $orgUpdated = $organization->updated_at !== null && $organization->updated_at->utc()->gt($since);

        $allChangedProviders = $organization->users()
            ->where('users.updated_at', '>', $since)
            ->orderBy('users.name')
            ->get(['users.id', 'users.name', 'users.is_active', 'users.updated_at']);

        $activeProviders = $allChangedProviders->filter(static fn (User $member): bool => $member->isActive());
        $deletedProviderIds = $allChangedProviders
            ->reject(static fn (User $member): bool => $member->isActive())
            ->map(static fn (User $member): string => (string) $member->id)
            ->values()
            ->all();

        $allChangedServices = ServiceCatalogItem::query()
            ->where('updated_at', '>', $since)
            ->orderBy('name')
            ->get();

        $activeServices = $allChangedServices->filter(static fn (ServiceCatalogItem $item): bool => (bool) $item->is_active);
        $deletedServiceIds = $allChangedServices
            ->reject(static fn (ServiceCatalogItem $item): bool => (bool) $item->is_active)
            ->pluck('id')
            ->values()
            ->all();

        $allChangedClients = Client::query()
            ->where('updated_at', '>', $since)
            ->orWhere(static function ($query) use ($since): void {
                $query->whereNotNull('archived_at')->where('archived_at', '>', $since);
            })
            ->orderBy('display_name')
            ->get();

        $activeClients = $allChangedClients->reject(static fn (Client $client): bool => $client->isArchived());
        $deletedClientIds = $allChangedClients
            ->filter(static fn (Client $client): bool => $client->isArchived())
            ->pluck('id')
            ->values()
            ->all();

        $appointments = Appointment::query()
            ->where('updated_at', '>', $since)
            ->orderBy('scheduled_start_at')
            ->get();

        $serviceRecords = ServiceRecord::query()
            ->where('updated_at', '>', $since)
            ->orderByDesc('occurred_at')
            ->get();

        $payments = Payment::query()
            ->where('updated_at', '>', $since)
            ->orderByDesc('created_at')
            ->get();

        $inventoryActive = $this->modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY);
        $checkoutActive = $this->modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT);

        $activeProducts = collect();
        $deletedProductIds = [];
        if ($inventoryActive) {
            $allChangedProducts = Product::withTrashed()
                ->with('media')
                ->where(static function ($query) use ($since): void {
                    $query->where('updated_at', '>', $since)
                        ->orWhere('deleted_at', '>', $since);
                })
                ->orderBy('name')
                ->get();

            $activeProducts = $allChangedProducts->filter(
                static fn (Product $product): bool => ! $product->trashed() && (bool) $product->is_active,
            );
            $deletedProductIds = $allChangedProducts
                ->filter(static fn (Product $product): bool => $product->trashed() || ! $product->is_active)
                ->pluck('id')
                ->values()
                ->all();
        }

        $counterSales = $checkoutActive
            ? CounterSale::query()
                ->with(['items', 'payments'])
                ->where('updated_at', '>', $since)
                ->orderByDesc('completed_at')
                ->get()
            : collect();

        $appointmentIdsByRecord = $this->resolveAppointmentIdsByRecord(
            array_values($serviceRecords->map(static fn (ServiceRecord $record): string => $record->id)->all()),
        );

        return [
            'server_time' => $serverTime->toIso8601String(),
            'is_delta' => true,
            'organization' => $orgUpdated ? $this->serializer->organization($organization) : null,
            'providers' => $activeProviders
                ->map(fn (User $member): array => $this->serializer->provider($member))
                ->values()
                ->all(),
            'services' => $activeServices
                ->map(fn (ServiceCatalogItem $item): array => $this->serializer->service($item))
                ->values()
                ->all(),
            'clients' => $activeClients
                ->map(fn (Client $client): array => $this->serializer->client($client))
                ->values()
                ->all(),
            'appointments' => $appointments
                ->map(fn (Appointment $appointment): array => $this->serializer->appointment($appointment))
                ->values()
                ->all(),
            'service_records' => $serviceRecords
                ->map(fn (ServiceRecord $record): array => $this->serializer->serviceRecord(
                    $record,
                    $appointmentIdsByRecord[$record->id] ?? null,
                ))
                ->values()
                ->all(),
            'payments' => $payments
                ->map(fn (Payment $payment): array => $this->serializer->payment($payment, $organization))
                ->values()
                ->all(),
            'products' => $activeProducts
                ->map(fn (Product $product): array => $this->serializer->product($product, $includeCost))
                ->values()
                ->all(),
            'counter_sales' => $counterSales
                ->map(fn (CounterSale $sale): array => $this->serializer->counterSale($sale, $includeCost))
                ->values()
                ->all(),
            'deleted_ids' => [
                'providers' => $deletedProviderIds,
                'services' => $deletedServiceIds,
                'clients' => $deletedClientIds,
                'appointments' => [],
                'service_records' => [],
                'payments' => [],
                'products' => $deletedProductIds,
                'counter_sales' => [],
            ],
        ];
    }

    /**
     * @param  list<string>  $serviceRecordIds
     * @return array<string, string>
     */
    private function resolveAppointmentIdsByRecord(array $serviceRecordIds): array
    {
        if ($serviceRecordIds === []) {
            return [];
        }

        $appointments = Appointment::query()
            ->whereIn('service_record_id', $serviceRecordIds)
            ->get(['id', 'service_record_id']);

        $map = [];
        foreach ($appointments as $appointment) {
            if (is_string($appointment->service_record_id) && $appointment->service_record_id !== '') {
                $map[$appointment->service_record_id] = $appointment->id;
            }
        }

        return $map;
    }
}
