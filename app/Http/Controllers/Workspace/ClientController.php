<?php

namespace App\Http\Controllers\Workspace;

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
use App\Support\AuditLog;
use App\Support\IntakeQrCode;
use App\Support\IntakeSubmissionPresenter;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class ClientController extends Controller
{
    private const PER_PAGE = 12;

    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        $search = trim($request->string('search')->toString());
        $rawStatus = $request->string('status')->toString();
        $status = in_array($rawStatus, ['active', 'archived', 'all'], true) ? $rawStatus : 'active';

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

        if ($search !== '') {
            $this->applySearch($clientsQuery, $search);
        }

        $paginator = $clientsQuery
            ->orderBy('display_name')
            ->orderBy('id')
            ->paginate(self::PER_PAGE)
            ->withQueryString();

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

        return Inertia::render('Workspace/Clients/Index', [
            'filters' => [
                'search' => $search,
                'status' => $status,
            ],
            'counts' => $counts,
            'clients' => [
                'data' => $paginator->getCollection()->map(fn (Client $client): array => $this->serializeDirectoryClient($client))->values()->all(),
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
            'linkableClients' => $this->linkableClients(),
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
                    'title' => $appointment->title,
                ];
            }
        }

        $serviceRecords = $client->serviceRecords()
            ->with(['recordedBy:id,name', 'catalogItem:id,default_price_minor', 'revisions'])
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
            ->map(static fn (Payment $payment): array => PaymentPresenter::toArray($payment, $organization->timezone, $methodLabels))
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
                'isActive' => $item->is_active,
            ])
            ->values()
            ->all();

        $nowLocal = now($organization->timezone);

        return Inertia::render('Workspace/Clients/Show', [
            'client' => [
                'id' => $client->id,
                'displayName' => $client->display_name,
                'phone' => $client->phone,
                'email' => $client->email,
                'metadata' => $client->metadata,
                'isArchived' => $client->isArchived(),
                'archivedAt' => $client->archived_at?->toIso8601String(),
                'createdAt' => $client->created_at?->toIso8601String(),
            ],
            'serviceRecords' => $serviceRecords,
            'serviceCatalogItems' => $serviceCatalogItems,
            'payments' => $payments,
            'attachments' => $attachments,
            'currency' => $organization->default_currency ?? 'PHP',
            'intakeSubmissions' => $intakeSubmissions,
            'unlinkedSubmissions' => $unlinkedSubmissions,
            'linkableClients' => $this->linkableClients(),
            'defaultOccurredAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
            'defaultPaidAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
            'prefillAppointment' => $prefillAppointment,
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

        $client = DB::transaction(function () use ($request, $actor, $linkSubmissionId): Client {
            $created = Client::query()->create($request->clientAttributes());

            if (is_string($linkSubmissionId) && $linkSubmissionId !== '') {
                $submission = IntakeSubmission::query()->findOrFail($linkSubmissionId);
                $submission->linkClient($created, $actor);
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
        $client->save();

        AuditLog::record(
            'clients',
            'updated',
            "Updated client {$client->display_name}.",
            $client,
            ['changed_fields' => $changedFields],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['client']} details updated.",
        ]);

        return to_route('workspace.clients.show', $client);
    }

    /**
     * @param  Builder<Client>  $query
     */
    private function applySearch(Builder $query, string $search): void
    {
        $escaped = addcslashes($search, '%_\\');
        $like = '%'.$escaped.'%';
        $digits = preg_replace('/\D+/', '', $search) ?? '';

        if (strlen($digits) >= 4 && str_starts_with($digits, '0')) {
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
    private function serializeDirectoryClient(Client $client): array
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

        return [
            'id' => $record->id,
            'serviceCatalogItemId' => $record->service_catalog_item_id,
            'defaultPriceFormatted' => $catalogItem !== null
                ? number_format($catalogItem->default_price_minor / 100, 2, '.', '')
                : null,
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

    /**
     * @return list<array{id: string, displayName: string, phone: ?string}>
     */
    private function linkableClients(): array
    {
        return array_values(
            Client::query()
                ->whereNull('archived_at')
                ->orderBy('display_name')
                ->orderBy('id')
                ->limit(250)
                ->get(['id', 'display_name', 'phone'])
                ->map(static fn (Client $client): array => [
                    'id' => $client->id,
                    'displayName' => $client->display_name,
                    'phone' => $client->phone,
                ])
                ->all(),
        );
    }
}
