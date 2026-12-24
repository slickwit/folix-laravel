<?php

namespace App\Modules\Dental;

use App\Models\IntakeForm;
use App\Models\Organization;
use App\Support\OrganizationContext;
use LogicException;

/**
 * Optional Dental preset: templates an Organization copies and then owns.
 *
 * Applying the preset copies UI labels and payment methods into the organization's
 * metadata and creates a draft intake form from the preset definition. Later changes
 * to this class leave existing copies unchanged.
 */
final class DentalPreset
{
    public const KEY = 'dental';

    public const VERSION = 1;

    public function __construct(private OrganizationContext $context) {}

    /**
     * Display labels for core domain terms.
     *
     * @return array<string, string>
     */
    public static function labels(): array
    {
        return [
            'organization' => 'Clinic',
            'client' => 'Patient',
            'clients' => 'Patients',
            'service_record' => 'Treatment',
            'service_records' => 'Treatments',
            'intake_form' => 'Patient information form',
            'intake_submission' => 'Patient intake',
            'receivables' => 'HMO & Receivables',
            'provider' => 'Dentist / Provider',
        ];
    }

    /**
     * Payment methods offered to the clinic, keyed by the stored `payments.method` value.
     *
     * @return array<string, string>
     */
    public static function paymentMethods(): array
    {
        return [
            'cash' => 'Cash',
            'gcash' => 'GCash',
            'hmo' => 'HMO',
            'bank_transfer' => 'Bank transfer',
            'card' => 'Card',
        ];
    }

    /**
     * Intake form definition. Fields with `maps_to` populate the core Client record;
     * fields mapped to `client.metadata.dental.*` follow DentalMetadata::clientRules().
     *
     * @return array{sections: list<array{key: string, title: string, fields: list<array<string, mixed>>}>}
     */
    public static function intakeFormDefinition(): array
    {
        return [
            'sections' => [
                [
                    'key' => 'personal',
                    'title' => 'Personal information',
                    'fields' => [
                        ['key' => 'full_name', 'type' => 'text', 'label' => 'Full name', 'required' => true, 'maps_to' => 'client.display_name'],
                        ['key' => 'birthdate', 'type' => 'date', 'label' => 'Birthdate', 'required' => true, 'maps_to' => 'client.metadata.dental.birthdate'],
                        ['key' => 'sex', 'type' => 'select', 'label' => 'Sex', 'required' => false, 'maps_to' => 'client.metadata.dental.sex', 'options' => [
                            ['value' => 'female', 'label' => 'Female'],
                            ['value' => 'male', 'label' => 'Male'],
                            ['value' => 'unspecified', 'label' => 'Prefer not to say'],
                        ]],
                        ['key' => 'mobile_number', 'type' => 'tel', 'label' => 'Mobile number', 'required' => true, 'maps_to' => 'client.phone'],
                        ['key' => 'email', 'type' => 'email', 'label' => 'Email', 'required' => false, 'maps_to' => 'client.email'],
                        ['key' => 'home_address', 'type' => 'textarea', 'label' => 'Home address', 'required' => true],
                        ['key' => 'occupation', 'type' => 'text', 'label' => 'Occupation', 'required' => false],
                    ],
                ],
                [
                    'key' => 'emergency_contact',
                    'title' => 'Emergency contact',
                    'fields' => [
                        ['key' => 'emergency_contact_name', 'type' => 'text', 'label' => 'Contact name', 'required' => true, 'maps_to' => 'client.metadata.dental.emergency_contact.name'],
                        ['key' => 'emergency_contact_phone', 'type' => 'tel', 'label' => 'Contact number', 'required' => true, 'maps_to' => 'client.metadata.dental.emergency_contact.phone'],
                        ['key' => 'emergency_contact_relationship', 'type' => 'text', 'label' => 'Relationship', 'required' => false, 'maps_to' => 'client.metadata.dental.emergency_contact.relationship'],
                    ],
                ],
                [
                    'key' => 'dental_history',
                    'title' => 'Dental history',
                    'fields' => [
                        ['key' => 'reason_for_visit', 'type' => 'select', 'label' => 'Reason for visit', 'required' => true, 'options' => self::options([
                            'Check-up or cleaning', 'Toothache', 'Tooth extraction', 'Filling', 'Braces consultation', 'Dentures', 'Other',
                        ])],
                        ['key' => 'last_dental_visit', 'type' => 'date', 'label' => 'Last dental visit', 'required' => false],
                        ['key' => 'previous_dentist', 'type' => 'text', 'label' => 'Previous dentist', 'required' => false],
                    ],
                ],
                [
                    'key' => 'medical_history',
                    'title' => 'Medical history',
                    'fields' => [
                        ['key' => 'in_good_health', 'type' => 'yes_no', 'label' => 'Are you in good health?', 'required' => true],
                        ['key' => 'under_medical_treatment', 'type' => 'yes_no', 'label' => 'Are you under medical treatment now?', 'required' => true],
                        ['key' => 'medical_conditions', 'type' => 'checkbox_group', 'label' => 'Do you have any of the following?', 'required' => false, 'maps_to' => 'client.metadata.dental.medical_conditions', 'options' => self::options(DentalMetadata::MEDICAL_CONDITIONS)],
                        ['key' => 'allergies', 'type' => 'checkbox_group', 'label' => 'Are you allergic to any of the following?', 'required' => false, 'maps_to' => 'client.metadata.dental.allergies', 'options' => self::options(DentalMetadata::ALLERGIES)],
                        ['key' => 'other_allergies', 'type' => 'text', 'label' => 'Other allergies', 'required' => false, 'maps_to' => 'client.metadata.dental.other_allergies'],
                        ['key' => 'current_medications', 'type' => 'textarea', 'label' => 'Current medications', 'required' => false, 'maps_to' => 'client.metadata.dental.medications'],
                        ['key' => 'pregnant_or_nursing', 'type' => 'yes_no', 'label' => 'Are you pregnant or nursing?', 'required' => false],
                        ['key' => 'smoker', 'type' => 'yes_no', 'label' => 'Do you smoke?', 'required' => false],
                    ],
                ],
                [
                    'key' => 'hmo',
                    'title' => 'HMO coverage',
                    'fields' => [
                        ['key' => 'hmo_provider', 'type' => 'select', 'label' => 'HMO provider', 'required' => false, 'maps_to' => 'client.metadata.dental.hmo.provider', 'options' => self::options(DentalMetadata::HMO_PROVIDERS)],
                        ['key' => 'hmo_member_id', 'type' => 'text', 'label' => 'HMO member ID', 'required' => false, 'maps_to' => 'client.metadata.dental.hmo.member_id'],
                    ],
                ],
            ],
        ];
    }

    /**
     * Consent configuration for the Data Privacy Act of 2012 (RA 10173).
     *
     * @return array{text: string, required: bool, signature_required: bool}
     */
    public static function consentConfig(): array
    {
        return [
            'text' => 'In accordance with the Data Privacy Act of 2012 (Republic Act No. 10173), I consent to this clinic '
                .'collecting, using, and storing my personal and sensitive personal information, including my health and '
                .'dental records, for my examination and treatment, record keeping, HMO claims, and appointment reminders. '
                .'I understand that I may access and correct my information and withdraw this consent, subject to records '
                .'the clinic must keep by law. I certify that the information I have provided is true and complete.',
            'required' => true,
            'signature_required' => true,
        ];
    }

    /**
     * Copy the preset into an organization and return its draft intake form.
     */
    public function applyTo(Organization $organization): IntakeForm
    {
        $activeOrganizationId = $this->context->id();

        if ($activeOrganizationId !== null && (string) $activeOrganizationId !== (string) $organization->getKey()) {
            throw new LogicException('Apply the preset from the target organization or outside any organization.');
        }

        $organization->forceFill([
            'metadata' => [
                ...($organization->metadata ?? []),
                'preset' => ['key' => self::KEY, 'version' => self::VERSION],
                'labels' => self::labels(),
                'payment_methods' => self::paymentMethods(),
            ],
        ])->save();

        return $this->context->run($organization->getKey(), fn (): IntakeForm => IntakeForm::query()->create([
            'name' => self::labels()['intake_form'],
            'definition' => self::intakeFormDefinition(),
            'consent_config' => self::consentConfig(),
            'metadata' => ['preset' => ['key' => self::KEY, 'version' => self::VERSION]],
        ]));
    }

    /**
     * @param  list<string>  $labels
     * @return list<array{value: string, label: string}>
     */
    private static function options(array $labels): array
    {
        return array_map(fn (string $label): array => ['value' => $label, 'label' => $label], $labels);
    }
}
