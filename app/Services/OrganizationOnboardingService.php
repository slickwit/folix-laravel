<?php

namespace App\Services;

use App\Models\IntakeForm;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use Illuminate\Support\Facades\DB;

final class OrganizationOnboardingService
{
    public const PRESET_DENTAL = 'dental';

    public const PRESET_SALON = 'salon';

    public const PRESET_SPA = 'spa';

    public const PRESET_GENERAL = 'general';

    /**
     * @var list<string>
     */
    public const PRESET_KEYS = [
        self::PRESET_DENTAL,
        self::PRESET_SALON,
        self::PRESET_SPA,
        self::PRESET_GENERAL,
    ];

    /**
     * @return list<array{key: string, title: string, description: string, labels: array<string, string>, catalog_count: int, default_accepts_third_party_payers: bool}>
     */
    public static function availablePresets(): array
    {
        return [
            [
                'key' => self::PRESET_DENTAL,
                'title' => 'Dental Clinic',
                'description' => 'Patient intake, tooth & treatment notes, HMO claims, and follow-up care.',
                'labels' => DentalPreset::labels(),
                'catalog_count' => count(self::starterCatalogFor(self::PRESET_DENTAL)),
                'default_accepts_third_party_payers' => true,
            ],
            [
                'key' => self::PRESET_SALON,
                'title' => 'Salon & Barbershop',
                'description' => 'Client profiles, styling history, appointment queues, and walk-in tracking.',
                'labels' => self::labelsForPreset(self::PRESET_SALON),
                'catalog_count' => count(self::starterCatalogFor(self::PRESET_SALON)),
                'default_accepts_third_party_payers' => false,
            ],
            [
                'key' => self::PRESET_SPA,
                'title' => 'Spa & Wellness',
                'description' => 'Wellness intake waivers, session logs, therapist assignments, and packages.',
                'labels' => self::labelsForPreset(self::PRESET_SPA),
                'catalog_count' => count(self::starterCatalogFor(self::PRESET_SPA)),
                'default_accepts_third_party_payers' => false,
            ],
            [
                'key' => self::PRESET_GENERAL,
                'title' => 'General Service Business',
                'description' => 'Industry-agnostic client directory, digital intake, service logs, and payments.',
                'labels' => self::labelsForPreset(self::PRESET_GENERAL),
                'catalog_count' => count(self::starterCatalogFor(self::PRESET_GENERAL)),
                'default_accepts_third_party_payers' => false,
            ],
        ];
    }

    /**
     * @param  array{preset: string, name: string, timezone: string, phone?: ?string, contact_email?: ?string, address?: ?string, accepts_third_party_payers?: bool, seed_catalog: bool, create_intake_form: bool}  $input
     */
    public function complete(Organization $organization, array $input, ?User $actor = null): Organization
    {
        $presetKey = in_array($input['preset'], self::PRESET_KEYS, true)
            ? $input['preset']
            : self::PRESET_GENERAL;

        $acceptsThirdPartyPayers = array_key_exists('accepts_third_party_payers', $input)
            ? (bool) $input['accepts_third_party_payers']
            : $presetKey === self::PRESET_DENTAL;

        return DB::transaction(function () use ($organization, $input, $presetKey, $acceptsThirdPartyPayers, $actor): Organization {
            $lockedOrg = Organization::query()
                ->whereKey($organization->id)
                ->lockForUpdate()
                ->firstOrFail();

            $metadata = is_array($lockedOrg->metadata) ? $lockedOrg->metadata : [];
            $phone = isset($input['phone']) && trim($input['phone']) !== ''
                ? trim($input['phone'])
                : null;
            $contactEmail = isset($input['contact_email']) && trim($input['contact_email']) !== ''
                ? trim($input['contact_email'])
                : null;
            $address = isset($input['address']) && trim($input['address']) !== ''
                ? trim($input['address'])
                : null;

            $metadata['preset'] = [
                'key' => $presetKey,
                'version' => 1,
            ];
            $metadata['labels'] = self::labelsForPreset($presetKey);
            $metadata['payment_methods'] = self::paymentMethodsForPreset($presetKey);

            if ($phone !== null) {
                $metadata['phone'] = $phone;
            } else {
                unset($metadata['phone']);
            }

            if ($address !== null) {
                $metadata['address'] = $address;
            } else {
                unset($metadata['address']);
            }

            $lockedOrg->forceFill([
                'name' => trim($input['name']),
                'contact_email' => $contactEmail,
                'address' => $address,
                'timezone' => trim($input['timezone']) !== '' ? trim($input['timezone']) : 'Asia/Manila',
                'accepts_third_party_payers' => $acceptsThirdPartyPayers,
                'metadata' => $metadata,
                'onboarding_completed_at' => now(),
            ])->save();

            $seededCatalogCount = 0;
            $createdIntakeForm = false;

            app(OrganizationContext::class)->run($lockedOrg->id, function () use ($lockedOrg, $presetKey, $input, &$seededCatalogCount, &$createdIntakeForm): void {
                if ($input['seed_catalog'] && ServiceCatalogItem::query()->count() === 0) {
                    foreach (self::starterCatalogFor($presetKey) as $item) {
                        ServiceCatalogItem::query()->create([
                            'name' => $item['name'],
                            'category' => $item['category'],
                            'default_price_minor' => $item['default_price_minor'],
                            'default_duration_minutes' => $item['default_duration_minutes'],
                            'description' => $item['description'],
                            'default_summary' => $item['default_summary'] ?? null,
                            'default_detailed_notes' => $item['default_detailed_notes'] ?? null,
                            'default_follow_up_days' => $item['default_follow_up_days'] ?? null,
                            'default_follow_up_note' => $item['default_follow_up_note'] ?? null,
                            'is_active' => true,
                        ]);
                        $seededCatalogCount++;
                    }
                }

                if ($input['create_intake_form'] && IntakeForm::query()->count() === 0) {
                    $form = $this->createStarterIntakeForm($lockedOrg, $presetKey);
                    $form->publish();
                    $createdIntakeForm = true;
                }
            });

            AuditLog::record(
                'organization',
                'onboarding_completed',
                "Completed workspace onboarding using the {$presetKey} preset.",
                $lockedOrg,
                [
                    'preset' => $presetKey,
                    'timezone' => $lockedOrg->timezone,
                    'seeded_catalog_count' => $seededCatalogCount,
                    'created_intake_form' => $createdIntakeForm,
                ],
                causer: $actor,
            );

            return $lockedOrg->fresh() ?? $lockedOrg;
        });
    }

    /**
     * @return array<string, string>
     */
    private static function labelsForPreset(string $presetKey): array
    {
        return match ($presetKey) {
            self::PRESET_DENTAL => DentalPreset::labels(),
            self::PRESET_SALON => [
                'organization' => 'Salon',
                'client' => 'Client',
                'clients' => 'Clients',
                'service_record' => 'Service',
                'service_records' => 'Services',
                'intake_form' => 'Client consultation form',
                'intake_submission' => 'Client check-in',
                'receivables' => 'Payer Receivables',
                'provider' => 'Stylist / Barber',
            ],
            self::PRESET_SPA => [
                'organization' => 'Spa',
                'client' => 'Guest',
                'clients' => 'Guests',
                'service_record' => 'Session',
                'service_records' => 'Sessions',
                'intake_form' => 'Wellness intake form',
                'intake_submission' => 'Guest check-in',
                'receivables' => 'Payer Receivables',
                'provider' => 'Therapist',
            ],
            default => [
                'organization' => 'Organization',
                'client' => 'Client',
                'clients' => 'Clients',
                'service_record' => 'Service Record',
                'service_records' => 'Service Records',
                'intake_form' => 'Intake Form',
                'intake_submission' => 'Intake Submission',
                'receivables' => 'Payer Receivables',
                'provider' => 'Provider',
            ],
        };
    }

    /**
     * @return array<string, string>
     */
    private static function paymentMethodsForPreset(string $presetKey): array
    {
        if ($presetKey === self::PRESET_DENTAL) {
            return DentalPreset::paymentMethods();
        }

        return [
            'cash' => 'Cash',
            'gcash' => 'GCash',
            'bank_transfer' => 'Bank transfer',
            'card' => 'Card',
            'other' => 'Other',
        ];
    }

    /**
     * @return list<array{name: string, category: string, default_price_minor: int, default_duration_minutes: int, description: string, default_summary?: string, default_detailed_notes?: string, default_follow_up_days?: int, default_follow_up_note?: string}>
     */
    private static function starterCatalogFor(string $presetKey): array
    {
        return match ($presetKey) {
            self::PRESET_DENTAL => [
                ['name' => 'Consultation & Oral Exam', 'category' => 'Consultation', 'default_price_minor' => 50000, 'default_duration_minutes' => 30, 'description' => 'Initial dental assessment and treatment plan.'],
                ['name' => 'Oral Prophylaxis (Cleaning)', 'category' => 'Preventive', 'default_price_minor' => 120000, 'default_duration_minutes' => 45, 'description' => 'Scaling and polishing for plaque and calculus removal.', 'default_summary' => 'Routine scaling and polishing completed', 'default_follow_up_days' => 180, 'default_follow_up_note' => 'Schedule 6-month recall cleaning'],
                ['name' => 'Composite Restoration (Filling)', 'category' => 'Restorative', 'default_price_minor' => 150000, 'default_duration_minutes' => 60, 'description' => 'Tooth-colored composite filling per surface.'],
                ['name' => 'Dental X-Ray (Periapical)', 'category' => 'Diagnostic', 'default_price_minor' => 45000, 'default_duration_minutes' => 15, 'description' => 'Targeted radiograph for diagnosis.'],
                ['name' => 'Simple Tooth Extraction', 'category' => 'Surgery', 'default_price_minor' => 200000, 'default_duration_minutes' => 45, 'description' => 'Uncomplicated extraction under local anesthesia.'],
                ['name' => 'Orthodontic Adjustment', 'category' => 'Orthodontics', 'default_price_minor' => 150000, 'default_duration_minutes' => 30, 'description' => 'Routine braces wire and elastic adjustment.'],
            ],
            self::PRESET_SALON => [
                ['name' => 'Classic Haircut', 'category' => 'Hair', 'default_price_minor' => 35000, 'default_duration_minutes' => 45, 'description' => 'Shampoo, precision cut, and blow-dry finish.'],
                ['name' => 'Hair Color & Gloss', 'category' => 'Color', 'default_price_minor' => 220000, 'default_duration_minutes' => 120, 'description' => 'Full-head color application with conditioning rinse.'],
                ['name' => 'Keratin Treatment', 'category' => 'Treatment', 'default_price_minor' => 350000, 'default_duration_minutes' => 150, 'description' => 'Smoothing and frizz-control hair treatment.'],
                ['name' => 'Beard Trim & Grooming', 'category' => 'Grooming', 'default_price_minor' => 25000, 'default_duration_minutes' => 20, 'description' => 'Detailed shaping and hot towel finish.'],
                ['name' => 'Manicure & Pedicure', 'category' => 'Nails', 'default_price_minor' => 65000, 'default_duration_minutes' => 60, 'description' => 'Classic nail care and polish.'],
            ],
            self::PRESET_SPA => [
                ['name' => 'Aromatherapy Relaxation Session', 'category' => 'Wellness', 'default_price_minor' => 120000, 'default_duration_minutes' => 60, 'description' => 'Calming 60-minute relaxation therapy session.'],
                ['name' => 'Targeted Muscle Relief Session', 'category' => 'Recovery', 'default_price_minor' => 150000, 'default_duration_minutes' => 60, 'description' => 'Focused therapeutic recovery for shoulder and back tension.'],
                ['name' => 'Signature Hydrating Facial', 'category' => 'Facial', 'default_price_minor' => 180000, 'default_duration_minutes' => 60, 'description' => 'Cleansing, gentle exfoliation, and hydrating mask.'],
                ['name' => 'Herbal Renewal Package', 'category' => 'Skincare', 'default_price_minor' => 160000, 'default_duration_minutes' => 75, 'description' => 'Botanical skin renewal and conditioning treatment.'],
                ['name' => 'Foot Reflexology', 'category' => 'Wellness', 'default_price_minor' => 75000, 'default_duration_minutes' => 45, 'description' => 'Targeted pressure-point foot wellness session.'],
            ],
            default => [
                ['name' => 'Initial Consultation', 'category' => 'Consultation', 'default_price_minor' => 50000, 'default_duration_minutes' => 30, 'description' => 'Standard discovery and assessment session.'],
                ['name' => 'Standard Service Session', 'category' => 'Core Service', 'default_price_minor' => 120000, 'default_duration_minutes' => 60, 'description' => 'Regular scheduled service appointment.'],
                ['name' => 'Follow-Up Visit', 'category' => 'Follow-Up', 'default_price_minor' => 60000, 'default_duration_minutes' => 30, 'description' => 'Check-in and follow-up review session.'],
                ['name' => 'Express Service', 'category' => 'Quick Service', 'default_price_minor' => 40000, 'default_duration_minutes' => 20, 'description' => 'Fast-track appointment for minor requests.'],
                ['name' => 'Comprehensive Package', 'category' => 'Package', 'default_price_minor' => 250000, 'default_duration_minutes' => 90, 'description' => 'Extended full-service session.'],
            ],
        };
    }

    private function createStarterIntakeForm(Organization $organization, string $presetKey): IntakeForm
    {
        if ($presetKey === self::PRESET_DENTAL) {
            return IntakeForm::query()->create([
                'name' => DentalPreset::labels()['intake_form'],
                'definition' => DentalPreset::intakeFormDefinition(),
                'consent_config' => DentalPreset::consentConfig(),
                'metadata' => ['preset' => ['key' => self::PRESET_DENTAL, 'version' => 1]],
            ]);
        }

        $formTitle = match ($presetKey) {
            self::PRESET_SALON => 'Client Consultation & Consent Form',
            self::PRESET_SPA => 'Guest Wellness Intake & Consent Form',
            default => 'Client Intake & Consent Form',
        };

        $definition = [
            'sections' => [
                [
                    'key' => 'personal',
                    'title' => 'Personal information',
                    'fields' => [
                        ['key' => 'full_name', 'type' => 'text', 'label' => 'Full name', 'required' => true, 'maps_to' => 'client.display_name'],
                        ['key' => 'mobile_number', 'type' => 'tel', 'label' => 'Mobile number', 'required' => true, 'maps_to' => 'client.phone'],
                        ['key' => 'email', 'type' => 'email', 'label' => 'Email', 'required' => false, 'maps_to' => 'client.email'],
                    ],
                ],
                [
                    'key' => 'visit',
                    'title' => 'Visit details',
                    'fields' => [
                        ['key' => 'service_interest', 'type' => 'text', 'label' => 'Service requested', 'required' => false],
                        ['key' => 'notes', 'type' => 'textarea', 'label' => 'Allergies, sensitivities, or special notes', 'required' => false],
                    ],
                ],
            ],
        ];

        $consentConfig = [
            'title' => 'Data Privacy Consent (RA 10173)',
            'text' => "In accordance with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), I consent to {$organization->name} collecting, using, and storing my personal information for scheduling, service delivery, and record-keeping. I understand that my data will be kept confidential and that I may request access or correction at any time.",
            'required' => true,
            'signature_required' => true,
        ];

        return IntakeForm::query()->create([
            'name' => $formTitle,
            'definition' => $definition,
            'consent_config' => $consentConfig,
            'metadata' => ['preset' => ['key' => $presetKey, 'version' => 1]],
        ]);
    }
}
