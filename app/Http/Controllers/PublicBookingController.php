<?php

namespace App\Http\Controllers;

use App\Models\IntakeForm;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\ServiceCatalogItem;
use App\Services\OnlineBooking\AvailabilityService;
use App\Services\OnlineBooking\IcsGenerator;
use App\Services\OnlineBooking\SubmitOnlineBookingService;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class PublicBookingController extends Controller
{
    public function show(
        Request $request,
        string $slug,
        AvailabilityService $availability,
        OrganizationContext $organizationContext,
    ): Response {
        $normalizedSlug = strtolower(trim($slug));
        $setting = OnlineBookingSetting::query()
            ->with(['organization.media'])
            ->where('slug', $normalizedSlug)
            ->first();

        if ($setting === null) {
            return Inertia::render('booking/show', [
                'status' => 'not_found',
                'organization' => null,
                'setting' => null,
                'services' => [],
                'initialDates' => [],
                'intakeUrl' => null,
                'sourceChannel' => null,
                'todayStatus' => null,
            ])->withViewData([
                'ogMeta' => [
                    'title' => 'Booking Link Not Found | Folix Desk',
                    'description' => 'This online booking link could not be found.',
                    'url' => url()->current(),
                ],
            ]);
        }

        $organization = $setting->organization;
        $isPaused = ! $setting->is_enabled || ! $organization->hasActiveAccess();

        $ogMeta = [
            'title' => "{$organization->name} — Book Online | Folix Desk",
            'description' => $setting->headline ?: ($setting->welcome_message ?: "Book an appointment online with {$organization->name}."),
            'url' => route('public.booking.show', ['slug' => $setting->slug]),
            'image' => $organization->logoHeaderUrl() ?: asset('images/folix-logo.png'),
        ];

        $orgPayload = [
            'name' => $organization->name,
            'slogan' => $organization->slogan,
            'address' => $organization->resolvedAddress(),
            'phone' => $organization->resolvedPhone(),
            'logoUrl' => $organization->logoUrl(),
            'logoThumbUrl' => $organization->logoThumbUrl(),
            'timezone' => $organization->timezone ?: 'Asia/Manila',
            'currency' => $organization->default_currency ?: 'PHP',
        ];

        if ($isPaused) {
            return Inertia::render('booking/show', [
                'status' => 'paused',
                'organization' => $orgPayload,
                'setting' => [
                    'slug' => $setting->slug,
                    'accentColor' => $setting->accent_color ?: OnlineBookingSetting::DEFAULT_ACCENT_COLOR,
                    'headline' => $setting->headline,
                ],
                'services' => [],
                'initialDates' => [],
                'intakeUrl' => null,
                'sourceChannel' => null,
                'todayStatus' => null,
            ])->withViewData(['ogMeta' => $ogMeta]);
        }

        $services = $organizationContext->run($organization->id, static function () use ($setting): array {
            return ServiceCatalogItem::query()
                ->active()
                ->where('is_bookable_online', true)
                ->orderBy('category')
                ->orderBy('name')
                ->get()
                ->map(static fn (ServiceCatalogItem $item): array => [
                    'id' => $item->id,
                    'name' => $item->name,
                    'category' => $item->category,
                    'description' => $item->description,
                    'priceMinor' => (int) $item->default_price_minor,
                    'durationMinutes' => $item->effectiveBookingDurationMinutes($setting->default_duration_minutes),
                ])
                ->values()
                ->all();
        });

        $intakeUrl = null;
        if ($setting->link_intake_form) {
            $publishedToken = $organizationContext->run(
                $organization->id,
                static fn (): ?string => IntakeForm::query()
                    ->where('status', IntakeForm::STATUS_PUBLISHED)
                    ->orderByDesc('updated_at')
                    ->value('public_token'),
            );

            if (is_string($publishedToken) && $publishedToken !== '') {
                $intakeUrl = route('intake.show', ['intakeForm' => $publishedToken]);
            }
        }

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $nowLocal = CarbonImmutable::now($timezone);
        $weekdayKey = strtolower($nowLocal->format('D'));
        $weeklyHours = $setting->resolvedWeeklyHours();
        $todayRule = $weeklyHours[$weekdayKey] ?? null;
        $isBlockedToday = in_array($nowLocal->format('Y-m-d'), $setting->resolvedBlockedDates(), true);
        $todayOpen = ! $isBlockedToday && $todayRule !== null && $todayRule['enabled'];

        $rawSource = strtolower(trim((string) $request->query('src', '')));
        $sourceChannel = in_array($rawSource, OnlineBookingRequest::SOURCE_CHANNELS, true)
            ? $rawSource
            : null;

        $maxAdvanceDays = max(1, (int) $setting->max_advance_days);
        $todayDateStr = $nowLocal->format('Y-m-d');
        $maxAdvanceDateStr = $nowLocal->startOfDay()->addDays($maxAdvanceDays)->format('Y-m-d');

        $initialDates = $availability->getAvailableDates(
            $organization,
            $setting,
            null,
            $maxAdvanceDays,
        );

        return Inertia::render('booking/show', [
            'status' => 'open',
            'organization' => $orgPayload,
            'setting' => [
                'slug' => $setting->slug,
                'bookingMode' => $setting->booking_mode,
                'headline' => $setting->headline ?: 'Book your visit online',
                'welcomeMessage' => $setting->welcome_message,
                'accentColor' => $setting->accent_color ?: OnlineBookingSetting::DEFAULT_ACCENT_COLOR,
                'showPrices' => (bool) $setting->show_prices,
                'requireEmail' => (bool) $setting->require_email,
                'confirmationNote' => $setting->confirmation_note,
                'maxAdvanceDays' => $maxAdvanceDays,
                'minLeadTimeMinutes' => (int) $setting->min_lead_time_minutes,
                'todayDate' => $todayDateStr,
                'maxAdvanceDate' => $maxAdvanceDateStr,
            ],
            'services' => $services,
            'initialDates' => $initialDates,
            'intakeUrl' => $intakeUrl,
            'sourceChannel' => $sourceChannel,
            'todayStatus' => [
                'isOpen' => $todayOpen,
                'label' => $todayOpen
                    ? 'Open today · '.CarbonImmutable::createFromFormat('H:i', $todayRule['start'], $timezone)?->format('g:i A')
                        .' – '.CarbonImmutable::createFromFormat('H:i', $todayRule['end'], $timezone)?->format('g:i A')
                    : 'Closed today',
            ],
        ])->withViewData(['ogMeta' => $ogMeta]);
    }

    public function slots(
        Request $request,
        string $slug,
        AvailabilityService $availability,
    ): JsonResponse {
        $setting = OnlineBookingSetting::query()
            ->with('organization')
            ->where('slug', strtolower(trim($slug)))
            ->first();

        if ($setting === null || ! $setting->is_enabled || ! $setting->organization->hasActiveAccess()) {
            return response()->json([
                'slots' => [],
                'dates' => [],
                'next_available' => null,
            ]);
        }

        $validated = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'service_id' => ['nullable', 'string', 'max:36'],
        ]);

        $organization = $setting->organization;
        $service = null;

        if (isset($validated['service_id']) && is_string($validated['service_id']) && $validated['service_id'] !== '') {
            $service = ServiceCatalogItem::withoutGlobalScopes()
                ->where('organization_id', $organization->id)
                ->where('is_active', true)
                ->where('is_bookable_online', true)
                ->find($validated['service_id']);
        }

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $dateLocal = CarbonImmutable::createFromFormat('Y-m-d', $validated['date'], $timezone);
        if (! $dateLocal instanceof CarbonImmutable) {
            return response()->json(['slots' => [], 'next_available' => null], 422);
        }
        $dateLocal = $dateLocal->startOfDay();

        $slots = $availability->getSlotsForDate($organization, $setting, $service, $dateLocal);
        $hasOpenSlot = false;
        foreach ($slots as $slot) {
            if ($slot['available']) {
                $hasOpenSlot = true;
                break;
            }
        }

        $nextAvailable = $hasOpenSlot
            ? null
            : $availability->findNextAvailableSlot($organization, $setting, $service, $dateLocal->addDay());

        $payload = [
            'date' => $dateLocal->format('Y-m-d'),
            'slots' => $slots,
            'next_available' => $nextAvailable,
        ];

        if ($request->boolean('include_dates')) {
            $payload['dates'] = $availability->getAvailableDates(
                $organization,
                $setting,
                $service,
                max(1, (int) $setting->max_advance_days),
            );
        }

        return response()->json($payload);
    }

    public function store(
        Request $request,
        string $slug,
        SubmitOnlineBookingService $submitService,
        IcsGenerator $icsGenerator,
        OrganizationContext $organizationContext,
    ): JsonResponse {
        $setting = OnlineBookingSetting::query()
            ->with('organization')
            ->where('slug', strtolower(trim($slug)))
            ->first();

        if ($setting === null || ! $setting->is_enabled || ! $setting->organization->hasActiveAccess()) {
            return response()->json([
                'message' => 'Online booking is currently unavailable.',
            ], 404);
        }

        // Invisible honeypot check: reject automated bots without exposing internals.
        if (trim((string) $request->input('company_website', '')) !== '') {
            throw ValidationException::withMessages([
                'slot' => 'Unable to process your request right now. Please try again.',
            ]);
        }

        $validated = $request->validate([
            'service_id' => ['required', 'string', 'max:36'],
            'date' => ['required', 'date_format:Y-m-d'],
            'time' => ['required', 'regex:/^\d{2}:\d{2}$/'],
            'client_name' => ['required', 'string', 'min:2', 'max:160'],
            'client_phone' => ['required', 'string', 'min:7', 'max:40'],
            'client_email' => [$setting->require_email ? 'required' : 'nullable', 'email', 'max:190'],
            'client_notes' => ['nullable', 'string', 'max:500'],
            'source_channel' => ['nullable', 'string', 'max:32'],
            'idempotency_key' => ['nullable', 'string', 'max:100'],
        ]);

        $organization = $setting->organization;

        /** @var array{service_id: string, date: string, time: string, client_name: string, client_phone: string, client_email?: string|null, client_notes?: string|null, source_channel?: string|null, idempotency_key?: string|null} $payload */
        $payload = [
            'service_id' => (string) $validated['service_id'],
            'date' => (string) $validated['date'],
            'time' => (string) $validated['time'],
            'client_name' => (string) $validated['client_name'],
            'client_phone' => (string) $validated['client_phone'],
            'client_email' => isset($validated['client_email']) && is_string($validated['client_email']) ? $validated['client_email'] : null,
            'client_notes' => isset($validated['client_notes']) && is_string($validated['client_notes']) ? $validated['client_notes'] : null,
            'source_channel' => isset($validated['source_channel']) && is_string($validated['source_channel']) ? $validated['source_channel'] : null,
            'idempotency_key' => isset($validated['idempotency_key']) && is_string($validated['idempotency_key']) ? $validated['idempotency_key'] : null,
        ];

        $booking = $submitService->submit($organization, $payload);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $startLocal = $booking->requested_start_at->setTimezone($timezone);

        $intakeUrl = null;
        if ($setting->link_intake_form) {
            $token = $organizationContext->run(
                $organization->id,
                static fn (): ?string => IntakeForm::query()
                    ->where('status', IntakeForm::STATUS_PUBLISHED)
                    ->orderByDesc('updated_at')
                    ->value('public_token'),
            );
            if (is_string($token) && $token !== '') {
                $intakeUrl = route('intake.show', ['intakeForm' => $token]);
            }
        }

        return response()->json([
            'booking' => [
                'reference_code' => $booking->reference_code,
                'status' => $booking->status,
                'service_name' => $booking->service_name_snapshot,
                'duration_minutes' => $booking->duration_minutes,
                'price_minor' => $setting->show_prices ? $booking->service_price_minor : null,
                'date_label' => $startLocal->format('l, M j, Y'),
                'time_label' => $startLocal->format('g:i A'),
                'client_name' => $booking->client_name,
                'ics_url' => $booking->signedIcsUrl($setting->slug),
                'google_calendar_url' => $icsGenerator->googleCalendarUrl($booking, $organization, $setting),
                'intake_url' => $intakeUrl,
                'confirmation_note' => $setting->confirmation_note,
            ],
        ], 201);
    }

    public function downloadIcs(
        string $slug,
        string $referenceCode,
        IcsGenerator $icsGenerator,
    ): HttpResponse {
        $setting = OnlineBookingSetting::query()
            ->with('organization')
            ->where('slug', strtolower(trim($slug)))
            ->firstOrFail();

        $booking = OnlineBookingRequest::query()
            ->where('organization_id', $setting->organization_id)
            ->where('reference_code', strtoupper(trim($referenceCode)))
            ->firstOrFail();

        $ics = $icsGenerator->generate($booking, $setting->organization, $setting);
        $filename = strtolower($booking->reference_code).'.ics';

        return response($ics, 200, [
            'Content-Type' => 'text/calendar; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }
}
