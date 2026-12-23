<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Support\IntakeQrCode;
use App\Support\IntakeSubmissionPresenter;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class CheckInController extends Controller
{
    /**
     * @var list<string>
     */
    private const STATUSES = ['all', 'unlinked', 'linked'];

    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [IntakeSubmission::class, $organization]);

        $validated = $request->validate([
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'search' => ['nullable', 'string', 'max:120'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'inspect' => ['nullable', 'string', 'max:36'],
        ]);

        $status = $validated['status'] ?? 'all';
        $search = trim((string) ($validated['search'] ?? ''));
        $dateFrom = is_string($validated['date_from'] ?? null) ? $validated['date_from'] : '';
        $dateTo = is_string($validated['date_to'] ?? null) ? $validated['date_to'] : '';
        $timezone = $organization->timezone ?: 'Asia/Manila';

        if ($dateFrom !== '' && $dateTo !== '' && $dateFrom > $dateTo) {
            [$dateFrom, $dateTo] = [$dateTo, $dateFrom];
        }

        $counts = [
            'all' => IntakeSubmission::query()->count(),
            'unlinked' => IntakeSubmission::query()->whereNull('client_id')->count(),
            'linked' => IntakeSubmission::query()->whereNotNull('client_id')->count(),
        ];

        $query = IntakeSubmission::query()
            ->with([
                'formVersion',
                'intakeForm:id,name',
                'client:id,display_name,archived_at',
                'linkChanges.previousClient:id,display_name',
                'linkChanges.client:id,display_name',
                'media',
            ]);

        if ($status === 'unlinked') {
            $query->whereNull('client_id');
        } elseif ($status === 'linked') {
            $query->whereNotNull('client_id');
        }

        if ($search !== '') {
            $this->applySearch($query, $search);
        }

        if ($dateFrom !== '') {
            $startLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateFrom, $timezone);
            if ($startLocal !== null) {
                $query->where('submitted_at', '>=', $startLocal->startOfDay()->utc());
            }
        }

        if ($dateTo !== '') {
            $endLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateTo, $timezone);
            if ($endLocal !== null) {
                $query->where('submitted_at', '<=', $endLocal->endOfDay()->utc());
            }
        }

        $paginator = $query
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->paginate(20)
            ->withQueryString();

        $inspectedSubmission = null;
        $inspectId = $validated['inspect'] ?? null;
        if (is_string($inspectId) && $inspectId !== '') {
            $inspectedModel = IntakeSubmission::query()
                ->with([
                    'formVersion',
                    'intakeForm:id,name',
                    'client:id,display_name,archived_at',
                    'linkChanges.previousClient:id,display_name',
                    'linkChanges.client:id,display_name',
                    'media',
                ])
                ->find($inspectId);

            if ($inspectedModel !== null) {
                $inspectedSubmission = IntakeSubmissionPresenter::toArray($inspectedModel);
            }
        }

        $linkableClients = array_values(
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

        $publishedForm = IntakeForm::query()
            ->where('status', IntakeForm::STATUS_PUBLISHED)
            ->orderByDesc('published_at')
            ->first();

        $publicIntakeUrl = $publishedForm !== null && $publishedForm->isAcceptingSubmissions()
            ? route('intake.show', $publishedForm)
            : null;

        return Inertia::render('workspace/check-ins/index', [
            'filters' => [
                'status' => $status,
                'search' => $search,
                'date_from' => $dateFrom,
                'date_to' => $dateTo,
            ],
            'counts' => $counts,
            'timezone' => $timezone,
            'submissions' => [
                'data' => $paginator->getCollection()
                    ->map(static fn (IntakeSubmission $submission): array => IntakeSubmissionPresenter::toArray($submission))
                    ->values()
                    ->all(),
                'currentPage' => $paginator->currentPage(),
                'lastPage' => $paginator->lastPage(),
                'perPage' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
                'prevPageUrl' => $paginator->previousPageUrl(),
                'nextPageUrl' => $paginator->nextPageUrl(),
            ],
            'inspectedSubmission' => $inspectedSubmission,
            'linkableClients' => $linkableClients,
            'publicIntakeUrl' => $publicIntakeUrl,
            'publicIntakeQrSvg' => $publicIntakeUrl !== null ? IntakeQrCode::svg($publicIntakeUrl) : null,
            'publicIntakeFormName' => $publicIntakeUrl !== null ? $publishedForm->name : null,
        ]);
    }

    /**
     * @param  Builder<IntakeSubmission>  $query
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
            $subQuery->where('signer_name', 'ilike', $like)
                ->orWhereRaw('cast(answers as text) ilike ?', [$like])
                ->orWhereHas('client', function (Builder $clientQuery) use ($like, $digits): void {
                    $clientQuery->where('display_name', 'ilike', $like)
                        ->orWhere('phone', 'ilike', $like);

                    if (strlen($digits) >= 3) {
                        $clientQuery->orWhereRaw(
                            "regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') like ?",
                            ['%'.$digits.'%'],
                        );
                    }
                });

            if (strlen($digits) >= 3) {
                $subQuery->orWhereRaw(
                    "regexp_replace(cast(answers as text), '[^0-9]', '', 'g') like ?",
                    ['%'.$digits.'%'],
                );
            }
        });
    }
}
