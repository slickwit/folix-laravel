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

    public const PRESET_PET_CARE = 'pet_care';

    public const PRESET_TATTOO_STUDIO = 'tattoo_studio';

    public const PRESET_GENERAL = 'general';

    /**
     * @var list<string>
     */
    public const PRESET_KEYS = [
        self::PRESET_DENTAL,
        self::PRESET_SALON,
        self::PRESET_SPA,
        self::PRESET_PET_CARE,
        self::PRESET_TATTOO_STUDIO,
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
                'key' => self::PRESET_PET_CARE,
                'title' => 'Veterinary & Pet Grooming',
                'description' => 'Pet owner profiles, pet care history, grooming waivers, and vaccine reminders.',
                'labels' => self::labelsForPreset(self::PRESET_PET_CARE),
                'catalog_count' => count(self::starterCatalogFor(self::PRESET_PET_CARE)),
                'default_accepts_third_party_payers' => false,
            ],
            [
                'key' => self::PRESET_TATTOO_STUDIO,
                'title' => 'Tattoo & Piercing Studio',
                'description' => 'Age/liability waivers, medical screening, session logs, and aftercare notes.',
                'labels' => self::labelsForPreset(self::PRESET_TATTOO_STUDIO),
                'catalog_count' => count(self::starterCatalogFor(self::PRESET_TATTOO_STUDIO)),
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
     * @param  array{preset: string, name: string, timezone: string, phone?: ?string, contact_email?: ?string, address?: ?string, accepts_third_party_payers?: bool, is_vat_registered?: bool, seed_catalog: bool, create_intake_form: bool}  $input
     */
    public function complete(Organization $organization, array $input, ?User $actor = null): Organization
    {
        $presetKey = in_array($input['preset'], self::PRESET_KEYS, true)
            ? $input['preset']
            : self::PRESET_GENERAL;

        $acceptsThirdPartyPayers = array_key_exists('accepts_third_party_payers', $input)
            ? (bool) $input['accepts_third_party_payers']
            : $presetKey === self::PRESET_DENTAL;

        $isVatRegistered = array_key_exists('is_vat_registered', $input)
            ? (bool) $input['is_vat_registered']
            : false;

        return DB::transaction(function () use ($organization, $input, $presetKey, $acceptsThirdPartyPayers, $isVatRegistered, $actor): Organization {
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
                'is_vat_registered' => $isVatRegistered,
                'metadata' => $metadata,
                'onboarding_completed_at' => now(),
            ])->save();

            app(ModuleAccessService::class)->syncThirdPartyPayerModule($lockedOrg, $acceptsThirdPartyPayers);
            app(ModuleAccessService::class)->syncPresetDefaultModules($lockedOrg, $presetKey);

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
            self::PRESET_PET_CARE => [
                'organization' => 'Clinic',
                'client' => 'Pet Owner',
                'clients' => 'Pet Owners',
                'service_record' => 'Visit',
                'service_records' => 'Visits',
                'intake_form' => 'Pet care intake & waiver form',
                'intake_submission' => 'Pet owner check-in',
                'receivables' => 'Payer Receivables',
                'provider' => 'Vet / Groomer',
            ],
            self::PRESET_TATTOO_STUDIO => [
                'organization' => 'Studio',
                'client' => 'Client',
                'clients' => 'Clients',
                'service_record' => 'Session',
                'service_records' => 'Sessions',
                'intake_form' => 'Tattoo & piercing waiver form',
                'intake_submission' => 'Client check-in',
                'receivables' => 'Payer Receivables',
                'provider' => 'Artist / Piercer',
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
            self::PRESET_PET_CARE => [
                ['name' => 'Full Grooming', 'category' => 'Grooming', 'default_price_minor' => 65000, 'default_duration_minutes' => 90, 'description' => 'Bath, blow-dry, haircut, nail trim, and ear cleaning.', 'default_summary' => 'Full grooming package completed (bath, coat trim, nails & ears)', 'default_detailed_notes' => 'Brush coat 2–3 times weekly to prevent matting. Keep ears dry after baths and monitor for redness or scratching.', 'default_follow_up_days' => 30, 'default_follow_up_note' => 'Schedule next monthly full grooming session'],
                ['name' => 'Bath & Blow-Dry', 'category' => 'Grooming', 'default_price_minor' => 40000, 'default_duration_minutes' => 45, 'description' => 'Gentle shampoo, conditioning rinse, and blow-dry.', 'default_summary' => 'Refreshing bath and blow-dry completed', 'default_detailed_notes' => 'Avoid muddy or dusty outdoor play for the first 24 hours. Use pet-safe shampoo between visits.', 'default_follow_up_days' => 14, 'default_follow_up_note' => 'Book next bath & refresh visit'],
                ['name' => 'Vaccination / Booster', 'category' => 'Preventive Care', 'default_price_minor' => 50000, 'default_duration_minutes' => 20, 'description' => 'Scheduled core vaccine or booster administration.', 'default_summary' => 'Vaccination / booster dose administered', 'default_detailed_notes' => 'Mild sleepiness or tenderness at the injection site for 24–48 hours is normal. Contact the clinic if swelling, vomiting, or lethargy persists.', 'default_follow_up_days' => 30, 'default_follow_up_note' => 'Check vaccine schedule for next booster dose'],
                ['name' => 'Deworming', 'category' => 'Preventive Care', 'default_price_minor' => 30000, 'default_duration_minutes' => 15, 'description' => 'Routine internal parasite prevention treatment.', 'default_summary' => 'Routine deworming dose given', 'default_detailed_notes' => 'Provide plenty of fresh water and monitor stool for 24–48 hours. Maintain regular quarterly deworming.', 'default_follow_up_days' => 90, 'default_follow_up_note' => 'Due for next quarterly deworming'],
                ['name' => 'General Consultation', 'category' => 'Consultation', 'default_price_minor' => 50000, 'default_duration_minutes' => 30, 'description' => 'General wellness check and veterinary assessment.', 'default_summary' => 'General pet health check and consultation completed', 'default_detailed_notes' => 'Monitor appetite, energy level, and water intake over the next few days. Return sooner if symptoms worsen.', 'default_follow_up_days' => 7, 'default_follow_up_note' => 'Follow up on pet recovery and progress'],
            ],
            self::PRESET_TATTOO_STUDIO => [
                ['name' => 'Minimalist / Fine Line Tattoo', 'category' => 'Tattoo', 'default_price_minor' => 150000, 'default_duration_minutes' => 60, 'description' => 'Small minimalist or fine-line tattoo piece.', 'default_summary' => 'Minimalist / fine-line tattoo session completed', 'default_detailed_notes' => 'Keep bandage on for 2–4 hours (or as advised for second skin). Wash gently with fragrance-free soap, pat dry, and apply a thin layer of aftercare ointment 2x daily. Avoid swimming, sun exposure, and picking scabs for 2 weeks.', 'default_follow_up_days' => 14, 'default_follow_up_note' => 'Two-week healing check'],
                ['name' => 'Custom Piece (Session)', 'category' => 'Tattoo', 'default_price_minor' => 350000, 'default_duration_minutes' => 180, 'description' => 'Custom-designed tattoo session (single sitting or stage).', 'default_summary' => 'Custom tattoo session completed', 'default_detailed_notes' => 'Clean gently twice daily with mild, unscented soap and lukewarm water. Keep moisturized lightly—do not suffocate the skin. Avoid heavy sweating, direct sun, pools, and scratching during the 14-day healing window.', 'default_follow_up_days' => 14, 'default_follow_up_note' => 'Review healing progress and plan next session if needed'],
                ['name' => 'Tattoo Touch-Up', 'category' => 'Tattoo', 'default_price_minor' => 100000, 'default_duration_minutes' => 45, 'description' => 'Line sharpening or ink refresh on healed artwork.', 'default_summary' => 'Tattoo touch-up completed', 'default_detailed_notes' => 'Follow standard gentle wash and thin moisturizer care for 10–14 days. Keep area out of direct sunlight and avoid submerging in water until fully healed.', 'default_follow_up_days' => 14, 'default_follow_up_note' => 'Confirm healed finish after touch-up'],
                ['name' => 'Standard Piercing', 'category' => 'Piercing', 'default_price_minor' => 80000, 'default_duration_minutes' => 30, 'description' => 'Sterile standard piercing with starter jewelry.', 'default_summary' => 'Standard piercing completed with starter jewelry', 'default_detailed_notes' => 'Clean twice daily with sterile saline spray only—do not twist or rotate jewelry. Avoid sleeping directly on the piercing, swimming pools, or touching with unwashed hands.', 'default_follow_up_days' => 14, 'default_follow_up_note' => 'Two-week piercing healing check'],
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
            self::PRESET_PET_CARE => 'Pet Care Intake, Waiver & Consent Form',
            self::PRESET_TATTOO_STUDIO => 'Tattoo & Piercing Waiver & Consent Form',
            default => 'Client Intake & Consent Form',
        };

        $definition = match ($presetKey) {
            self::PRESET_PET_CARE => [
                'sections' => [
                    [
                        'key' => 'owner',
                        'title' => 'Pet owner information',
                        'fields' => [
                            ['key' => 'full_name', 'type' => 'text', 'label' => 'Full name', 'required' => true, 'maps_to' => 'client.display_name'],
                            ['key' => 'mobile_number', 'type' => 'tel', 'label' => 'Mobile number', 'required' => true, 'maps_to' => 'client.phone'],
                            ['key' => 'email', 'type' => 'email', 'label' => 'Email', 'required' => false, 'maps_to' => 'client.email'],
                        ],
                    ],
                    [
                        'key' => 'pet_details',
                        'title' => 'Pet profile & safety history',
                        'fields' => [
                            ['key' => 'pet_name', 'type' => 'text', 'label' => 'Pet name', 'required' => true],
                            ['key' => 'species_breed', 'type' => 'text', 'label' => 'Species / breed', 'required' => true],
                            ['key' => 'age_weight', 'type' => 'text', 'label' => 'Age / approximate weight', 'required' => false],
                            ['key' => 'medical_history', 'type' => 'textarea', 'label' => 'Vaccination status, allergies, or medical history', 'required' => false],
                            ['key' => 'behavior_notes', 'type' => 'textarea', 'label' => 'Behavior or handling notes (e.g., shy, anxious, bites)', 'required' => false],
                        ],
                    ],
                ],
            ],
            self::PRESET_TATTOO_STUDIO => [
                'sections' => [
                    [
                        'key' => 'personal',
                        'title' => 'Client information',
                        'fields' => [
                            ['key' => 'full_name', 'type' => 'text', 'label' => 'Full name', 'required' => true, 'maps_to' => 'client.display_name'],
                            ['key' => 'mobile_number', 'type' => 'tel', 'label' => 'Mobile number', 'required' => true, 'maps_to' => 'client.phone'],
                            ['key' => 'email', 'type' => 'email', 'label' => 'Email', 'required' => false, 'maps_to' => 'client.email'],
                            ['key' => 'legal_age', 'type' => 'select', 'label' => 'I confirm I am 18 years old or older', 'required' => true, 'options' => ['Yes, I am 18+', 'No (guardian required)']],
                        ],
                    ],
                    [
                        'key' => 'screening',
                        'title' => 'Medical & skin screening',
                        'fields' => [
                            ['key' => 'allergies_medical', 'type' => 'textarea', 'label' => 'Allergies (ink, latex, numbing cream), keloid history, blood thinners, pregnancy, or skin conditions', 'required' => false],
                            ['key' => 'placement_notes', 'type' => 'textarea', 'label' => 'Placement & design notes', 'required' => false],
                        ],
                    ],
                ],
            ],
            default => [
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
            ],
        };

        $consentConfig = match ($presetKey) {
            self::PRESET_PET_CARE => [
                'title' => 'Veterinary / Pet Grooming Waiver & Data Privacy Consent (RA 10173)',
                'text' => "I authorize {$organization->name} to care for, groom, or examine my pet as requested. I confirm that all disclosed vaccination, health, and behavior details are accurate to the best of my knowledge. In accordance with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), I consent to {$organization->name} collecting and storing my personal and pet-care records for scheduling, service delivery, and record-keeping.",
                'required' => true,
                'signature_required' => true,
            ],
            self::PRESET_TATTOO_STUDIO => [
                'title' => 'Tattoo & Piercing Liability Waiver & Data Privacy Consent (RA 10173)',
                'text' => "I confirm that I am voluntarily requesting tattoo or piercing services from {$organization->name}, that my medical and skin disclosures are truthful, and that I understand proper healing requires following aftercare instructions. In accordance with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), I consent to {$organization->name} collecting and storing my personal and waiver records for scheduling, safety, and record-keeping.",
                'required' => true,
                'signature_required' => true,
            ],
            default => [
                'title' => 'Data Privacy Consent (RA 10173)',
                'text' => "In accordance with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), I consent to {$organization->name} collecting, using, and storing my personal information for scheduling, service delivery, and record-keeping. I understand that my data will be kept confidential and that I may request access or correction at any time.",
                'required' => true,
                'signature_required' => true,
            ],
        };

        return IntakeForm::query()->create([
            'name' => $formTitle,
            'definition' => $definition,
            'consent_config' => $consentConfig,
            'metadata' => ['preset' => ['key' => $presetKey, 'version' => 1]],
        ]);
    }
}
