<?php

namespace App\Http\Controllers\Workspace;

use App\Enums\WorkspacePermission;
use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\UpsertClientRequest;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Payment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\ServiceRecordRevision;
use App\Models\User;
use App\Services\ClientPreviewService;
use App\Services\ServiceRecordAttachmentService;
use App\Support\AuditLog;
use App\Support\BillingBalance;
use App\Support\IntakeQrCode;
use App\Support\IntakeSubmissionPresenter;
use App\Support\PaymentPresenter;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class ClientController extends Controller
{
    private const PER_PAGE = 10;

    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        $search = trim($request->string('search')->toString());
        $rawStatus = $request->string('status')->toString();
        $status = in_array($rawStatus, ['active', 'archived', 'all'], true) ? $rawStatus : 'active';
        $rawBalance = $request->string('balance')->toString();
        $balance = in_array($rawBalance, ['all', 'with_balance'], true) ? $rawBalance : 'all';
        $perPage = TablePagination::resolvePerPage($request, self::PER_PAGE);

        $counts = [
            'active' => Client::query()->whereNull('archived_at')->count(),
            'archived' => Client::query()->whereNotNull('archived_at')->count(),
            'all' => Client::query()->count(),
        ];

        $clientsQuery = Client::query()
            ->withCount('serviceRecords')
            ->withMax('serviceRecords', 'occurred_at');

        if ($status === 'active') {
            $clientsQuery->whereNull('archived_at');
        } elseif ($status === 'archived') {
            $clientsQuery->whereNotNull('archived_at');
        }

        if ($balance === 'with_balance') {
            $clientsQuery->whereExists(function ($subQuery) use ($organization): void {
                $subQuery->selectRaw('1')
                    ->from('service_records')
                    ->whereColumn('service_records.client_id', 'clients.id')
                    ->where('service_records.organization_id', $organization->id)
                    ->where('service_records.billed_amount_minor', '>', 0)
                    ->whereRaw(
                        'service_records.billed_amount_minor > coalesce((select sum(p.amount_minor) from payments p where p.organization_id = service_records.organization_id and p.service_record_id = service_records.id and p.status = ?), 0)',
                        [Payment::STATUS_CONFIRMED],
                    );
            });
        }

        if ($search !== '') {
            $this->applySearch($clientsQuery, $search);
        }

        $paginator = $clientsQuery
            ->orderBy('display_name')
            ->orderBy('id')
            ->paginate($perPage)
            ->withQueryString();

        $pageClientIds = $paginator->getCollection()->pluck('id')->all();
        /** @var array<string, int> $clientBalances */
        $clientBalances = [];

        if ($pageClientIds !== []) {
            $billedRecords = ServiceRecord::query()
                ->whereIn('client_id', $pageClientIds)
                ->where('billed_amount_minor', '>', 0)
                ->withSum(['payments as confirmed_paid_minor' => static fn ($q) => $q->where('status', Payment::STATUS_CONFIRMED)], 'amount_minor')
                ->get(['id', 'client_id', 'billed_amount_minor']);

            foreach ($billedRecords as $billedRecord) {
                $confirmedMinor = (int) ($billedRecord->getAttribute('confirmed_paid_minor') ?? 0);
                $remainingMinor = max(0, ((int) $billedRecord->billed_amount_minor) - $confirmedMinor);
                $clientBalances[$billedRecord->client_id] = ($clientBalances[$billedRecord->client_id] ?? 0) + $remainingMinor;
            }
        }

        $unlinkedSubmissions = IntakeSubmission::query()
            ->with(['formVersion', 'intakeForm:id,name', 'client:id,display_name,archived_at', 'media'])
            ->whereNull('client_id')
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->limit(20)
            ->get()
            ->map(static fn (IntakeSubmission $submission): array => IntakeSubmissionPresenter::toArray($submission))
            ->values()
            ->all();

        $recentSubmissions = IntakeSubmission::query()
            ->with(['formVersion', 'intakeForm:id,name', 'client:id,display_name,archived_at', 'linkChanges.previousClient:id,display_name', 'linkChanges.client:id,display_name', 'media'])
            ->whereNotNull('client_id')
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->limit(8)
            ->get()
            ->map(static fn (IntakeSubmission $submission): array => IntakeSubmissionPresenter::toArray($submission))
            ->values()
            ->all();

        $publishedForm = IntakeForm::query()
            ->where('status', IntakeForm::STATUS_PUBLISHED)
            ->orderByDesc('published_at')
            ->first();

        $publicIntakeUrl = $publishedForm !== null && $publishedForm->isAcceptingSubmissions()
            ? route('intake.show', $publishedForm)
            : null;

        return Inertia::render('workspace/clients/index', [
            'filters' => [
                'search' => $search,
                'status' => $status,
                'balance' => $balance,
                'perPage' => $perPage,
            ],
            'counts' => $counts,
            'currency' => $organization->default_currency ?? 'PHP',
            'clients' => [
                'data' => $paginator->getCollection()->map(fn (Client $client): array => $this->serializeDirectoryClient($client, $clientBalances[$client->id] ?? 0))->values()->all(),
                'currentPage' => $paginator->currentPage(),
                'lastPage' => $paginator->lastPage(),
                'perPage' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
                'prevPageUrl' => $paginator->previousPageUrl(),
                'nextPageUrl' => $paginator->nextPageUrl(),
            ],
            'unlinkedCount' => IntakeSubmission::query()->whereNull('client_id')->count(),
            'unlinkedSubmissions' => $unlinkedSubmissions,
            'recentSubmissions' => $recentSubmissions,
            'publicIntakeUrl' => $publicIntakeUrl,
            'publicIntakeQrSvg' => $publicIntakeUrl !== null ? IntakeQrCode::svg($publicIntakeUrl) : null,
            'publicIntakeFormName' => $publicIntakeUrl !== null ? $publishedForm->name : null,
            'organizationTimezone' => $organization->timezone,
        ]);
    }

    public function show(Request $request, WorkspaceOrganization $workspace, Client $client): Response
    {
        $organization = $workspace->requireModel();

        $appointmentId = $request->query('appointment_id');
        $prefillAppointment = null;

        if (is_string($appointmentId) && $appointmentId !== '') {
            $appointment = Appointment::query()
                ->where('client_id', $client->id)
                ->whereNull('service_record_id')
                ->find($appointmentId);

            if ($appointment !== null) {
                $prefillAppointment = [
                    'id' => $appointment->id,
                    'serviceCatalogItemId' => $appointment->service_catalog_item_id,
                    'assignedUserId' => $appointment->assigned_user_id !== null ? (string) $appointment->assigned_user_id : null,
                    'title' => $appointment->title,
                ];
            }
        }

        $serviceRecords = $client->serviceRecords()
            ->with(['recordedBy:id,name', 'assignedUser:id,name', 'catalogItem:id,default_price_minor', 'revisions', 'media'])
            ->withSum(['payments as confirmed_paid_minor' => static fn ($q) => $q->where('status', Payment::STATUS_CONFIRMED)], 'amount_minor')
            ->withSum(['payments as pending_amount_minor' => static fn ($q) => $q->where('status', Payment::STATUS_PENDING)], 'amount_minor')
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->get()
            ->map(fn (ServiceRecord $record): array => $this->serializeServiceRecord($record, $organization->timezone))
            ->values()
            ->all();

        $intakeSubmissions = $client->intakeSubmissions()
            ->with([
                'formVersion',
                'intakeForm:id,name',
                'client:id,display_name,archived_at',
                'linkChanges.previousClient:id,display_name',
                'linkChanges.client:id,display_name',
                'media',
            ])
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->get()
            ->map(static fn (IntakeSubmission $submission): array => IntakeSubmissionPresenter::toArray($submission))
            ->values()
            ->all();

        $attachments = $client->getMedia(Client::MEDIA_COLLECTION_ATTACHMENTS)
            ->sortByDesc('id')
            ->map(static function (Media $media) use ($client): array {
                $originalFilename = $media->getCustomProperty('original_filename');
                $uploadedByName = $media->getCustomProperty('uploaded_by_name');

                return [
                    'id' => $media->id,
                    'name' => $media->name,
                    'fileName' => is_string($originalFilename) && $originalFilename !== '' ? $originalFilename : $media->file_name,
                    'mimeType' => $media->mime_type ?? 'application/octet-stream',
                    'size' => $media->size,
                    'isImage' => str_starts_with((string) $media->mime_type, 'image/'),
                    'uploadedByName' => is_string($uploadedByName) && $uploadedByName !== '' ? $uploadedByName : null,
                    'createdAt' => $media->created_at?->toIso8601String(),
                    'viewUrl' => route('workspace.clients.attachments.show', [$client, $media]),
                    'downloadUrl' => route('workspace.clients.attachments.show', [$client, $media, 'download' => 1]),
                ];
            })
            ->values()
            ->all();

        $unlinkedSubmissions = IntakeSubmission::query()
            ->with(['formVersion', 'intakeForm:id,name'])
            ->whereNull('client_id')
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->limit(15)
            ->get()
            ->map(static fn (IntakeSubmission $submission): array => IntakeSubmissionPresenter::toArray($submission, false))
            ->values()
            ->all();

        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);

        $payments = $client->payments()
            ->with('serviceRecord:id,title')
            ->orderByRaw('coalesce(paid_at, created_at) desc')
            ->orderByDesc('id')
            ->get()
            ->map(static function (Payment $payment) use ($client, $organization, $methodLabels): array {
                $payment->setRelation('client', $client);

                return PaymentPresenter::toArray($payment, $organization->timezone, $methodLabels);
            })
            ->values()
            ->all();

        $serviceCatalogItems = ServiceCatalogItem::query()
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
                'defaultSummary' => $item->default_summary,
                'defaultDetailedNotes' => $item->default_detailed_notes,
                'defaultFollowUpDays' => $item->default_follow_up_days,
                'defaultFollowUpNote' => $item->default_follow_up_note,
                'isActive' => $item->is_active,
            ])
            ->values()
            ->all();

        $nowLocal = now($organization->timezone);

        $balanceSummary = [
            'totalBilledMinor' => array_sum(array_map(
                static fn (array $record): int => (int) ($record['billedAmountMinor'] ?? 0),
                $serviceRecords,
            )),
            'totalConfirmedPaidMinor' => array_sum(array_map(
                static fn (array $payment): int => $payment['status'] === Payment::STATUS_CONFIRMED ? (int) $payment['amountMinor'] : 0,
                $payments,
            )),
            'totalPendingMinor' => array_sum(array_map(
                static fn (array $payment): int => $payment['status'] === Payment::STATUS_PENDING ? (int) $payment['amountMinor'] : 0,
                $payments,
            )),
            'balanceDueMinor' => array_sum(array_map(
                static fn (array $record): int => (int) ($record['balanceDueMinor'] ?? 0),
                $serviceRecords,
            )),
        ];

        $client->loadExists(['intakeSubmissions as has_signed_intake']);

        $publishedForm = IntakeForm::query()
            ->where('status', IntakeForm::STATUS_PUBLISHED)
            ->orderByDesc('published_at')
            ->first();

        $publicIntakeUrl = $publishedForm !== null && $publishedForm->isAcceptingSubmissions()
            ? route('intake.show', $publishedForm)
            : null;

        $providers = $organization->users()
            ->orderBy('name')
            ->get(['users.id', 'users.name'])
            ->map(static fn (User $member): array => [
                'id' => (string) $member->id,
                'name' => $member->name,
            ])
            ->values()
            ->all();

        return Inertia::render('workspace/clients/show', [
            'providers' => $providers,
            'client' => [
                'id' => $client->id,
                'displayName' => $client->display_name,
                'phone' => $client->phone,
                'email' => $client->email,
                'importantAlerts' => $client->important_alerts,
                'metadata' => $client->metadata,
                'isArchived' => $client->isArchived(),
                'archivedAt' => $client->archived_at?->toIso8601String(),
                'createdAt' => $client->created_at?->toIso8601String(),
                'hasSignedIntake' => (bool) $client->getAttribute('has_signed_intake'),
            ],
            'publicIntakeUrl' => $publicIntakeUrl,
            'publicIntakeQrSvg' => $publicIntakeUrl !== null ? IntakeQrCode::svg($publicIntakeUrl) : null,
            'publicIntakeFormName' => $publicIntakeUrl !== null ? $publishedForm->name : null,
            'serviceRecords' => $serviceRecords,
            'serviceCatalogItems' => $serviceCatalogItems,
            'balanceSummary' => $balanceSummary,
            'payments' => $payments,
            'attachments' => $attachments,
            'currency' => $organization->default_currency ?? 'PHP',
            'intakeSubmissions' => $intakeSubmissions,
            'unlinkedSubmissions' => $unlinkedSubmissions,
            'defaultOccurredAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
            'defaultPaidAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
            'prefillAppointment' => $prefillAppointment,
            'initialAction' => $request->query('action') === 'log_service' ? 'log_service' : null,
        ]);
    }

    public function preview(
        WorkspaceOrganization $workspace,
        Client $client,
        ClientPreviewService $previewService,
    ): JsonResponse {
        Gate::authorize('view', $client);

        $organization = $workspace->requireModel();

        return response()->json($previewService->build($organization, $client));
    }

    public function search(Request $request, WorkspaceOrganization $workspace): JsonResponse
    {
        $organization = $workspace->requireModel();
        $actor = $request->user();

        if (! $actor instanceof User || ! $actor->hasWorkspacePermission(WorkspacePermission::ClientsManage, $organization)) {
            abort(403);
        }

        $q = trim($request->string('q')->toString());
        $includeServiceRecords = $request->boolean('include_service_records');

        $query = Client::query()->whereNull('archived_at');

        if ($includeServiceRecords) {
            $query->with(['serviceRecords' => static function ($subQuery): void {
                $subQuery->select(['id', 'client_id', 'service_catalog_item_id', 'billed_amount_minor', 'title', 'occurred_at'])
                    ->with('catalogItem:id,default_price_minor')
                    ->withSum(['payments as confirmed_paid_minor' => static fn ($p) => $p->where('status', Payment::STATUS_CONFIRMED)], 'amount_minor')
                    ->withSum(['payments as pending_amount_minor' => static fn ($p) => $p->where('status', Payment::STATUS_PENDING)], 'amount_minor')
                    ->orderByDesc('occurred_at')
                    ->limit(25);
            }]);
        }

        if ($q !== '') {
            $this->applySearch($query, $q);
            $clients = $query
                ->orderBy('display_name')
                ->orderBy('id')
                ->limit(20)
                ->get(['id', 'display_name', 'phone']);
        } else {
            $clients = $query
                ->orderByDesc('updated_at')
                ->orderBy('display_name')
                ->limit(15)
                ->get(['id', 'display_name', 'phone']);
        }

        $clientIds = $clients->pluck('id')->all();
        /** @var array<string, int> $balances */
        $balances = [];

        if ($clientIds !== []) {
            $billedRecords = ServiceRecord::query()
                ->whereIn('client_id', $clientIds)
                ->where('billed_amount_minor', '>', 0)
                ->withSum(['payments as confirmed_paid_minor' => static fn ($p) => $p->where('status', Payment::STATUS_CONFIRMED)], 'amount_minor')
                ->get(['id', 'client_id', 'billed_amount_minor']);

            foreach ($billedRecords as $billedRecord) {
                $confirmedMinor = (int) ($billedRecord->getAttribute('confirmed_paid_minor') ?? 0);
                $remainingMinor = max(0, ((int) $billedRecord->billed_amount_minor) - $confirmedMinor);
                $balances[$billedRecord->client_id] = ($balances[$billedRecord->client_id] ?? 0) + $remainingMinor;
            }
        }

        return response()->json([
            'clients' => $clients->map(static function (Client $client) use ($balances, $includeServiceRecords): array {
                $payload = [
                    'id' => $client->id,
                    'displayName' => $client->display_name,
                    'phone' => $client->phone,
                    'balanceDueMinor' => $balances[$client->id] ?? 0,
                ];

                if ($includeServiceRecords) {
                    $payload['serviceRecords'] = array_values(
                        $client->serviceRecords
                            ->map(static function (ServiceRecord $record): array {
                                $defaultPriceFormatted = $record->catalogItem !== null
                                    ? number_format($record->catalogItem->default_price_minor / 100, 2, '.', '')
                                    : null;
                                $confirmed = (int) ($record->getAttribute('confirmed_paid_minor') ?? 0);
                                $pending = (int) ($record->getAttribute('pending_amount_minor') ?? 0);
                                $billed = $record->billed_amount_minor;
                                $balanceDue = ($billed !== null && $billed > 0) ? max(0, $billed - $confirmed) : 0;
                                $suggested = ($billed !== null && $billed > 0)
                                    ? ($balanceDue > 0
                                        ? number_format($balanceDue / 100, 2, '.', '')
                                        : null)
                                    : $defaultPriceFormatted;

                                return [
                                    'id' => $record->id,
                                    'title' => $record->title,
                                    'occurredAt' => $record->occurred_at->toIso8601String(),
                                    'defaultPriceFormatted' => $defaultPriceFormatted,
                                    'suggestedAmountFormatted' => $suggested,
                                    'billedAmountMinor' => $billed ?? 0,
                                    'confirmedPaidMinor' => $confirmed,
                                    'pendingAmountMinor' => $pending,
                                    'balanceDueMinor' => $balanceDue,
                                ];
                            })
                            ->all(),
                    );
                }

                return $payload;
            })->values()->all(),
        ]);
    }

    public function store(UpsertClientRequest $request, WorkspaceOrganization $workspace): RedirectResponse
    {
        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $linkSubmissionId = $request->validated('link_submission_id');
        $canManageAppointments = $actor->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization);
        $appointmentId = $request->validated('appointment_id');
        $addToQueue = $request->boolean('add_to_queue') && $canManageAppointments;
        $stayOnCheckIns = $request->boolean('stay_on_check_ins');
        $timezone = $organization->timezone ?: 'Asia/Manila';

        $client = DB::transaction(function () use ($request, $actor, $linkSubmissionId, $addToQueue, $appointmentId, $canManageAppointments, $timezone): Client {
            $created = Client::query()->create($request->clientAttributes());

            if (is_string($linkSubmissionId) && $linkSubmissionId !== '') {
                $submission = IntakeSubmission::query()->findOrFail($linkSubmissionId);
                $submission->linkClient($created, $actor);
            }

            if (is_string($appointmentId) && $appointmentId !== '' && $canManageAppointments) {
                $appointment = Appointment::query()
                    ->whereNull('client_id')
                    ->findOrFail($appointmentId);

                $appointment->forceFill([
                    'client_id' => $created->id,
                    'client_name' => $created->display_name,
                    'client_phone' => $created->phone,
                ])->save();

                AuditLog::record(
                    'services',
                    'appointment_client_linked',
                    "Linked appointment {$appointment->title} to {$created->display_name}.",
                    $appointment,
                    array_filter([
                        'client_id' => $created->id,
                        'created_client' => true,
                        'intake_submission_id' => is_string($linkSubmissionId) && $linkSubmissionId !== '' ? $linkSubmissionId : null,
                    ], static fn (mixed $v): bool => $v !== null),
                    causer: $actor,
                );
            } elseif ($addToQueue) {
                $nowUtc = CarbonImmutable::now($timezone)->utc();
                $appointment = Appointment::query()->create([
                    'client_id' => $created->id,
                    'client_name' => $created->display_name,
                    'client_phone' => $created->phone,
                    'title' => 'Walk-In Check-In',
                    'scheduled_start_at' => $nowUtc,
                    'scheduled_end_at' => $nowUtc->addMinutes(30),
                    'booking_type' => Appointment::BOOKING_WALK_IN,
                    'status' => Appointment::STATUS_CHECKED_IN,
                ]);

                AuditLog::record(
                    'services',
                    'appointment_created',
                    "Added walk-in {$created->display_name} to today's queue.",
                    $appointment,
                    array_filter([
                        'booking_type' => Appointment::BOOKING_WALK_IN,
                        'status' => Appointment::STATUS_CHECKED_IN,
                        'intake_submission_id' => is_string($linkSubmissionId) && $linkSubmissionId !== '' ? $linkSubmissionId : null,
                    ], static fn (mixed $v): bool => $v !== null),
                    causer: $actor,
                );
            }

            return $created;
        });

        AuditLog::record(
            'clients',
            'created',
            "Created client {$client->display_name}.",
            $client,
            $linkSubmissionId !== null && $linkSubmissionId !== ''
                ? ['linked_submission_id' => $linkSubmissionId]
                : [],
            causer: $actor,
        );

        if ($stayOnCheckIns) {
            Inertia::flash('toast', [
                'type' => 'success',
                'message' => "{$labels['client']} {$client->display_name} created and linked.",
                'action' => [
                    'label' => 'Open Profile',
                    'url' => route('workspace.clients.show', $client),
                    'method' => 'get',
                ],
            ]);

            return to_route('workspace.check-ins.index');
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['client']} saved.",
        ]);

        return to_route('workspace.clients.show', $client);
    }

    public function update(UpsertClientRequest $request, WorkspaceOrganization $workspace, Client $client): RedirectResponse
    {
        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);

        $client->fill($request->clientAttributes());
        $changedFields = array_keys($client->getDirty());
        $alertsChanged = $client->isDirty('important_alerts');
        $client->save();

        if ($changedFields !== []) {
            AuditLog::record(
                'clients',
                'updated',
                "Updated client {$client->display_name}.",
                $client,
                ['changed_fields' => $changedFields],
            );
        }

        if ($alertsChanged) {
            AuditLog::record(
                'clients',
                $client->important_alerts !== null ? 'alert_updated' : 'alert_cleared',
                $client->important_alerts !== null
                    ? "Updated pinned alert for {$client->display_name}."
                    : "Cleared pinned alert for {$client->display_name}.",
                $client,
            );
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['client']} details updated.",
        ]);

        return to_route('workspace.clients.show', $client);
    }

    public function updateAlerts(Request $request, WorkspaceOrganization $workspace, Client $client): RedirectResponse
    {
        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);
        abort_unless($request->user()?->can(WorkspacePermission::ClientsManage->value), 403);

        $validated = $request->validate([
            'important_alerts' => ['nullable', 'string', 'max:1000'],
        ]);

        $rawAlerts = $validated['important_alerts'] ?? null;
        $normalized = is_string($rawAlerts) && trim($rawAlerts) !== '' ? trim($rawAlerts) : null;

        if ($client->important_alerts !== $normalized) {
            $client->forceFill(['important_alerts' => $normalized])->save();

            AuditLog::record(
                'clients',
                $normalized !== null ? 'alert_updated' : 'alert_cleared',
                $normalized !== null
                    ? "Updated pinned alert for {$client->display_name}."
                    : "Cleared pinned alert for {$client->display_name}.",
                $client,
            );
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $normalized !== null
                ? "{$labels['client']} alert saved."
                : "{$labels['client']} alert cleared.",
        ]);

        return back();
    }

    /**
     * @param  Builder<Client>  $query
     */
    private function applySearch(Builder $query, string $search): void
    {
        $escaped = addcslashes($search, '%_\\');
        $like = '%'.$escaped.'%';
        $digits = preg_replace('/\D+/', '', $search) ?? '';

        if (strlen($digits) >= 5 && str_starts_with($digits, '63')) {
            $digits = substr($digits, 2);
        } elseif (strlen($digits) >= 4 && str_starts_with($digits, '0')) {
            $digits = substr($digits, 1);
        }

        $query->where(function (Builder $subQuery) use ($like, $digits): void {
            $subQuery->where('display_name', 'ilike', $like)
                ->orWhere('phone', 'ilike', $like)
                ->orWhere('email', 'ilike', $like);

            if (strlen($digits) >= 3) {
                $subQuery->orWhereRaw(
                    "regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') like ?",
                    ['%'.$digits.'%'],
                );
            }
        });
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeDirectoryClient(Client $client, int $balanceDueMinor = 0): array
    {
        $rawLastService = $client->getAttribute('service_records_max_occurred_at');

        return [
            'id' => $client->id,
            'displayName' => $client->display_name,
            'phone' => $client->phone,
            'email' => $client->email,
            'metadata' => $client->metadata,
            'isArchived' => $client->isArchived(),
            'archivedAt' => $client->archived_at?->toIso8601String(),
            'serviceRecordsCount' => (int) ($client->getAttribute('service_records_count') ?? 0),
            'balanceDueMinor' => $balanceDueMinor,
            'lastServiceAt' => is_string($rawLastService) && $rawLastService !== ''
                ? CarbonImmutable::parse($rawLastService)->toIso8601String()
                : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeServiceRecord(ServiceRecord $record, string $timezone): array
    {
        $catalogItem = $record->relationLoaded('catalogItem') ? $record->catalogItem : null;
        $defaultPriceFormatted = $catalogItem !== null
            ? number_format($catalogItem->default_price_minor / 100, 2, '.', '')
            : null;
        $balance = BillingBalance::forServiceRecord(
            $record->billed_amount_minor,
            (int) ($record->getAttribute('confirmed_paid_minor') ?? 0),
            (int) ($record->getAttribute('pending_amount_minor') ?? 0),
        );
        $suggestedPaymentFormatted = ($balance['billedAmountMinor'] !== null && $balance['billedAmountMinor'] > 0)
            ? ($balance['balanceDueMinor'] > 0
                ? number_format($balance['balanceDueMinor'] / 100, 2, '.', '')
                : null)
            : $defaultPriceFormatted;

        return [
            'id' => $record->id,
            'serviceCatalogItemId' => $record->service_catalog_item_id,
            'defaultPriceFormatted' => $defaultPriceFormatted,
            'billedAmountFormatted' => $record->billed_amount_minor !== null
                ? number_format($record->billed_amount_minor / 100, 2, '.', '')
                : null,
            'grossAmountMinor' => $record->gross_amount_minor ?? $record->billed_amount_minor,
            'grossAmountFormatted' => ($record->gross_amount_minor ?? $record->billed_amount_minor) !== null
                ? number_format(($record->gross_amount_minor ?? $record->billed_amount_minor) / 100, 2, '.', '')
                : null,
            'discountType' => $record->discount_type ?: 'none',
            'discountValue' => $record->discount_value,
            'vatExemptAmountMinor' => (int) ($record->vat_exempt_amount_minor ?? 0),
            'discountAmountMinor' => (int) ($record->discount_amount_minor ?? 0),
            'isVatExemptApplied' => (bool) $record->is_vat_exempt_applied,
            'discountIdNumber' => $record->discount_id_number,
            'discountReason' => $record->discount_reason,
            'suggestedPaymentFormatted' => $suggestedPaymentFormatted,
            ...$balance,
            'title' => $record->title,
            'summary' => $record->summary,
            'notes' => $record->notes,
            'occurredAt' => $record->occurred_at->toIso8601String(),
            'occurredAtLocal' => $record->occurred_at->setTimezone($timezone)->format('Y-m-d\TH:i'),
            'nextFollowUpAt' => $record->next_follow_up_at?->format('Y-m-d'),
            'followUpNote' => $record->follow_up_note,
            'followUpCompletedAt' => $record->follow_up_completed_at?->toIso8601String(),
            'metadata' => $record->metadata,
            'recordedByName' => $record->relationLoaded('recordedBy') ? $record->recordedBy?->name : null,
            'assignedUserId' => $record->assigned_user_id !== null ? (string) $record->assigned_user_id : null,
            'assignedUserName' => $record->relationLoaded('assignedUser') ? $record->assignedUser?->name : null,
            'summarySentAt' => $record->summary_sent_at?->toIso8601String(),
            'summarySentCount' => (int) $record->summary_sent_count,
            'summaryLastChannel' => $record->summary_last_channel,
            'summaryLastRecipient' => $record->summary_last_recipient,
            'isFullyPaid' => $balance['billedAmountMinor'] === null || $balance['billedAmountMinor'] === 0 || $balance['balanceDueMinor'] === 0,
            'attachments' => ServiceRecordAttachmentService::serializeCollection($record),
            'revisions' => $record->relationLoaded('revisions')
                ? $record->revisions->map(static fn (ServiceRecordRevision $revision): array => [
                    'id' => $revision->id,
                    'previousValues' => $revision->previous_values,
                    'changedByName' => $revision->changed_by_name,
                    'changedAt' => $revision->changed_at->toIso8601String(),
                ])->values()->all()
                : [],
        ];
    }

    public function print(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        abort_unless($request->user()?->can(WorkspacePermission::ClientsManage->value), 403);

        $search = trim($request->string('search')->toString());
        $rawStatus = $request->string('status')->toString();
        $status = in_array($rawStatus, ['active', 'archived', 'all'], true) ? $rawStatus : 'active';
        $rawBalance = $request->string('balance')->toString();
        $balance = in_array($rawBalance, ['all', 'with_balance'], true) ? $rawBalance : 'all';
        $ids = TablePagination::parseSelectedIds($request);
        $currency = $organization->default_currency ?? 'PHP';
        $labels = WorkspaceOrganization::labelsFor($organization);

        $query = Client::query()->withCount('serviceRecords');

        if ($ids !== []) {
            $query->whereIn('id', $ids);
        } else {
            if ($status === 'active') {
                $query->whereNull('archived_at');
            } elseif ($status === 'archived') {
                $query->whereNotNull('archived_at');
            }

            if ($balance === 'with_balance') {
                $query->whereExists(function ($subQuery) use ($organization): void {
                    $subQuery->selectRaw('1')
                        ->from('service_records')
                        ->whereColumn('service_records.client_id', 'clients.id')
                        ->where('service_records.organization_id', $organization->id)
                        ->where('service_records.billed_amount_minor', '>', 0)
                        ->whereRaw(
                            'service_records.billed_amount_minor > coalesce((select sum(p.amount_minor) from payments p where p.organization_id = service_records.organization_id and p.service_record_id = service_records.id and p.status = ?), 0)',
                            [Payment::STATUS_CONFIRMED],
                        );
                });
            }

            if ($search !== '') {
                $this->applySearch($query, $search);
            }
        }

        $items = $query
            ->orderBy('display_name')
            ->orderBy('id')
            ->limit(TablePagination::PRINT_CAP + 1)
            ->get();

        $truncated = $items->count() > TablePagination::PRINT_CAP;
        $items = $items->take(TablePagination::PRINT_CAP);
        $clientIds = $items->pluck('id')->all();
        /** @var array<string, int> $clientBalances */
        $clientBalances = [];

        if ($clientIds !== []) {
            $billedRecords = ServiceRecord::query()
                ->whereIn('client_id', $clientIds)
                ->where('billed_amount_minor', '>', 0)
                ->withSum(['payments as confirmed_paid_minor' => static fn ($q) => $q->where('status', Payment::STATUS_CONFIRMED)], 'amount_minor')
                ->get(['id', 'client_id', 'billed_amount_minor']);

            foreach ($billedRecords as $billedRecord) {
                $confirmedMinor = (int) ($billedRecord->getAttribute('confirmed_paid_minor') ?? 0);
                $remainingMinor = max(0, ((int) $billedRecord->billed_amount_minor) - $confirmedMinor);
                $clientBalances[$billedRecord->client_id] = ($clientBalances[$billedRecord->client_id] ?? 0) + $remainingMinor;
            }
        }

        $rows = $items->map(static function (Client $client) use ($clientBalances, $currency): array {
            $balanceMinor = $clientBalances[$client->id] ?? 0;

            return [
                'name' => $client->display_name,
                'phone' => $client->phone,
                'email' => $client->email,
                'visits' => (string) $client->getAttribute('service_records_count'),
                'balance' => $balanceMinor > 0 ? $currency.' '.number_format($balanceMinor / 100, 2) : '—',
                'status' => $client->archived_at !== null ? 'Archived' : 'Active',
            ];
        })->values()->all();

        $activeFilters = [];
        if ($ids !== []) {
            $activeFilters[] = ['label' => 'Selection', 'value' => count($ids).' selected'];
        } else {
            if ($status !== 'active') {
                $activeFilters[] = ['label' => 'Status', 'value' => ucfirst($status)];
            }
            if ($balance !== 'all') {
                $activeFilters[] = ['label' => 'Balance', 'value' => 'With Balance'];
            }
            if ($search !== '') {
                $activeFilters[] = ['label' => 'Search', 'value' => $search];
            }
        }

        return Inertia::render('workspace/print/table-report', TablePagination::buildPrintProps(
            organization: $organization,
            title: $labels['clients'],
            columns: [
                ['key' => 'name', 'label' => $labels['client']],
                ['key' => 'phone', 'label' => 'Phone'],
                ['key' => 'email', 'label' => 'Email'],
                ['key' => 'visits', 'label' => 'Visits', 'align' => 'right'],
                ['key' => 'balance', 'label' => 'Balance Due', 'align' => 'right'],
                ['key' => 'status', 'label' => 'Status'],
            ],
            rows: $rows,
            activeFilters: $activeFilters,
            backUrl: route('workspace.clients.index'),
            truncated: $truncated,
        ));
    }
}
