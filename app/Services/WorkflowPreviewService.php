<?php

namespace App\Services;

use App\Models\Organization;
use App\Models\Payment;
use App\Models\User;
use App\Support\WorkspaceOrganization;

class WorkflowPreviewService
{
    /**
     * Build a strictly in-memory Demo Client Profile payload for the guided walkthrough.
     *
     * @return array<string, mixed>
     */
    public function clientProfilePayload(Organization $organization, ?User $actor = null): array
    {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $nowLocal = now($timezone);
        $serviceAtLocal = $nowLocal->copy()->subMinutes(45);
        $paidAtLocal = $nowLocal->copy()->subMinutes(15);
        $followUpDate = $nowLocal->copy()->addDays(30)->format('Y-m-d');
        $providerName = $actor !== null ? $actor->name : 'Staff Member';
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);
        $verticalSample = $this->verticalSampleContent(WorkspaceOrganization::presetKeyFor($organization));

        $sampleClientId = 'tour-preview-client';
        $sampleRecordId = 'tour-preview-record';
        $samplePaymentId = 'tour-preview-payment';
        $sampleSubmissionId = 'tour-preview-submission';

        $billedMinor = 150000;
        $confirmedPaidMinor = 100000;
        $pendingMinor = 0;
        $balanceDueMinor = 50000;

        $serviceRecords = [
            [
                'id' => $sampleRecordId,
                'serviceCatalogItemId' => null,
                'defaultPriceFormatted' => '1500.00',
                'billedAmountMinor' => $billedMinor,
                'billedAmountFormatted' => '1500.00',
                'suggestedPaymentFormatted' => '500.00',
                'confirmedPaidMinor' => $confirmedPaidMinor,
                'pendingAmountMinor' => $pendingMinor,
                'balanceDueMinor' => $balanceDueMinor,
                'paymentStatus' => 'partial',
                'title' => $verticalSample['title'],
                'summary' => $verticalSample['summary'],
                'notes' => 'Sample walkthrough note (internal only — never sent automatically).',
                'occurredAt' => $serviceAtLocal->toIso8601String(),
                'occurredAtLocal' => $serviceAtLocal->format('Y-m-d\TH:i'),
                'nextFollowUpAt' => $followUpDate,
                'followUpNote' => $verticalSample['followUpNote'],
                'followUpCompletedAt' => null,
                'metadata' => null,
                'recordedByName' => $providerName,
                'assignedUserId' => $actor !== null ? (string) $actor->id : null,
                'assignedUserName' => $providerName,
                'summarySentAt' => null,
                'summarySentCount' => 0,
                'summaryLastChannel' => null,
                'summaryLastRecipient' => null,
                'isFullyPaid' => false,
                'revisions' => [],
            ],
        ];

        $payments = [
            [
                'id' => $samplePaymentId,
                'clientId' => $sampleClientId,
                'clientName' => 'Maria Santos',
                'serviceRecordId' => $sampleRecordId,
                'serviceRecordTitle' => $verticalSample['title'],
                'serviceRecordBilledMinor' => $billedMinor,
                'serviceRecordConfirmedPaidMinor' => $confirmedPaidMinor,
                'amountMinor' => $confirmedPaidMinor,
                'amountFormatted' => '1000.00',
                'currency' => $currency,
                'method' => 'gcash',
                'methodLabel' => $methodLabels['gcash'] ?? 'GCash',
                'payerType' => 'client',
                'payerName' => null,
                'status' => Payment::STATUS_CONFIRMED,
                'providerReference' => 'GCASH-DEMO-0198',
                'paidAt' => $paidAtLocal->toIso8601String(),
                'paidAtLocal' => $paidAtLocal->format('Y-m-d\TH:i'),
                'createdAt' => $paidAtLocal->toIso8601String(),
                'replacesPaymentId' => null,
                'voidedAt' => null,
                'voidedByName' => null,
                'voidReason' => null,
            ],
        ];

        $intakeSubmissions = [
            [
                'id' => $sampleSubmissionId,
                'formName' => $verticalSample['intakeFormName'],
                'versionNumber' => 1,
                'submittedAt' => $nowLocal->copy()->subHours(2)->toIso8601String(),
                'consentedAt' => $nowLocal->copy()->subHours(2)->toIso8601String(),
                'signerName' => 'Maria Santos',
                'signerRelationship' => 'Self',
                'hasSignatureRecord' => true,
                'hasSignatureImage' => false,
                'suggestedClient' => [
                    'displayName' => 'Maria Santos',
                    'phone' => '+63 917 555 0198',
                    'email' => 'maria.santos@example.com',
                ],
                'linkedClient' => [
                    'id' => $sampleClientId,
                    'displayName' => 'Maria Santos',
                    'isArchived' => false,
                ],
                'consentSnapshot' => [
                    'title' => 'Data Privacy Consent (RA 10173)',
                    'text' => 'I consent to the collection and processing of my information for service delivery and record-keeping.',
                    'required' => true,
                    'signatureRequired' => true,
                ],
                'sections' => [],
                'linkHistory' => [],
            ],
        ];

        return [
            'is_tour_preview' => true,
            'providers' => [
                [
                    'id' => $actor !== null ? (string) $actor->id : 'tour-preview-provider',
                    'name' => $providerName,
                ],
            ],
            'client' => [
                'id' => $sampleClientId,
                'displayName' => 'Maria Santos',
                'phone' => '+63 917 555 0198',
                'email' => 'maria.santos@example.com',
                'metadata' => null,
                'isArchived' => false,
                'archivedAt' => null,
                'createdAt' => $nowLocal->copy()->subDays(14)->toIso8601String(),
                'hasSignedIntake' => true,
            ],
            'publicIntakeUrl' => null,
            'publicIntakeQrSvg' => null,
            'publicIntakeFormName' => $verticalSample['intakeFormName'],
            'serviceRecords' => $serviceRecords,
            'serviceCatalogItems' => [],
            'balanceSummary' => [
                'totalBilledMinor' => $billedMinor,
                'totalConfirmedPaidMinor' => $confirmedPaidMinor,
                'totalPendingMinor' => $pendingMinor,
                'balanceDueMinor' => $balanceDueMinor,
            ],
            'payments' => $payments,
            'attachments' => [],
            'currency' => $currency,
            'intakeSubmissions' => $intakeSubmissions,
            'unlinkedSubmissions' => [],
            'defaultOccurredAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
            'defaultPaidAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
            'prefillAppointment' => null,
        ];
    }

    /**
     * @return array{title: string, summary: string, followUpNote: string, intakeFormName: string}
     */
    private function verticalSampleContent(?string $vertical): array
    {
        return match (strtolower((string) $vertical)) {
            'dental' => [
                'title' => 'Oral Prophylaxis & Consultation',
                'summary' => 'Routine cleaning completed with oral hygiene guidance.',
                'followUpNote' => 'Recommended 6-month dental check-up and cleaning.',
                'intakeFormName' => 'Patient Intake & Consent Form',
            ],
            'salon', 'barbershop', 'salon_barbershop' => [
                'title' => 'Haircut & Treatment',
                'summary' => 'Precision cut and nourishing scalp treatment completed.',
                'followUpNote' => 'Check in for trim or treatment refresh.',
                'intakeFormName' => 'Client Intake & Consent Form',
            ],
            'spa', 'wellness', 'spa_wellness' => [
                'title' => 'Signature Massage & Facial',
                'summary' => 'Full-body relaxation session and hydrating facial.',
                'followUpNote' => 'Invite back for monthly wellness session.',
                'intakeFormName' => 'Guest Intake & Consent Form',
            ],
            'pet_care' => [
                'title' => 'Full Grooming & Nail Trim — Bantay',
                'summary' => 'Bath, coat trim, nail clipping, and ear cleaning completed.',
                'followUpNote' => 'Schedule next monthly full grooming session.',
                'intakeFormName' => 'Pet Care Intake, Waiver & Consent Form',
            ],
            'tattoo_studio' => [
                'title' => 'Custom Forearm Piece — Session 1',
                'summary' => 'Outline and primary shading completed with sterile setup.',
                'followUpNote' => 'Two-week healing check and aftercare review.',
                'intakeFormName' => 'Tattoo & Piercing Waiver & Consent Form',
            ],
            default => [
                'title' => 'Consultation & Standard Service',
                'summary' => 'Initial consultation and requested service completed.',
                'followUpNote' => 'Confirm satisfaction and schedule next visit.',
                'intakeFormName' => 'Client Intake & Consent Form',
            ],
        };
    }
}
