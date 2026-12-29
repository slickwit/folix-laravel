<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\LinkAppointmentClientRequest;
use App\Http\Requests\Workspace\SendAppointmentReminderRequest;
use App\Http\Requests\Workspace\SendBulkAppointmentRemindersRequest;
use App\Http\Requests\Workspace\UpsertAppointmentRequest;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Services\AppointmentReminderService;
use App\Services\Appointments\AppointmentOverlapService;
use App\Services\Appointments\AppointmentReconciliationService;
use App\Support\AuditLog;
use App\Support\IntakeSubmissionPresenter;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class AppointmentController extends Controller
{
    /**
     * @var list<string>
     */
    private const VIEWS = ['day', 'tomorrow', 'week', 'all', 'all_time'];

    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        AppointmentReminderService $reminderService,
        AppointmentReconciliationService $reconciliation,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Appointment::class, $organization]);

        $validated = $request->validate([
            'view' => ['nullable', Rule::in(self::VIEWS)],
            'date' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', Rule::in(['all', 'past_due', ...Appointment::STATUSES])],
            'past_due' => ['nullable', 'boolean'],
            'booking_type' => ['nullable', Rule::in(['all', ...Appointment::BOOKING_TYPES])],
            'provider' => ['nullable', 'string', 'max:36'],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $nowLocal = CarbonImmutable::now($timezone);
        $todayStartLocal = $nowLocal->startOfDay();
        $todayDateLocal = $nowLocal->format('Y-m-d');
        $graceMinutes = $reconciliation->graceMinutesFor($organization);
        $pastDueCutoffUtc = $nowLocal->subMinutes($graceMinutes)->utc();

        $status = $request->boolean('past_due')
            ? 'past_due'
            : (is_string($validated['status'] ?? null) ? $validated['status'] : 'all');

        $view = is_string($validated['view'] ?? null) ? $validated['view'] : 'day';
        $hasExplicitDate = is_string($validated['date'] ?? null) && $validated['date'] !== '';
        $anchorDateStr = $hasExplicitDate ? (string) $validated['date'] : $todayDateLocal;
        $anchorLocal = CarbonImmutable::createFromFormat('Y-m-d', $anchorDateStr, $timezone)?->startOfDay()
            ?? $todayStartLocal;

        if ($status === 'past_due' && ! $hasExplicitDate && ! isset($validated['view'])) {
            $view = 'all_time';
        }

        if ($view === 'all_time') {
            $periodStartLocal = null;
            $periodEndLocal = null;
            $prevDate = $todayDateLocal;
            $nextDate = $todayDateLocal;
            $periodLabel = 'All time';
        } elseif ($view === 'all') {
            $periodStartLocal = $todayStartLocal;
            $periodEndLocal = null;
            $prevDate = $todayDateLocal;
            $nextDate = $todayDateLocal;
            $periodLabel = 'All from '.$nowLocal->format('M j, Y');
        } elseif ($view === 'tomorrow') {
            $tomorrowLocal = $nowLocal->addDay();
            $periodStartLocal = $tomorrowLocal->startOfDay();
            $periodEndLocal = $tomorrowLocal->endOfDay();
            $prevDate = $todayDateLocal;
            $nextDate = $tomorrowLocal->addDay()->format('Y-m-d');
            $periodLabel = 'Tomorrow, '.$tomorrowLocal->format('M j, Y');
        } elseif ($view === 'week') {
            $periodStartLocal = $anchorLocal->startOfWeek();
            $periodEndLocal = $anchorLocal->endOfWeek();
            $prevDate = $anchorLocal->subWeek()->format('Y-m-d');
            $nextDate = $anchorLocal->addWeek()->format('Y-m-d');
            $periodLabel = $periodStartLocal->format('M j').' – '.$periodEndLocal->format('M j, Y');
        } else {
            $periodStartLocal = $anchorLocal->startOfDay();
            $periodEndLocal = $anchorLocal->endOfDay();
            $prevDate = $anchorLocal->subDay()->format('Y-m-d');
            $nextDate = $anchorLocal->addDay()->format('Y-m-d');
            $periodLabel = $anchorLocal->format('l, M j, Y');
        }

        $bookingType = is_string($validated['booking_type'] ?? null) ? $validated['booking_type'] : 'all';
        $provider = is_string($validated['provider'] ?? null) && $validated['provider'] !== '' ? $validated['provider'] : 'all';
        $search = trim((string) ($validated['search'] ?? ''));

        $query = Appointment::query();

        if ($periodStartLocal !== null && $periodEndLocal !== null) {
            $query->whereBetween('scheduled_start_at', [$periodStartLocal->utc(), $periodEndLocal->utc()]);
        } elseif ($periodStartLocal !== null) {
            $query->where('scheduled_start_at', '>=', $periodStartLocal->utc());
        }

        if ($status === 'past_due') {
            $query->where('status', Appointment::STATUS_SCHEDULED)
                ->where('scheduled_end_at', '<=', $pastDueCutoffUtc);
        } elseif ($status !== 'all') {
            $query->where('status', $status);
        }

        if ($bookingType !== 'all') {
            $query->where('booking_type', $bookingType);
        }

        if ($provider === 'unassigned') {
            $query->whereNull('assigned_user_id');
        } elseif ($provider !== 'all' && ctype_digit($provider)) {
            $query->where('assigned_user_id', (int) $provider);
        }

        if ($search !== '') {
            $escaped = addcslashes($search, '%_\\');
            $like = '%'.$escaped.'%';

            $query->where(function (Builder $subQuery) use ($like): void {
                $subQuery->where('client_name', 'ilike', $like)
                    ->orWhere('client_phone', 'ilike', $like)
                    ->orWhere('title', 'ilike', $like);
            });
        }

        $isPastPeriod = ($view === 'day' && $anchorLocal->lt($todayStartLocal))
            || ($view === 'week' && $anchorLocal->endOfWeek()->lt($todayStartLocal));
        $pastPeriodKind = $isPastPeriod ? $view : null;
        $periodCounts = $isPastPeriod
            ? $reconciliation->periodOpenAndTotalCounts(
                $view === 'week' ? $anchorLocal->startOfWeek() : $anchorLocal->startOfDay(),
                $view === 'week' ? $anchorLocal->endOfWeek() : $anchorLocal->endOfDay(),
            )
            : ['open' => 0, 'total' => 0];
        $pastDueCount = $reconciliation->pastDueCount($nowLocal, $graceMinutes);

        $appointments = $query
            ->with([
                'client' => static fn ($clientQuery) => $clientQuery
                    ->select(['id', 'display_name', 'email', 'phone', 'important_alerts'])
                    ->withExists(['intakeSubmissions as has_signed_intake']),
                'assignedUser:id,name',
            ])
            ->orderBy('scheduled_start_at')
            ->orderBy('id')
            ->get()
            ->map(static function (Appointment $appointment) use ($organization, $reminderService, $reconciliation, $nowLocal, $graceMinutes, $timezone): array {
                $startLocal = $appointment->scheduled_start_at->setTimezone($timezone);
                $endLocal = $appointment->scheduled_end_at->setTimezone($timezone);
                $flags = $reconciliation->flagsFor($appointment, $nowLocal, $graceMinutes, $timezone);
                $clientEmail = $appointment->relationLoaded('client') ? $appointment->client?->email : null;
                $clientImportantAlerts = $appointment->relationLoaded('client') ? $appointment->client?->important_alerts : null;
                $reminder = $reminderService->buildDefaultMessage($organization, $appointment, AppointmentReminderService::KIND_REMINDER);
                $noShow = $reminderService->buildDefaultMessage($organization, $appointment, AppointmentReminderService::KIND_NO_SHOW);
                $cancelled = $reminderService->buildDefaultMessage($organization, $appointment, AppointmentReminderService::KIND_CANCELLED);

                return [
                    'id' => $appointment->id,
                    'clientId' => $appointment->client_id,
                    'clientEmail' => $clientEmail,
                    'clientImportantAlerts' => $clientImportantAlerts,
                    'clientHasSignedIntake' => $appointment->relationLoaded('client') && $appointment->client !== null
                        ? (bool) $appointment->client->getAttribute('has_signed_intake')
                        : false,
                    'serviceCatalogItemId' => $appointment->service_catalog_item_id,
                    'serviceRecordId' => $appointment->service_record_id,
                    'assignedUserId' => $appointment->assigned_user_id !== null ? (string) $appointment->assigned_user_id : null,
                    'assignedUserName' => $appointment->relationLoaded('assignedUser') ? $appointment->assignedUser?->name : null,
                    'clientName' => $appointment->client_name,
                    'clientPhone' => $appointment->client_phone,
                    'title' => $appointment->title,
                    'scheduledStartAt' => $appointment->scheduled_start_at->toIso8601String(),
                    'scheduledEndAt' => $appointment->scheduled_end_at->toIso8601String(),
                    'dateLocal' => $startLocal->format('Y-m-d'),
                    'dayLabel' => $startLocal->format('D, M j'),
                    'fullDateLabel' => $startLocal->format('M j, Y'),
                    'startTimeLocal' => $startLocal->format('g:i A'),
                    'endTimeLocal' => $endLocal->format('g:i A'),
                    'startInputLocal' => $startLocal->format('Y-m-d\TH:i'),
                    'endInputLocal' => $endLocal->format('Y-m-d\TH:i'),
                    'bookingType' => $appointment->booking_type,
                    'status' => $appointment->status,
                    'isPastDue' => $flags['isPastDue'],
                    'isPastDate' => $flags['isPastDate'],
                    'isOlderRecord' => $flags['isOlderRecord'],
                    'notes' => $appointment->notes,
                    'lastRemindedAt' => $appointment->last_reminded_at?->toIso8601String(),
                    'reminderMessages' => [
                        'reminder' => $reminder,
                        'no_show' => $noShow,
                        'cancelled' => $cancelled,
                    ],
                    'canLogService' => $appointment->client_id !== null
                        && $appointment->service_record_id === null
                        && ! in_array($appointment->status, [Appointment::STATUS_CANCELLED, Appointment::STATUS_NO_SHOW], true),
                ];
            })
            ->values()
            ->all();

        $catalogItems = ServiceCatalogItem::query()
            ->active()
            ->orderBy('name')
            ->orderBy('id')
            ->get()
            ->map(static fn (ServiceCatalogItem $item): array => [
                'id' => $item->id,
                'name' => $item->name,
                'category' => $item->category,
                'description' => $item->description,
                'defaultPriceMinor' => $item->default_price_minor,
                'defaultPriceFormatted' => number_format($item->default_price_minor / 100, 2, '.', ''),
                'defaultDurationMinutes' => $item->default_duration_minutes,
                'isActive' => $item->is_active,
            ])
            ->values()
            ->all();

        $recentUnlinkedCheckIns = IntakeSubmission::query()
            ->with(['formVersion', 'intakeForm:id,name'])
            ->whereNull('client_id')
            ->where('submitted_at', '>=', now()->subHours(48))
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->limit(25)
            ->get()
            ->map(static function (IntakeSubmission $submission) use ($timezone): array {
                $presented = IntakeSubmissionPresenter::toArray($submission, false);
                $suggested = is_array($presented['suggestedClient'] ?? null) ? $presented['suggestedClient'] : [];

                return [
                    'id' => $submission->id,
                    'displayName' => is_string($suggested['displayName'] ?? null) && $suggested['displayName'] !== ''
                        ? $suggested['displayName']
                        : (is_string($presented['signerName'] ?? null) && $presented['signerName'] !== '' ? $presented['signerName'] : 'Unnamed'),
                    'phone' => is_string($suggested['phone'] ?? null) && $suggested['phone'] !== '' ? $suggested['phone'] : null,
                    'formName' => is_string($presented['formName'] ?? null) ? $presented['formName'] : 'Intake',
                    'versionNumber' => is_scalar($presented['versionNumber'] ?? null) ? (int) $presented['versionNumber'] : null,
                    'submittedAtLocal' => $submission->submitted_at->setTimezone($timezone)->format('M j, g:i A'),
                ];
            })
            ->values()
            ->all();

        $providers = $organization->users()
            ->orderBy('name')
            ->get(['users.id', 'users.name'])
            ->map(static fn (User $member): array => [
                'id' => (string) $member->id,
                'name' => $member->name,
            ])
            ->values()
            ->all();

        $defaultStartLocal = $anchorLocal->setTime($nowLocal->addHour()->hour, 0);

        $bookingPrefill = $this->resolveBookingPrefill($request, $organization, $timezone);

        return Inertia::render('workspace/appointments/index', [
            'filters' => [
                'view' => $view,
                'date' => $anchorLocal->format('Y-m-d'),
                'status' => $status,
                'booking_type' => $bookingType,
                'provider' => $provider,
                'search' => $search,
            ],
            'providers' => $providers,
            'navigation' => [
                'periodLabel' => $periodLabel,
                'prevDate' => $prevDate,
                'nextDate' => $nextDate,
                'todayDate' => $todayDateLocal,
            ],
            'timezone' => $timezone,
            'currency' => $currency,
            'defaultStartAtLocal' => $defaultStartLocal->format('Y-m-d\TH:i'),
            'appointments' => $appointments,
            'catalogItems' => $catalogItems,
            'recentUnlinkedCheckIns' => $recentUnlinkedCheckIns,
            'bookingPrefill' => $bookingPrefill,
            'reconciliation' => [
                'missedGraceMinutes' => $graceMinutes,
                'pastDueCount' => $pastDueCount,
                'isPastPeriod' => $isPastPeriod,
                'pastPeriodKind' => $pastPeriodKind,
                'pastPeriodLabel' => $isPastPeriod ? $periodLabel : null,
                'selectedDateOpenCount' => $periodCounts['open'],
                'selectedDateTotalCount' => $periodCounts['total'],
            ],
        ]);
    }

    /**
     * @return ?array{clientId: string, clientName: string, clientPhone: string, serviceCatalogItemId: string, assignedUserId: string, title: string, notes: string, suggestedDate: string}
     */
    private function resolveBookingPrefill(
        Request $request,
        Organization $organization,
        string $timezone,
    ): ?array {
        if (! $request->boolean('book')) {
            return null;
        }

        $clientId = '';
        $clientName = '';
        $clientPhone = '';
        $rawClientId = $request->query('client_id');
        if (is_string($rawClientId) && $rawClientId !== '') {
            $client = Client::query()->find($rawClientId, ['id', 'display_name', 'phone']);
            if ($client !== null) {
                $clientId = $client->id;
                $clientName = $client->display_name;
                $clientPhone = $client->phone ?? '';
            }
        }

        $serviceCatalogItemId = '';
        $serviceTitle = '';
        $rawServiceId = $request->query('service_id');
        if (is_string($rawServiceId) && $rawServiceId !== '') {
            $service = ServiceCatalogItem::query()->active()->find($rawServiceId, ['id', 'name']);
            if ($service !== null) {
                $serviceCatalogItemId = $service->id;
                $serviceTitle = $service->name;
            }
        }

        $assignedUserId = '';
        $rawAssignedUserId = $request->query('assigned_user_id');
        if (is_string($rawAssignedUserId) && ctype_digit($rawAssignedUserId)) {
            $isOrgMember = $organization->users()->where('users.id', (int) $rawAssignedUserId)->exists();
            if ($isOrgMember) {
                $assignedUserId = $rawAssignedUserId;
            }
        }

        $rawDate = $request->query('date');
        $suggestedDate = is_string($rawDate) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $rawDate) === 1
            ? $rawDate
            : CarbonImmutable::now($timezone)->format('Y-m-d');

        $rawNotes = $request->query('notes');
        $notes = is_string($rawNotes) ? trim(mb_substr($rawNotes, 0, 500)) : '';

        return [
            'clientId' => $clientId,
            'clientName' => $clientName,
            'clientPhone' => $clientPhone,
            'serviceCatalogItemId' => $serviceCatalogItemId,
            'assignedUserId' => $assignedUserId,
            'title' => $serviceTitle !== '' ? $serviceTitle : $notes,
            'notes' => $notes !== '' ? "Follow-up from: {$notes}" : '',
            'suggestedDate' => $suggestedDate,
        ];
    }

    public function checkOverlap(
        Request $request,
        WorkspaceOrganization $workspace,
        AppointmentOverlapService $overlaps,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Appointment::class, $organization]);

        $validated = $request->validate([
            'scheduled_start_at' => ['nullable', 'string', 'max:64'],
            'date' => ['nullable', 'date_format:Y-m-d'],
            'time' => ['nullable', 'regex:/^\d{2}:\d{2}$/'],
            'scheduled_end_at' => ['nullable', 'string', 'max:64'],
            'duration_minutes' => ['nullable', 'integer', 'min:1', 'max:1440'],
            'service_catalog_item_id' => ['nullable', 'string', 'ulid'],
            'exclude_appointment_id' => ['nullable', 'string', 'ulid'],
        ]);

        $empty = [
            'hasOverlap' => false,
            'totalCount' => 0,
            'conflicts' => [],
        ];

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $startLocal = null;

        $rawStart = isset($validated['scheduled_start_at']) && is_string($validated['scheduled_start_at'])
            ? trim($validated['scheduled_start_at'])
            : '';

        if ($rawStart !== '') {
            try {
                $startLocal = CarbonImmutable::parse($rawStart, $timezone);
            } catch (\Throwable) {
                return response()->json($empty);
            }
        } elseif (
            isset($validated['date']) && is_string($validated['date']) && $validated['date'] !== ''
            && isset($validated['time']) && is_string($validated['time']) && $validated['time'] !== ''
        ) {
            $parsed = CarbonImmutable::createFromFormat('Y-m-d H:i', "{$validated['date']} {$validated['time']}", $timezone);
            if (! $parsed instanceof CarbonImmutable) {
                return response()->json($empty);
            }
            $startLocal = $parsed;
        }

        if (! $startLocal instanceof CarbonImmutable) {
            return response()->json($empty);
        }

        $rawEnd = isset($validated['scheduled_end_at']) && is_string($validated['scheduled_end_at'])
            ? trim($validated['scheduled_end_at'])
            : '';

        if ($rawEnd !== '') {
            try {
                $endLocal = CarbonImmutable::parse($rawEnd, $timezone);
            } catch (\Throwable) {
                return response()->json($empty);
            }
        } elseif (isset($validated['duration_minutes'])) {
            $endLocal = $startLocal->addMinutes((int) $validated['duration_minutes']);
        } elseif (isset($validated['service_catalog_item_id']) && is_string($validated['service_catalog_item_id']) && $validated['service_catalog_item_id'] !== '') {
            $catalogItem = ServiceCatalogItem::query()
                ->whereKey($validated['service_catalog_item_id'])
                ->first(['id', 'default_duration_minutes']);
            $duration = $catalogItem !== null ? ($catalogItem->default_duration_minutes ?? 30) : 30;
            $endLocal = $startLocal->addMinutes($duration);
        } else {
            $endLocal = $startLocal->addMinutes(30);
        }

        if ($endLocal->lte($startLocal)) {
            return response()->json($empty);
        }

        $excludeId = isset($validated['exclude_appointment_id']) && is_string($validated['exclude_appointment_id']) && $validated['exclude_appointment_id'] !== ''
            ? $validated['exclude_appointment_id']
            : null;

        return response()->json(
            $overlaps->check($organization, $startLocal->utc(), $endLocal->utc(), $excludeId),
        );
    }

    public function store(UpsertAppointmentRequest $request, WorkspaceOrganization $workspace): RedirectResponse
    {
        $organization = $workspace->requireModel();
        $attributes = $request->appointmentAttributes($organization);

        $appointment = Appointment::query()->create([
            ...$attributes,
            'status' => Appointment::STATUS_SCHEDULED,
        ]);

        AuditLog::record(
            'services',
            'appointment_created',
            "Scheduled appointment for {$appointment->client_name}: {$appointment->title}.",
            $appointment,
            [
                'booking_type' => $appointment->booking_type,
                'scheduled_start_at' => $appointment->scheduled_start_at->toIso8601String(),
                'status' => $appointment->status,
                'assigned_user_id' => $appointment->assigned_user_id,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Appointment scheduled.',
        ]);

        return back();
    }

    public function update(
        UpsertAppointmentRequest $request,
        WorkspaceOrganization $workspace,
        Appointment $appointment,
    ): RedirectResponse {
        Gate::authorize('manage', $appointment);

        $organization = $workspace->requireModel();
        $before = [
            'title' => $appointment->title,
            'scheduled_start_at' => $appointment->scheduled_start_at->toIso8601String(),
            'scheduled_end_at' => $appointment->scheduled_end_at->toIso8601String(),
            'assigned_user_id' => $appointment->assigned_user_id,
        ];

        $appointment->fill($request->appointmentAttributes($organization))->save();

        AuditLog::record(
            'services',
            'appointment_updated',
            "Updated appointment for {$appointment->client_name}: {$appointment->title}.",
            $appointment,
            [
                'before' => $before,
                'after' => [
                    'title' => $appointment->title,
                    'scheduled_start_at' => $appointment->scheduled_start_at->toIso8601String(),
                    'scheduled_end_at' => $appointment->scheduled_end_at->toIso8601String(),
                    'assigned_user_id' => $appointment->assigned_user_id,
                ],
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Appointment updated.',
        ]);

        return back();
    }

    public function transition(
        Request $request,
        WorkspaceOrganization $workspace,
        Appointment $appointment,
    ): RedirectResponse {
        Gate::authorize('manage', $appointment);

        $validated = $request->validate([
            'status' => ['required', Rule::in([
                Appointment::STATUS_CHECKED_IN,
                Appointment::STATUS_IN_PROGRESS,
                Appointment::STATUS_COMPLETED,
                Appointment::STATUS_CANCELLED,
                Appointment::STATUS_NO_SHOW,
            ])],
        ]);

        $organization = $workspace->requireModel();
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $startLocal = $appointment->scheduled_start_at->setTimezone($timezone);
        $isPastDate = $startLocal->format('Y-m-d') < CarbonImmutable::now($timezone)->format('Y-m-d');

        $previousStatus = $appointment->status;
        $nextStatus = (string) $validated['status'];

        $appointment->forceFill(['status' => $nextStatus])->save();

        $isRetroactive = $isPastDate && in_array($nextStatus, [
            Appointment::STATUS_COMPLETED,
            Appointment::STATUS_CHECKED_IN,
            Appointment::STATUS_NO_SHOW,
            Appointment::STATUS_CANCELLED,
        ], true);

        $event = $nextStatus === Appointment::STATUS_CANCELLED
            ? 'appointment_cancelled'
            : 'appointment_status_changed';

        $description = "Changed appointment status for {$appointment->client_name} from {$previousStatus} to {$nextStatus}.";
        $properties = [
            'from_status' => $previousStatus,
            'to_status' => $nextStatus,
        ];

        if ($isRetroactive) {
            $dateLabel = $startLocal->format('M j, Y');
            $description = "Changed appointment status for {$appointment->client_name} from {$previousStatus} to {$nextStatus} (retroactive reconciliation for {$dateLabel}).";
            $properties = [
                ...$properties,
                'retroactive' => true,
                'reconciled_retroactively_at' => now()->toIso8601String(),
                'scheduled_date_local' => $startLocal->format('Y-m-d'),
                'reconciled_by_user_id' => $request->user()?->id,
            ];
        }

        AuditLog::record(
            'services',
            $event,
            $description,
            $appointment,
            $properties,
        );

        $toastMessage = match (true) {
            $nextStatus === Appointment::STATUS_CHECKED_IN && $isRetroactive => "{$appointment->client_name} checked in for {$startLocal->format('M j, Y')}.",
            $nextStatus === Appointment::STATUS_CHECKED_IN => "{$appointment->client_name} checked in.",
            default => 'Appointment status updated.',
        };

        $toast = [
            'type' => $nextStatus === Appointment::STATUS_CANCELLED ? 'info' : 'success',
            'message' => $toastMessage,
        ];

        if ($nextStatus === Appointment::STATUS_CHECKED_IN && $previousStatus === Appointment::STATUS_SCHEDULED) {
            $toast['action'] = [
                'label' => 'Undo',
                'url' => route('workspace.appointments.undo-check-in', $appointment),
                'method' => 'post',
            ];
        }

        Inertia::flash('toast', $toast);

        return back();
    }

    public function undoCheckIn(Appointment $appointment): RedirectResponse
    {
        Gate::authorize('manage', $appointment);

        if ($appointment->status !== Appointment::STATUS_CHECKED_IN) {
            Inertia::flash('toast', [
                'type' => 'info',
                'message' => 'Appointment is no longer checked in.',
            ]);

            return back();
        }

        $appointment->forceFill(['status' => Appointment::STATUS_SCHEDULED])->save();

        AuditLog::record(
            'services',
            'appointment_status_changed',
            "Reverted check-in for {$appointment->client_name} back to scheduled.",
            $appointment,
            [
                'from_status' => Appointment::STATUS_CHECKED_IN,
                'to_status' => Appointment::STATUS_SCHEDULED,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => 'Check-in undone.',
        ]);

        return back();
    }

    public function linkClient(
        LinkAppointmentClientRequest $request,
        WorkspaceOrganization $workspace,
        Appointment $appointment,
    ): RedirectResponse {
        Gate::authorize('manage', $appointment);

        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $mode = (string) $request->validated('mode');

        DB::transaction(function () use ($request, $appointment, $labels, $actor, $mode): void {
            if ($mode === 'existing') {
                $client = Client::query()->findOrFail((string) $request->validated('client_id'));
                $createdClient = false;
                $linkedSubmissionId = null;
            } elseif ($mode === 'check_in') {
                $submission = IntakeSubmission::query()
                    ->whereNull('client_id')
                    ->with(['formVersion', 'intakeForm:id,name'])
                    ->findOrFail((string) $request->validated('intake_submission_id'));

                $presented = IntakeSubmissionPresenter::toArray($submission, false);
                $suggested = is_array($presented['suggestedClient'] ?? null) ? $presented['suggestedClient'] : [];
                $suggestedName = is_string($suggested['displayName'] ?? null) ? trim($suggested['displayName']) : '';
                $suggestedPhone = is_string($suggested['phone'] ?? null) ? trim($suggested['phone']) : '';
                $suggestedEmail = is_string($suggested['email'] ?? null) ? trim($suggested['email']) : '';
                $suggestedMeta = is_array($suggested['metadata'] ?? null) ? $suggested['metadata'] : null;

                $client = Client::query()->create([
                    'display_name' => $suggestedName !== '' ? $suggestedName : $appointment->client_name,
                    'phone' => $suggestedPhone !== '' ? $suggestedPhone : $appointment->client_phone,
                    'email' => $suggestedEmail !== '' ? $suggestedEmail : null,
                    'metadata' => $suggestedMeta !== [] ? $suggestedMeta : null,
                ]);
                $createdClient = true;
                $linkedSubmissionId = $submission->id;

                $submission->linkClient($client, $actor);

                AuditLog::record(
                    'clients',
                    'created',
                    "Created {$labels['client']} {$client->display_name} from check-in and appointment.",
                    $client,
                    [
                        'appointment_id' => $appointment->id,
                        'intake_submission_id' => $submission->id,
                    ],
                    causer: $actor,
                );

                AuditLog::record(
                    'intake',
                    'linked',
                    "Linked intake submission to {$client->display_name}.",
                    $submission,
                    [
                        'client_id' => $client->id,
                        'client_name' => $client->display_name,
                    ],
                    causer: $actor,
                );
            } else {
                $rawPhone = $request->validated('phone');
                $rawEmail = $request->validated('email');

                $client = Client::query()->create([
                    'display_name' => trim((string) $request->validated('display_name')),
                    'phone' => is_string($rawPhone) && trim($rawPhone) !== '' ? trim($rawPhone) : null,
                    'email' => is_string($rawEmail) && trim($rawEmail) !== '' ? trim($rawEmail) : null,
                ]);
                $createdClient = true;
                $linkedSubmissionId = null;

                AuditLog::record(
                    'clients',
                    'created',
                    "Created {$labels['client']} {$client->display_name} from appointment.",
                    $client,
                    ['appointment_id' => $appointment->id],
                    causer: $actor,
                );
            }

            $appointment->forceFill([
                'client_id' => $client->id,
                'client_name' => $client->display_name,
                'client_phone' => $client->phone,
            ])->save();

            AuditLog::record(
                'services',
                'appointment_client_linked',
                "Linked appointment {$appointment->title} to {$client->display_name}.",
                $appointment,
                array_filter([
                    'client_id' => $client->id,
                    'created_client' => $createdClient,
                    'intake_submission_id' => $linkedSubmissionId,
                ], static fn (mixed $v): bool => $v !== null),
                causer: $actor,
            );
        });

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['client']} linked to appointment.",
        ]);

        return back();
    }

    public function print(
        Request $request,
        WorkspaceOrganization $workspace,
        AppointmentReconciliationService $reconciliation,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Appointment::class, $organization]);

        $validated = $request->validate([
            'view' => ['nullable', Rule::in(self::VIEWS)],
            'date' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', Rule::in(['all', 'past_due', ...Appointment::STATUSES])],
            'booking_type' => ['nullable', Rule::in(['all', ...Appointment::BOOKING_TYPES])],
            'provider' => ['nullable', 'string', 'max:36'],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $nowLocal = CarbonImmutable::now($timezone);
        $todayDateLocal = $nowLocal->format('Y-m-d');
        $graceMinutes = $reconciliation->graceMinutesFor($organization);
        $pastDueCutoffUtc = $nowLocal->subMinutes($graceMinutes)->utc();
        $view = is_string($validated['view'] ?? null) ? $validated['view'] : 'day';
        $anchorDateStr = is_string($validated['date'] ?? null) ? $validated['date'] : $todayDateLocal;
        $anchorLocal = CarbonImmutable::createFromFormat('Y-m-d', $anchorDateStr, $timezone)?->startOfDay()
            ?? $nowLocal->startOfDay();
        $status = is_string($validated['status'] ?? null) ? $validated['status'] : 'all';
        $bookingType = is_string($validated['booking_type'] ?? null) ? $validated['booking_type'] : 'all';
        $search = trim((string) ($validated['search'] ?? ''));
        $ids = TablePagination::parseSelectedIds($request);
        $labels = WorkspaceOrganization::labelsFor($organization);

        $query = Appointment::query();

        if ($ids !== []) {
            $query->whereIn('id', $ids);
        } else {
            if ($view === 'all_time') {
                // No date filter — include all past, today, and future appointments.
            } elseif ($view === 'all') {
                $query->where('scheduled_start_at', '>=', $nowLocal->startOfDay()->utc());
            } else {
                if ($view === 'week') {
                    $periodStartLocal = $anchorLocal->startOfWeek();
                    $periodEndLocal = $anchorLocal->endOfWeek();
                } else {
                    $periodStartLocal = $anchorLocal->startOfDay();
                    $periodEndLocal = $anchorLocal->endOfDay();
                }

                $query->whereBetween('scheduled_start_at', [$periodStartLocal->utc(), $periodEndLocal->utc()]);
            }

            if ($status === 'past_due') {
                $query->where('status', Appointment::STATUS_SCHEDULED)
                    ->where('scheduled_end_at', '<=', $pastDueCutoffUtc);
            } elseif ($status !== 'all') {
                $query->where('status', $status);
            }

            if ($bookingType !== 'all') {
                $query->where('booking_type', $bookingType);
            }

            $printProvider = is_string($validated['provider'] ?? null) && $validated['provider'] !== '' ? $validated['provider'] : 'all';
            if ($printProvider === 'unassigned') {
                $query->whereNull('assigned_user_id');
            } elseif ($printProvider !== 'all' && ctype_digit($printProvider)) {
                $query->where('assigned_user_id', (int) $printProvider);
            }

            if ($search !== '') {
                $escaped = addcslashes($search, '%_\\');
                $like = '%'.$escaped.'%';
                $query->where(function (Builder $subQuery) use ($like): void {
                    $subQuery->where('client_name', 'ilike', $like)
                        ->orWhere('client_phone', 'ilike', $like)
                        ->orWhere('title', 'ilike', $like);
                });
            }
        }

        $items = $query
            ->with('assignedUser:id,name')
            ->orderBy('scheduled_start_at')
            ->orderBy('id')
            ->limit(TablePagination::PRINT_CAP + 1)
            ->get();

        $truncated = $items->count() > TablePagination::PRINT_CAP;
        $rows = $items->take(TablePagination::PRINT_CAP)->map(static function (Appointment $appointment) use ($timezone): array {
            $startLocal = $appointment->scheduled_start_at->setTimezone($timezone);
            $endLocal = $appointment->scheduled_end_at->setTimezone($timezone);

            return [
                'when' => $startLocal->format('M j, Y g:i A').' – '.$endLocal->format('g:i A'),
                'client' => $appointment->client_name,
                'phone' => $appointment->client_phone,
                'title' => $appointment->title,
                'provider' => $appointment->relationLoaded('assignedUser') && $appointment->assignedUser !== null
                    ? $appointment->assignedUser->name
                    : 'Unassigned',
                'type' => $appointment->booking_type === Appointment::BOOKING_WALK_IN ? 'Walk-In' : 'Scheduled',
                'status' => ucfirst(str_replace('_', ' ', $appointment->status)),
            ];
        })->values()->all();

        $activeFilters = [];
        if ($ids !== []) {
            $activeFilters[] = ['label' => 'Selection', 'value' => count($ids).' selected'];
        } else {
            $activeFilters[] = ['label' => 'View', 'value' => ucfirst($view).' ('.$anchorLocal->format('M j, Y').')'];
            if ($status !== 'all') {
                $activeFilters[] = ['label' => 'Status', 'value' => ucfirst(str_replace('_', ' ', $status))];
            }
            if ($bookingType !== 'all') {
                $activeFilters[] = ['label' => 'Type', 'value' => $bookingType === Appointment::BOOKING_WALK_IN ? 'Walk-In' : 'Scheduled'];
            }
            if ($search !== '') {
                $activeFilters[] = ['label' => 'Search', 'value' => $search];
            }
        }

        return Inertia::render('workspace/print/table-report', TablePagination::buildPrintProps(
            organization: $organization,
            title: 'Appointments',
            columns: [
                ['key' => 'when', 'label' => 'Date & Time'],
                ['key' => 'client', 'label' => $labels['client']],
                ['key' => 'phone', 'label' => 'Phone'],
                ['key' => 'title', 'label' => 'Service / Title'],
                ['key' => 'provider', 'label' => $labels['provider']],
                ['key' => 'type', 'label' => 'Type'],
                ['key' => 'status', 'label' => 'Status'],
            ],
            rows: $rows,
            activeFilters: $activeFilters,
            backUrl: route('workspace.appointments.index'),
            truncated: $truncated,
        ));
    }

    public function sendReminder(
        SendAppointmentReminderRequest $request,
        WorkspaceOrganization $workspace,
        Appointment $appointment,
        AppointmentReminderService $reminderService,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless($actor instanceof User, 403);

        $validated = $request->validated();
        $channel = (string) $validated['channel'];
        $kind = is_string($validated['kind'] ?? null) ? $validated['kind'] : AppointmentReminderService::KIND_REMINDER;
        $recipientEmail = is_string($validated['recipient_email'] ?? null) ? $validated['recipient_email'] : null;

        $reminderService->send(
            organization: $organization,
            appointment: $appointment,
            actor: $actor,
            channel: $channel,
            recipientEmail: $recipientEmail,
            subject: (string) $validated['subject'],
            message: (string) $validated['message'],
            kind: $kind,
        );

        $toastMessage = match ($channel) {
            AppointmentReminderService::CHANNEL_EMAIL => $kind === AppointmentReminderService::KIND_REMINDER
                ? 'Appointment reminder emailed.'
                : 'Rebook email sent.',
            AppointmentReminderService::CHANNEL_SMS => 'SMS action logged.',
            default => 'Message copy logged.',
        };

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $toastMessage,
        ]);

        return back();
    }

    public function sendBulkReminders(
        SendBulkAppointmentRemindersRequest $request,
        WorkspaceOrganization $workspace,
        AppointmentReminderService $reminderService,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless($actor instanceof User, 403);

        $ids = array_values(array_unique(array_map('strval', (array) $request->validated('appointment_ids'))));

        $appointments = Appointment::query()
            ->whereIn('id', $ids)
            ->with(['assignedUser:id,name', 'client:id,display_name,email,phone'])
            ->get();

        $result = $reminderService->sendBulk($organization, $appointments, $actor);

        $summaryParts = ["Queued {$result['queued_count']} appointment ".($result['queued_count'] === 1 ? 'reminder' : 'reminders')];
        if ($result['skipped_inactive_count'] > 0) {
            $summaryParts[] = "skipped {$result['skipped_inactive_count']} inactive";
        }
        if ($result['skipped_no_email_count'] > 0) {
            $summaryParts[] = "skipped {$result['skipped_no_email_count']} without email";
        }

        Inertia::flash('toast', [
            'type' => $result['queued_count'] > 0 ? 'success' : 'warning',
            'message' => implode(' · ', $summaryParts).'.',
        ]);
        Inertia::flash('bulk_reminder_result', $result);

        return back();
    }
}
