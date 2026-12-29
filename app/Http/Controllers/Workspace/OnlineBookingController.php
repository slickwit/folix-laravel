<?php

namespace App\Http\Controllers\Workspace;

use App\Enums\WorkspacePermission;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Services\OnlineBooking\AvailabilityService;
use App\Services\OnlineBooking\BookingSlugService;
use App\Services\OnlineBooking\OnlineBookingChecklistService;
use App\Services\OnlineBooking\OnlineBookingManagementService;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class OnlineBookingController extends Controller
{
    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        BookingSlugService $slugService,
        AvailabilityService $availability,
        OnlineBookingManagementService $management,
        OnlineBookingChecklistService $checklistService,
    ): Response {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless(
            $user instanceof User && $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization),
            403,
        );

        $setting = $slugService->ensureSettingsForOrganization($organization);
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $nowUtc = CarbonImmutable::now('UTC');
        $todayLocal = CarbonImmutable::now($timezone)->startOfDay();
        $tomorrowLocal = $todayLocal->addDay();

        $allowedStatuses = ['all', 'past_due', ...OnlineBookingRequest::STATUSES];
        $statusFilter = strtolower(trim((string) $request->query('status', 'pending')));
        if (! in_array($statusFilter, $allowedStatuses, true)) {
            $statusFilter = 'pending';
        }

        $allowedSources = ['all', ...OnlineBookingRequest::SOURCE_CHANNELS];
        $sourceFilter = strtolower(trim((string) $request->query('source', 'all')));
        if (! in_array($sourceFilter, $allowedSources, true)) {
            $sourceFilter = 'all';
        }

        $allowedDatePresets = ['all', 'today', 'tomorrow', 'next_7_days', 'past'];
        $datePreset = strtolower(trim((string) $request->query('date_preset', 'all')));
        if (! in_array($datePreset, $allowedDatePresets, true)) {
            $datePreset = 'all';
        }

        $parseDateFilter = static function (string $raw) use ($timezone): ?CarbonImmutable {
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $raw) !== 1) {
                return null;
            }
            $parsed = CarbonImmutable::createFromFormat('!Y-m-d', $raw, $timezone);
            if (! $parsed instanceof CarbonImmutable || $parsed->format('Y-m-d') !== $raw) {
                return null;
            }

            return $parsed;
        };

        $dateFromLocal = $parseDateFilter(trim((string) $request->query('date_from', '')));
        $dateToLocal = $parseDateFilter(trim((string) $request->query('date_to', '')));

        if ($dateFromLocal !== null || $dateToLocal !== null) {
            $datePreset = 'all';
        }

        $search = trim((string) $request->query('search', ''));
        $perPage = TablePagination::resolvePerPage($request, 10);

        $allowedSorts = ['requested_start_at', 'created_at', 'client_name', 'status'];
        $sort = strtolower(trim((string) $request->query('sort', 'requested_start_at')));
        if (! in_array($sort, $allowedSorts, true)) {
            $sort = 'requested_start_at';
        }

        $dir = strtolower(trim((string) $request->query('dir', 'asc')));
        if (! in_array($dir, ['asc', 'desc'], true)) {
            $dir = 'asc';
        }

        $countsRaw = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status')
            ->all();

        $closedAppointmentStatuses = [
            Appointment::STATUS_COMPLETED,
            Appointment::STATUS_CANCELLED,
            Appointment::STATUS_NO_SHOW,
        ];

        $pastDueCount = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->whereIn('status', [
                OnlineBookingRequest::STATUS_CONFIRMED,
                OnlineBookingRequest::STATUS_RESCHEDULED,
            ])
            ->where('requested_end_at', '<=', $nowUtc)
            ->where(static function (Builder $sub) use ($closedAppointmentStatuses): void {
                $sub->whereNull('appointment_id')
                    ->orWhereHas('appointment', static function (Builder $apptQuery) use ($closedAppointmentStatuses): void {
                        $apptQuery->whereNotIn('status', $closedAppointmentStatuses);
                    });
            })
            ->count();

        $counts = [
            'pending' => (int) ($countsRaw[OnlineBookingRequest::STATUS_PENDING] ?? 0),
            'confirmed' => (int) ($countsRaw[OnlineBookingRequest::STATUS_CONFIRMED] ?? 0),
            'rescheduled' => (int) ($countsRaw[OnlineBookingRequest::STATUS_RESCHEDULED] ?? 0),
            'expired' => (int) ($countsRaw[OnlineBookingRequest::STATUS_EXPIRED] ?? 0),
            'declined' => (int) ($countsRaw[OnlineBookingRequest::STATUS_DECLINED] ?? 0),
            'cancelled' => (int) ($countsRaw[OnlineBookingRequest::STATUS_CANCELLED] ?? 0),
            'past_due' => $pastDueCount,
            'all' => array_sum(array_map('intval', $countsRaw)),
        ];

        $query = OnlineBookingRequest::query()
            ->with('appointment:id,status')
            ->where('organization_id', $organization->id);

        if ($statusFilter === 'past_due') {
            $query->whereIn('status', [
                OnlineBookingRequest::STATUS_CONFIRMED,
                OnlineBookingRequest::STATUS_RESCHEDULED,
            ])
                ->where('requested_end_at', '<=', $nowUtc)
                ->where(static function (Builder $sub) use ($closedAppointmentStatuses): void {
                    $sub->whereNull('appointment_id')
                        ->orWhereHas('appointment', static function (Builder $apptQuery) use ($closedAppointmentStatuses): void {
                            $apptQuery->whereNotIn('status', $closedAppointmentStatuses);
                        });
                });
        } elseif ($statusFilter !== 'all') {
            $query->where('status', $statusFilter);
        }

        if ($sourceFilter !== 'all') {
            $query->where('source_channel', $sourceFilter);
        }

        if ($dateFromLocal !== null || $dateToLocal !== null) {
            if ($dateFromLocal !== null) {
                $query->where('requested_start_at', '>=', $dateFromLocal->startOfDay()->utc());
            }
            if ($dateToLocal !== null) {
                $query->where('requested_start_at', '<=', $dateToLocal->endOfDay()->utc());
            }
        } elseif ($datePreset === 'today') {
            $query->whereBetween('requested_start_at', [
                $todayLocal->startOfDay()->utc(),
                $todayLocal->endOfDay()->utc(),
            ]);
        } elseif ($datePreset === 'tomorrow') {
            $query->whereBetween('requested_start_at', [
                $tomorrowLocal->startOfDay()->utc(),
                $tomorrowLocal->endOfDay()->utc(),
            ]);
        } elseif ($datePreset === 'next_7_days') {
            $query->whereBetween('requested_start_at', [
                $todayLocal->startOfDay()->utc(),
                $todayLocal->addDays(6)->endOfDay()->utc(),
            ]);
        } elseif ($datePreset === 'past') {
            $query->where('requested_start_at', '<', $todayLocal->startOfDay()->utc());
        }

        if ($search !== '') {
            $escaped = addcslashes($search, '%_\\');
            $like = '%'.$escaped.'%';
            $query->where(static function (Builder $sub) use ($like): void {
                $sub->where('reference_code', 'ilike', $like)
                    ->orWhere('client_name', 'ilike', $like)
                    ->orWhere('client_phone', 'ilike', $like)
                    ->orWhere('client_email', 'ilike', $like)
                    ->orWhere('service_name_snapshot', 'ilike', $like);
            });
        }

        $paginator = $query
            ->orderBy($sort, $dir)
            ->orderBy('id', 'asc')
            ->paginate($perPage)
            ->withQueryString();

        $requestsData = $paginator->getCollection()->map(static function (OnlineBookingRequest $booking) use (
            $organization,
            $setting,
            $availability,
            $management,
            $timezone,
            $nowUtc,
            $todayLocal,
            $tomorrowLocal,
            $closedAppointmentStatuses,
        ): array {
            $startLocal = $booking->requested_start_at->setTimezone($timezone);
            $endLocal = $booking->requested_end_at->setTimezone($timezone);

            $dayTag = $startLocal->isSameDay($todayLocal)
                ? 'Today'
                : ($startLocal->isSameDay($tomorrowLocal) ? 'Tomorrow' : null);

            $conflict = $booking->status === OnlineBookingRequest::STATUS_PENDING
                ? $availability->describeConflict(
                    $organization,
                    $setting,
                    $booking->requested_start_at->utc(),
                    $booking->requested_end_at->utc(),
                    ignoreBookingRequestId: $booking->id,
                    ignoreAppointmentId: $booking->appointment_id,
                )
                : [
                    'has_conflict' => false,
                    'conflict_type' => 'none',
                    'conflict_message' => null,
                    'conflict_gap_minutes' => null,
                ];

            $timeLabel = $startLocal->isSameDay($endLocal)
                ? $startLocal->format('g:i A').' – '.$endLocal->format('g:i A')
                : $startLocal->format('g:i A').' – '.$endLocal->format('M j, g:i A');

            $appointmentStatus = $booking->relationLoaded('appointment') && $booking->appointment !== null
                ? $booking->appointment->status
                : null;

            $isPastDue = in_array($booking->status, [
                OnlineBookingRequest::STATUS_CONFIRMED,
                OnlineBookingRequest::STATUS_RESCHEDULED,
            ], true)
                && $booking->requested_end_at->utc()->lte($nowUtc)
                && ($appointmentStatus === null || ! in_array($appointmentStatus, $closedAppointmentStatuses, true));

            return [
                'id' => $booking->id,
                'reference_code' => $booking->reference_code,
                'service_id' => $booking->service_id,
                'service_name' => $booking->service_name_snapshot,
                'service_price_minor' => $booking->service_price_minor,
                'duration_minutes' => $booking->duration_minutes,
                'appointment_id' => $booking->appointment_id,
                'appointment_status' => $appointmentStatus,
                'is_past_due' => $isPastDue,
                'expired_at' => $booking->expired_at?->toIso8601String(),
                'client_name' => $booking->client_name,
                'client_phone' => $booking->client_phone,
                'client_email' => $booking->client_email,
                'client_notes' => $booking->client_notes,
                'requested_date' => $startLocal->format('Y-m-d'),
                'requested_time' => $startLocal->format('H:i'),
                'date_label' => $startLocal->format('D, M j, Y'),
                'time_label' => $timeLabel,
                'day_tag' => $dayTag,
                'status' => $booking->status,
                'staff_note' => $booking->staff_note,
                'source_channel' => $booking->source_channel,
                'has_conflict' => $conflict['has_conflict'],
                'conflict_type' => $conflict['conflict_type'],
                'conflict_message' => $conflict['conflict_message'],
                'conflict_gap_minutes' => $conflict['conflict_gap_minutes'],
                'created_at' => $booking->created_at?->toIso8601String(),
                'handled_at' => $booking->handled_at?->toIso8601String(),
                'replies' => $management->buildReplySnippets($organization, $setting, $booking),
            ];
        })->values()->all();

        $requests = [
            'data' => $requestsData,
            'currentPage' => $paginator->currentPage(),
            'lastPage' => $paginator->lastPage(),
            'perPage' => $paginator->perPage(),
            'total' => $paginator->total(),
            'from' => $paginator->firstItem(),
            'to' => $paginator->lastItem(),
            'prevPageUrl' => $paginator->previousPageUrl(),
            'nextPageUrl' => $paginator->nextPageUrl(),
        ];

        $services = ServiceCatalogItem::query()
            ->orderByDesc('is_active')
            ->orderBy('category')
            ->orderBy('name')
            ->get()
            ->map(static fn (ServiceCatalogItem $item): array => [
                'id' => $item->id,
                'name' => $item->name,
                'category' => $item->category,
                'is_active' => (bool) $item->is_active,
                'default_price_minor' => (int) $item->default_price_minor,
                'default_duration_minutes' => $item->default_duration_minutes,
                'is_bookable_online' => (bool) $item->is_bookable_online,
                'booking_duration_minutes' => $item->booking_duration_minutes,
            ])
            ->values()
            ->all();

        $bookingUrl = route('public.booking.show', ['slug' => $setting->slug]);

        return Inertia::render('workspace/online-booking/index', [
            'setting' => [
                'is_enabled' => (bool) $setting->is_enabled,
                'slug' => $setting->slug,
                'booking_mode' => $setting->booking_mode,
                'headline' => $setting->headline ?? 'Book your visit online',
                'welcome_message' => $setting->welcome_message ?? '',
                'accent_color' => $setting->accent_color ?: OnlineBookingSetting::DEFAULT_ACCENT_COLOR,
                'weekly_hours' => $setting->resolvedWeeklyHours(),
                'blocked_dates' => $setting->resolvedBlockedDates(),
                'slot_interval_minutes' => (int) $setting->slot_interval_minutes,
                'default_duration_minutes' => (int) $setting->default_duration_minutes,
                'buffer_minutes' => (int) $setting->buffer_minutes,
                'allow_overlapping_bookings' => (bool) $setting->allow_overlapping_bookings,
                'notify_missed_bookings' => (bool) $setting->notify_missed_bookings,
                'missed_grace_minutes' => (int) $setting->missed_grace_minutes,
                'max_concurrent_bookings' => (int) $setting->max_concurrent_bookings,
                'min_lead_time_minutes' => (int) $setting->min_lead_time_minutes,
                'max_advance_days' => (int) $setting->max_advance_days,
                'show_prices' => (bool) $setting->show_prices,
                'require_email' => (bool) $setting->require_email,
                'link_intake_form' => (bool) $setting->link_intake_form,
                'notification_email' => $setting->notification_email ?? '',
                'custom_reply_template' => $setting->custom_reply_template ?? '',
                'confirmation_note' => $setting->confirmation_note ?? '',
            ],
            'bookingUrl' => $bookingUrl,
            'requests' => $requests,
            'counts' => $counts,
            'filters' => [
                'status' => $statusFilter,
                'source' => $sourceFilter,
                'datePreset' => $datePreset,
                'dateFrom' => $dateFromLocal?->format('Y-m-d') ?? '',
                'dateTo' => $dateToLocal?->format('Y-m-d') ?? '',
                'search' => $search,
                'perPage' => $perPage,
                'sort' => $sort,
                'dir' => $dir,
            ],
            'statusFilter' => $statusFilter,
            'services' => $services,
            'setupChecklist' => $checklistService->build($organization, $setting),
            'organizationId' => $organization->id,
            'canManageSettings' => $user->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization),
            'initialTab' => in_array($request->query('tab'), ['requests', 'share', 'settings'], true)
                ? (string) $request->query('tab')
                : 'requests',
            'timezone' => $timezone,
            'currency' => $organization->default_currency ?: 'PHP',
            'organizationName' => $organization->name,
        ]);
    }

    public function slots(
        Request $request,
        WorkspaceOrganization $workspace,
        BookingSlugService $slugService,
        AvailabilityService $availability,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Appointment::class, $organization]);

        $validated = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'service_id' => ['nullable', 'string', 'max:36'],
            'ignore_request_id' => ['nullable', 'string', 'max:36'],
        ]);

        $setting = $slugService->ensureSettingsForOrganization($organization);
        $service = isset($validated['service_id']) && is_string($validated['service_id']) && $validated['service_id'] !== ''
            ? ServiceCatalogItem::query()->find($validated['service_id'])
            : null;

        $ignoreRequest = isset($validated['ignore_request_id']) && is_string($validated['ignore_request_id']) && $validated['ignore_request_id'] !== ''
            ? OnlineBookingRequest::query()
                ->where('organization_id', $organization->id)
                ->find($validated['ignore_request_id'])
            : null;

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $dateLocal = CarbonImmutable::createFromFormat('Y-m-d', $validated['date'], $timezone);
        if (! $dateLocal instanceof CarbonImmutable) {
            return response()->json(['slots' => []], 422);
        }

        $slots = $availability->getSlotsForDate(
            $organization,
            $setting,
            $service,
            $dateLocal->startOfDay(),
            ignoreBookingRequestId: $ignoreRequest?->id,
            ignoreAppointmentId: $ignoreRequest?->appointment_id,
            bypassEnabledCheck: true,
            durationMinutesOverride: ($ignoreRequest !== null && $ignoreRequest->duration_minutes > 0)
                ? $ignoreRequest->duration_minutes
                : null,
        );

        return response()->json(['slots' => $slots]);
    }

    public function checkSlug(
        Request $request,
        WorkspaceOrganization $workspace,
        BookingSlugService $slugService,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless(
            $user instanceof User && $user->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization),
            403,
        );

        $slug = (string) $request->query('slug', '');

        return response()->json($slugService->check($slug, $organization->id));
    }

    public function updateSettings(
        Request $request,
        WorkspaceOrganization $workspace,
        BookingSlugService $slugService,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless(
            $user instanceof User && $user->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization),
            403,
        );

        $setting = $slugService->ensureSettingsForOrganization($organization);

        $validated = $request->validate([
            'is_enabled' => ['required', 'boolean'],
            'slug' => ['required', 'string', 'min:3', 'max:50'],
            'booking_mode' => ['required', 'string', Rule::in(OnlineBookingSetting::BOOKING_MODES)],
            'headline' => ['nullable', 'string', 'max:140'],
            'welcome_message' => ['nullable', 'string', 'max:1000'],
            'accent_color' => ['required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'weekly_hours' => ['required', 'array'],
            'weekly_hours.*.enabled' => ['required', 'boolean'],
            'weekly_hours.*.start' => ['required', 'regex:/^\d{2}:\d{2}$/'],
            'weekly_hours.*.end' => ['required', 'regex:/^\d{2}:\d{2}$/'],
            'weekly_hours.*.break_start' => ['nullable', 'regex:/^\d{2}:\d{2}$/'],
            'weekly_hours.*.break_end' => ['nullable', 'regex:/^\d{2}:\d{2}$/'],
            'blocked_dates' => ['nullable', 'array'],
            'blocked_dates.*' => ['date_format:Y-m-d'],
            'slot_interval_minutes' => ['required', 'integer', Rule::in(OnlineBookingSetting::SLOT_INTERVALS)],
            'default_duration_minutes' => ['required', 'integer', 'min:5', 'max:480'],
            'buffer_minutes' => ['required', 'integer', 'min:0', 'max:120'],
            'allow_overlapping_bookings' => ['required', 'boolean'],
            'notify_missed_bookings' => ['required', 'boolean'],
            'missed_grace_minutes' => ['required', 'integer', Rule::in(OnlineBookingSetting::MISSED_GRACE_OPTIONS)],
            'max_concurrent_bookings' => ['required', 'integer', 'min:1', 'max:50'],
            'min_lead_time_minutes' => ['required', 'integer', 'min:0', 'max:10080'],
            'max_advance_days' => ['required', 'integer', 'min:1', 'max:180'],
            'show_prices' => ['required', 'boolean'],
            'require_email' => ['required', 'boolean'],
            'link_intake_form' => ['required', 'boolean'],
            'notification_email' => ['nullable', 'email', 'max:190'],
            'custom_reply_template' => ['nullable', 'string', 'max:600'],
            'confirmation_note' => ['nullable', 'string', 'max:600'],
        ]);

        $slugCheck = $slugService->check((string) $validated['slug'], $organization->id);
        if (! $slugCheck['available']) {
            throw ValidationException::withMessages([
                'slug' => $slugCheck['reason'] ?? 'This booking link is unavailable.',
            ]);
        }

        $setting->forceFill([
            'is_enabled' => (bool) $validated['is_enabled'],
            'slug' => $slugCheck['slug'],
            'booking_mode' => $validated['booking_mode'],
            'headline' => isset($validated['headline']) && trim((string) $validated['headline']) !== '' ? trim((string) $validated['headline']) : null,
            'welcome_message' => isset($validated['welcome_message']) && trim((string) $validated['welcome_message']) !== '' ? trim((string) $validated['welcome_message']) : null,
            'accent_color' => strtolower((string) $validated['accent_color']),
            'weekly_hours' => $validated['weekly_hours'],
            'blocked_dates' => array_values(array_unique($validated['blocked_dates'] ?? [])),
            'slot_interval_minutes' => (int) $validated['slot_interval_minutes'],
            'default_duration_minutes' => (int) $validated['default_duration_minutes'],
            'buffer_minutes' => (int) $validated['buffer_minutes'],
            'allow_overlapping_bookings' => (bool) $validated['allow_overlapping_bookings'],
            'notify_missed_bookings' => (bool) $validated['notify_missed_bookings'],
            'missed_grace_minutes' => (int) $validated['missed_grace_minutes'],
            'max_concurrent_bookings' => (int) $validated['max_concurrent_bookings'],
            'min_lead_time_minutes' => (int) $validated['min_lead_time_minutes'],
            'max_advance_days' => (int) $validated['max_advance_days'],
            'show_prices' => (bool) $validated['show_prices'],
            'require_email' => (bool) $validated['require_email'],
            'link_intake_form' => (bool) $validated['link_intake_form'],
            'notification_email' => isset($validated['notification_email']) && trim((string) $validated['notification_email']) !== '' ? strtolower(trim((string) $validated['notification_email'])) : null,
            'custom_reply_template' => isset($validated['custom_reply_template']) && trim((string) $validated['custom_reply_template']) !== '' ? trim((string) $validated['custom_reply_template']) : null,
            'confirmation_note' => isset($validated['confirmation_note']) && trim((string) $validated['confirmation_note']) !== '' ? trim((string) $validated['confirmation_note']) : null,
        ])->save();

        return response()->json([
            'message' => 'Online booking settings saved.',
            'slug' => $setting->slug,
            'bookingUrl' => route('public.booking.show', ['slug' => $setting->slug]),
        ]);
    }

    public function updateServices(
        Request $request,
        WorkspaceOrganization $workspace,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless(
            $user instanceof User && (
                $user->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization)
                || $user->hasWorkspacePermission(WorkspacePermission::ServiceCatalogManage, $organization)
            ),
            403,
        );

        $validated = $request->validate([
            'services' => ['required', 'array'],
            'services.*.id' => ['required', 'string', 'max:36'],
            'services.*.is_bookable_online' => ['required', 'boolean'],
            'services.*.booking_duration_minutes' => ['nullable', 'integer', 'min:5', 'max:480'],
        ]);

        foreach ($validated['services'] as $row) {
            ServiceCatalogItem::query()
                ->whereKey($row['id'])
                ->update([
                    'is_bookable_online' => (bool) $row['is_bookable_online'],
                    'booking_duration_minutes' => isset($row['booking_duration_minutes'])
                        ? (int) $row['booking_duration_minutes']
                        : null,
                ]);
        }

        return response()->json([
            'message' => 'Service online visibility updated.',
        ]);
    }

    public function confirm(
        Request $request,
        string $onlineBookingRequest,
        WorkspaceOrganization $workspace,
        BookingSlugService $slugService,
        OnlineBookingManagementService $management,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless(
            $user instanceof User && $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization),
            403,
        );

        $booking = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->findOrFail($onlineBookingRequest);

        $validated = $request->validate([
            'client_id' => ['nullable', 'string', 'max:36'],
            'staff_note' => ['nullable', 'string', 'max:500'],
        ]);

        $updated = $management->confirm(
            $organization,
            $booking,
            $user,
            isset($validated['client_id']) && is_string($validated['client_id']) ? $validated['client_id'] : null,
            isset($validated['staff_note']) && is_string($validated['staff_note']) ? $validated['staff_note'] : null,
        );

        $setting = $slugService->ensureSettingsForOrganization($organization);

        return response()->json([
            'message' => "Booking {$updated->reference_code} confirmed.",
            'status' => $updated->status,
            'appointment_id' => $updated->appointment_id,
            'replies' => $management->buildReplySnippets($organization, $setting, $updated),
        ]);
    }

    public function reschedule(
        Request $request,
        string $onlineBookingRequest,
        WorkspaceOrganization $workspace,
        BookingSlugService $slugService,
        OnlineBookingManagementService $management,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless(
            $user instanceof User && $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization),
            403,
        );

        $booking = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->findOrFail($onlineBookingRequest);

        $validated = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'time' => ['required', 'regex:/^\d{2}:\d{2}$/'],
            'staff_note' => ['nullable', 'string', 'max:500'],
        ]);

        $updated = $management->reschedule(
            $organization,
            $booking,
            $user,
            (string) $validated['date'],
            (string) $validated['time'],
            isset($validated['staff_note']) && is_string($validated['staff_note']) ? $validated['staff_note'] : null,
        );

        $setting = $slugService->ensureSettingsForOrganization($organization);

        return response()->json([
            'message' => "Booking {$updated->reference_code} rescheduled.",
            'status' => $updated->status,
            'appointment_id' => $updated->appointment_id,
            'replies' => $management->buildReplySnippets($organization, $setting, $updated),
        ]);
    }

    public function decline(
        Request $request,
        string $onlineBookingRequest,
        WorkspaceOrganization $workspace,
        BookingSlugService $slugService,
        OnlineBookingManagementService $management,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless(
            $user instanceof User && $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization),
            403,
        );

        $booking = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->findOrFail($onlineBookingRequest);

        $validated = $request->validate([
            'staff_note' => ['nullable', 'string', 'max:500'],
        ]);

        $updated = $management->decline(
            $organization,
            $booking,
            $user,
            isset($validated['staff_note']) && is_string($validated['staff_note']) ? $validated['staff_note'] : null,
        );

        $setting = $slugService->ensureSettingsForOrganization($organization);

        return response()->json([
            'message' => "Booking {$updated->reference_code} declined.",
            'status' => $updated->status,
            'replies' => $management->buildReplySnippets($organization, $setting, $updated),
        ]);
    }

    public function markNoShow(
        Request $request,
        string $onlineBookingRequest,
        WorkspaceOrganization $workspace,
        BookingSlugService $slugService,
        OnlineBookingManagementService $management,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless(
            $user instanceof User && $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization),
            403,
        );

        $booking = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->findOrFail($onlineBookingRequest);

        $validated = $request->validate([
            'staff_note' => ['nullable', 'string', 'max:500'],
        ]);

        $updated = $management->markNoShow(
            $organization,
            $booking,
            $user,
            isset($validated['staff_note']) && is_string($validated['staff_note']) ? $validated['staff_note'] : null,
        );

        $setting = $slugService->ensureSettingsForOrganization($organization);

        return response()->json([
            'message' => "Booking {$updated->reference_code} marked as no-show.",
            'status' => $updated->status,
            'replies' => $management->buildReplySnippets($organization, $setting, $updated),
        ]);
    }

    public function complete(
        Request $request,
        string $onlineBookingRequest,
        WorkspaceOrganization $workspace,
        BookingSlugService $slugService,
        OnlineBookingManagementService $management,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless(
            $user instanceof User && $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization),
            403,
        );

        $booking = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->findOrFail($onlineBookingRequest);

        $updated = $management->markCompleted($organization, $booking, $user);
        $setting = $slugService->ensureSettingsForOrganization($organization);

        return response()->json([
            'message' => "Booking {$updated->reference_code} marked as completed.",
            'status' => $updated->status,
            'replies' => $management->buildReplySnippets($organization, $setting, $updated),
        ]);
    }
}
