<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalMetadata;
use App\Modules\Dental\DentalPreset;
use App\Services\ModuleAccessService;
use App\Support\BillingBalance;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class ServiceRecordPrintController extends Controller
{
    public function show(WorkspaceOrganization $workspace, ServiceRecord $serviceRecord): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('printSummary', $serviceRecord);

        $serviceRecord->load([
            'client:id,display_name,phone,email',
            'recordedBy:id,name',
            'assignedUser:id,name',
            'payments' => static fn ($query) => $query
                ->orderByRaw('coalesce(paid_at, created_at) desc')
                ->orderByDesc('id'),
        ]);

        $timezone = $organization->timezone;
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);
        $metadata = is_array($organization->metadata) ? $organization->metadata : [];
        $presetKey = WorkspaceOrganization::presetKeyFor($organization);
        $moduleAccess = app(ModuleAccessService::class);
        $activeModules = $moduleAccess->activeModuleKeys($organization);
        $dentalActive = in_array(DentalPreset::KEY, $activeModules, true);
        $client = $serviceRecord->client;
        $recordedBy = $serviceRecord->recordedBy;

        $confirmedPaidMinor = (int) $serviceRecord->payments
            ->where('status', Payment::STATUS_CONFIRMED)
            ->sum('amount_minor');
        $pendingAmountMinor = (int) $serviceRecord->payments
            ->where('status', Payment::STATUS_PENDING)
            ->sum('amount_minor');
        $balance = BillingBalance::forServiceRecord(
            $serviceRecord->billed_amount_minor,
            $confirmedPaidMinor,
            $pendingAmountMinor,
        );

        $payments = $serviceRecord->payments
            ->map(static function ($payment) use ($client, $timezone, $methodLabels): array {
                $payment->setRelation('client', $client);

                return [
                    ...PaymentPresenter::toArray($payment, $timezone, $methodLabels),
                    'paidAtFormatted' => $payment->paid_at?->setTimezone($timezone)->format('M j, Y, g:i A'),
                    'createdAtFormatted' => $payment->created_at?->setTimezone($timezone)->format('M j, Y, g:i A'),
                ];
            })
            ->values()
            ->all();

        return Inertia::render('workspace/print/visit-summary', [
            'documentTitle' => $serviceRecord->title,
            'organization' => [
                'name' => $organization->name,
                'slogan' => $organization->slogan,
                'contactEmail' => $organization->contact_email,
                'displaySettings' => $organization->resolvedDisplaySettings(),
                'logoUrl' => $organization->logoUrl(),
                'address' => $organization->resolvedAddress(),
                'phone' => $organization->resolvedPhone(),
                'labels' => WorkspaceOrganization::labelsFor($organization),
                'presetKey' => $presetKey,
                'enabledModules' => $activeModules,
                'verticalConfig' => $dentalActive ? [
                    'procedures' => DentalMetadata::PROCEDURES,
                    'surfaces' => DentalMetadata::SURFACES,
                ] : null,
            ],
            'client' => $client !== null ? [
                'id' => $client->id,
                'displayName' => $client->display_name,
                'phone' => $client->phone,
                'email' => $client->email,
            ] : null,
            'serviceRecord' => [
                'id' => $serviceRecord->id,
                'title' => $serviceRecord->title,
                'summary' => $serviceRecord->summary,
                'notes' => $serviceRecord->notes,
                'occurredAtFormatted' => $serviceRecord->occurred_at->setTimezone($timezone)->format('M j, Y, g:i A'),
                'recordedByName' => $recordedBy instanceof User ? $recordedBy->name : null,
                'assignedUserName' => $serviceRecord->relationLoaded('assignedUser') ? $serviceRecord->assignedUser?->name : null,
                'metadata' => $serviceRecord->metadata,
                ...$balance,
            ],
            'payments' => $payments,
            'timezone' => $timezone,
            'generatedAtFormatted' => now($timezone)->format('M j, Y, g:i A'),
            'backUrl' => $client !== null
                ? route('workspace.clients.show', $client)
                : route('dashboard'),
        ]);
    }
}
