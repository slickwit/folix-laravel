<?php

namespace Database\Seeders;

use App\Models\OnlineBookingRequest;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Services\OnlineBooking\BookingSlugService;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;

class DemoOnlineBookingSeeder extends Seeder
{
    public function run(): void
    {
        $user = User::query()->where('email', 'test@example.com')->first();
        if (! $user instanceof User) {
            $this->command?->warn('User test@example.com not found. Skipping DemoOnlineBookingSeeder.');

            return;
        }

        /** @var Organization|null $organization */
        $organization = $user->organizations()->first();
        if (! $organization instanceof Organization) {
            $this->command?->warn('No organization found for test@example.com. Skipping DemoOnlineBookingSeeder.');

            return;
        }

        app(BookingSlugService::class)->ensureSettingsForOrganization($organization);

        $services = app(OrganizationContext::class)->run(
            $organization->id,
            static fn () => ServiceCatalogItem::query()
                ->where('is_active', true)
                ->orderBy('name')
                ->get(['id', 'name', 'default_price_minor', 'default_duration_minutes']),
        );

        if ($services->isEmpty()) {
            $this->command?->warn('No active services found for test@example.com org. Skipping DemoOnlineBookingSeeder.');

            return;
        }

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $baseDay = CarbonImmutable::now($timezone)->addDay()->startOfDay();

        $names = [
            'Maria Santos', 'Juan Dela Cruz', 'Angela Reyes', 'Carlo Mendoza', 'Bea Villanueva',
            'Paolo Bautista', 'Camille Ramos', 'Miguel Torres', 'Sofia Lim', 'Rafael Garcia',
            'Hannah Aquino', 'Gabriel Flores', 'Jasmine Ocampo', 'Nathaniel Tan', 'Nicole Castillo',
            'Daniel Navarro', 'Patricia Rivera', 'Joshua Cruz', 'Katrina Morales', 'Kevin Gonzales',
        ];
        $channels = OnlineBookingRequest::SOURCE_CHANNELS;
        $slotHours = [9, 10, 11, 13, 14, 15, 16, 17];

        $created = 0;

        for ($i = 1; $i <= 50; $i++) {
            $idempotencyKey = sprintf('demo:online-booking:%02d', $i);
            if (OnlineBookingRequest::query()
                ->where('organization_id', $organization->id)
                ->where('idempotency_key', $idempotencyKey)
                ->exists()) {
                continue;
            }

            $service = $services[($i - 1) % $services->count()];
            $dayOffset = intdiv($i - 1, count($slotHours));
            $day = $baseDay->addDays($dayOffset);
            if ($day->isSunday()) {
                $day = $day->addDay();
            }

            $hour = $slotHours[($i - 1) % count($slotHours)];
            $minute = ($i % 2 === 0) ? 30 : 0;
            $duration = (int) ($service->default_duration_minutes ?: 30);

            $startLocal = $day->setTime($hour, $minute, 0);
            $endLocal = $startLocal->addMinutes($duration);

            $name = $names[($i - 1) % count($names)];
            $phone = sprintf('+63 917 %03d %04d', 100 + $i, 1000 + $i);
            $refCode = sprintf('FLX-2612-D%03d', $i);

            OnlineBookingRequest::query()->create([
                'organization_id' => $organization->id,
                'reference_code' => $refCode,
                'idempotency_key' => $idempotencyKey,
                'service_id' => $service->id,
                'service_name_snapshot' => $service->name,
                'service_price_minor' => (int) $service->default_price_minor,
                'duration_minutes' => $duration,
                'client_name' => $name,
                'client_phone' => $phone,
                'client_email' => $i % 3 === 0 ? null : strtolower(str_replace(' ', '.', $name)).'@example.com',
                'client_notes' => $i % 4 === 0 ? 'Prefers afternoon slot if possible.' : null,
                'requested_start_at' => $startLocal->utc(),
                'requested_end_at' => $endLocal->utc(),
                'status' => OnlineBookingRequest::STATUS_PENDING,
                'source_channel' => $channels[($i - 1) % count($channels)],
                'handled_at' => null,
            ]);

            $created++;
        }

        $this->command?->info("Seeded {$created} demo online booking requests for {$organization->name}.");
    }
}
