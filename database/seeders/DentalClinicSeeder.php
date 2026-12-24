<?php

namespace Database\Seeders;

use App\Models\Appointment;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalMetadata;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Seeder;

/**
 * Seed a realistic Davao City dental clinic using the Dental preset.
 *
 * Records are created through the domain model methods so every domain rule applies.
 * The clock is moved to each event's time while it is recorded, so timestamps, form
 * version dates, and payment dates stay consistent with each other.
 */
class DentalClinicSeeder extends Seeder
{
    public const CLINIC_SLUG = 'ngiti-dental-clinic-davao';

    private const TIMEZONE = 'Asia/Manila';

    private User $dentist;

    private User $frontDesk;

    private IntakeForm $form;

    private IntakeFormVersion $version;

    public function __construct(private OrganizationContext $context, private DentalPreset $preset) {}

    public function run(): void
    {
        $clinic = Organization::query()->create([
            'name' => 'Ngiti Dental Clinic',
            'slug' => self::CLINIC_SLUG,
            'timezone' => self::TIMEZONE,
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'metadata' => [
                'address' => '2/F Doña Rosa Building, J.P. Laurel Avenue, Bajada, Davao City 8000',
                'phone' => '+63 82 224 1180',
            ],
        ]);

        $this->dentist = User::factory()->memberOf($clinic, 'owner')->create([
            'name' => 'Dr. Liza Arcenas',
            'email' => 'test@example.com',
        ]);

        $this->frontDesk = User::factory()->memberOf($clinic, 'staff')->create([
            'name' => 'Joy Pacaña',
            'email' => 'frontdesk@example.com',
        ]);

        $this->form = $this->preset->applyTo($clinic);

        $this->context->run($clinic->id, function (): void {
            $this->version = $this->at($this->daysAgo(75), fn (): IntakeFormVersion => $this->form->publish());
            $this->seedCatalogItems();

            foreach ($this->patients() as $index => $patient) {
                $this->seedPatient($index, $patient);
            }

            $this->seedUnlinkedWalkIns();
            $this->seedAppointments();
        });
    }

    private function seedAppointments(): void
    {
        $clients = Client::query()->whereNull('archived_at')->orderBy('display_name')->get()->keyBy('display_name');
        $catalog = ServiceCatalogItem::query()->get()->keyBy('name');
        $today = CarbonImmutable::now(self::TIMEZONE)->startOfDay();

        $entries = [
            ['day' => 0, 'hour' => 9, 'minute' => 0, 'client' => 'Maria Lourdes Dela Cruz', 'service' => 'Oral Prophylaxis', 'booking' => Appointment::BOOKING_SCHEDULED, 'status' => Appointment::STATUS_IN_PROGRESS, 'notes' => 'Morning cleaning slot.'],
            ['day' => 0, 'hour' => 10, 'minute' => 30, 'client' => 'Rodel Cabahug', 'service' => 'Consultation', 'booking' => Appointment::BOOKING_SCHEDULED, 'status' => Appointment::STATUS_CHECKED_IN, 'notes' => 'Crown prep follow-up.'],
            ['day' => 0, 'hour' => 14, 'minute' => 0, 'client' => null, 'walk_in_name' => 'Marco Dizon', 'walk_in_phone' => '+63 917 884 1200', 'service' => 'Dental X-ray', 'booking' => Appointment::BOOKING_WALK_IN, 'status' => Appointment::STATUS_SCHEDULED, 'notes' => 'Walk-in toothache assessment.'],
            ['day' => 1, 'hour' => 9, 'minute' => 30, 'client' => 'Angelica Mae Santos', 'service' => 'Orthodontic Adjustment', 'booking' => Appointment::BOOKING_SCHEDULED, 'status' => Appointment::STATUS_SCHEDULED, 'notes' => null],
            ['day' => 2, 'hour' => 11, 'minute' => 0, 'client' => 'Kristine Joy Abellana', 'service' => 'Composite Restoration', 'booking' => Appointment::BOOKING_SCHEDULED, 'status' => Appointment::STATUS_SCHEDULED, 'notes' => 'Upper premolar check.'],
            ['day' => 3, 'hour' => 15, 'minute' => 0, 'client' => 'Christian Paul Reyes', 'service' => 'Consultation', 'booking' => Appointment::BOOKING_SCHEDULED, 'status' => Appointment::STATUS_SCHEDULED, 'notes' => 'Post-extraction healing check.'],
            ['day' => 5, 'hour' => 10, 'minute' => 0, 'client' => 'Mark Anthony Tan', 'service' => 'Root Canal Treatment', 'booking' => Appointment::BOOKING_SCHEDULED, 'status' => Appointment::STATUS_SCHEDULED, 'notes' => 'Session 1.'],
        ];

        foreach ($entries as $entry) {
            $client = $entry['client'] !== null ? $clients->get($entry['client']) : null;
            $catalogItem = $catalog->get($entry['service']);
            $duration = $catalogItem !== null ? ($catalogItem->default_duration_minutes ?? 30) : 30;
            $startUtc = $today->addDays($entry['day'])->setTime($entry['hour'], $entry['minute'])->utc();

            Appointment::query()->create([
                'client_id' => $client?->id,
                'service_catalog_item_id' => $catalogItem?->id,
                'client_name' => $client !== null ? $client->display_name : ($entry['walk_in_name'] ?? 'Walk-In Guest'),
                'client_phone' => $client !== null ? $client->phone : ($entry['walk_in_phone'] ?? null),
                'title' => $catalogItem !== null ? $catalogItem->name : $entry['service'],
                'scheduled_start_at' => $startUtc,
                'scheduled_end_at' => $startUtc->addMinutes($duration),
                'booking_type' => $entry['booking'],
                'status' => $entry['status'],
                'notes' => $entry['notes'],
            ]);
        }
    }

    private function seedCatalogItems(): void
    {
        $items = [
            ['name' => 'Consultation', 'category' => 'Consultation', 'description' => 'Comprehensive oral exam and treatment planning.', 'price_pesos' => 500, 'duration' => 30],
            ['name' => 'Oral Prophylaxis', 'category' => 'Preventive', 'description' => 'Ultrasonic scaling and polishing.', 'price_pesos' => 1200, 'duration' => 45],
            ['name' => 'Composite Restoration', 'category' => 'Restorative', 'description' => 'Tooth-colored composite filling per tooth.', 'price_pesos' => 1500, 'duration' => 45],
            ['name' => 'Dental X-ray', 'category' => 'Diagnostic', 'description' => 'Periapical digital radiograph.', 'price_pesos' => 450, 'duration' => 15],
            ['name' => 'Tooth Extraction', 'category' => 'Surgery', 'description' => 'Simple or surgical tooth removal with local anesthesia.', 'price_pesos' => 1500, 'duration' => 45],
            ['name' => 'Root Canal Treatment', 'category' => 'Endodontics', 'description' => 'Cleaning, shaping, and obturation per canal session.', 'price_pesos' => 4000, 'duration' => 60],
            ['name' => 'Orthodontic Adjustment', 'category' => 'Orthodontics', 'description' => 'Monthly bracket, ligature, and archwire adjustment.', 'price_pesos' => 1500, 'duration' => 30],
        ];

        foreach ($items as $item) {
            ServiceCatalogItem::query()->create([
                'name' => $item['name'],
                'category' => $item['category'],
                'description' => $item['description'],
                'default_price_minor' => $item['price_pesos'] * 100,
                'default_duration_minutes' => $item['duration'],
                'is_active' => true,
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $patient
     */
    private function seedPatient(int $index, array $patient): void
    {
        /** @var list<array{0: int, 1: string, 2: list<int>, 3: list<string>, 4: ?string, 5: int, 6: string, 7: string, 8?: int}> $visits */
        $visits = $patient['visits'];
        $moments = $this->visitMoments($visits, $index);
        $firstVisitAt = $moments[0];

        $client = $this->at($firstVisitAt->subMinutes(20), fn (): Client => Client::query()->create([
            'display_name' => $patient['name'],
            'email' => $patient['email'],
            'phone' => $patient['phone'],
            'metadata' => DentalMetadata::validateClient(['dental' => [
                'birthdate' => $patient['birthdate'],
                'sex' => $patient['sex'],
                'medical_conditions' => $patient['conditions'],
                'allergies' => $patient['allergies'],
                'other_allergies' => null,
                'medications' => $patient['medications'] ?? null,
                'emergency_contact' => $patient['emergency'],
                'hmo' => $patient['hmo'],
            ]]),
        ]));

        $this->submitIntake($patient, $firstVisitAt->subMinutes(15), $client);

        if ($patient['resubmits_today'] ?? false) {
            $this->submitIntake($patient, $this->todayAt($index)->subMinutes(10), $client);
        }

        $records = [];

        foreach ($visits as $visitIndex => $visit) {
            [, $procedure, $teeth, $surfaces, $findings, $amountPesos, $method, $status] = $visit;
            $billedPesos = array_key_exists(8, $visit) ? (int) $visit[8] : $amountPesos;
            $moment = $moments[$visitIndex];

            $records[] = $this->at($moment, function () use ($client, $patient, $procedure, $teeth, $surfaces, $findings, $amountPesos, $billedPesos, $method, $status, $moment): ServiceRecord {
                $record = ServiceRecord::query()->create([
                    'client_id' => $client->id,
                    'billed_amount_minor' => $billedPesos * 100,
                    'recorded_by' => $this->dentist->id,
                    'title' => DentalMetadata::PROCEDURES[$procedure],
                    'summary' => $findings,
                    'occurred_at' => $moment,
                    'metadata' => DentalMetadata::validateServiceRecord(['dental' => [
                        'procedure' => $procedure,
                        'teeth' => $teeth,
                        'surfaces' => $surfaces,
                        'findings' => $findings,
                    ]]),
                ]);

                $isHmo = $method === 'hmo';

                Payment::query()->create([
                    'client_id' => $client->id,
                    'service_record_id' => $record->id,
                    'amount_minor' => $amountPesos * 100,
                    'currency' => 'PHP',
                    'method' => $method,
                    'payer_type' => $isHmo ? Payment::PAYER_THIRD_PARTY : Payment::PAYER_CLIENT,
                    'payer_name' => $isHmo ? $patient['hmo']['provider'] : null,
                    'status' => $status,
                    'provider_reference' => $method === 'gcash' ? 'GC'.substr(md5($record->id), 0, 10) : null,
                    'paid_at' => $status === Payment::STATUS_CONFIRMED ? $moment->addMinutes(30) : null,
                ]);

                return $record;
            });
        }

        if (isset($patient['correct_record'])) {
            [$visitIndex, $changes] = $patient['correct_record'];
            $this->at($moments[$visitIndex]->addHour(), fn (): ServiceRecord => $records[$visitIndex]->correct($changes, $this->dentist));
        }

        if (isset($patient['correct_payment'])) {
            [$visitIndex, $amountPesos, $reason] = $patient['correct_payment'];
            $payment = Payment::query()->where('service_record_id', $records[$visitIndex]->id)->sole();
            $this->at($moments[$visitIndex]->addHours(2), fn (): Payment => $payment->correct(['amount_minor' => $amountPesos * 100], $this->frontDesk, $reason));
        }

        if (isset($patient['archived_days_ago'])) {
            $this->at($this->daysAgo($patient['archived_days_ago']), fn () => $client->archive());
        }

        if (isset($patient['follow_up'])) {
            [$visitIndex, $daysOffset, $followUpNote] = $patient['follow_up'];
            $followUpDate = CarbonImmutable::now(self::TIMEZONE)->addDays($daysOffset)->format('Y-m-d');
            $records[$visitIndex]->rescheduleFollowUp($followUpDate, $followUpNote);
        }
    }

    /**
     * @param  array<string, mixed>  $patient
     */
    private function submitIntake(array $patient, CarbonImmutable $submittedAt, ?Client $client): void
    {
        $this->at($submittedAt, function () use ($patient, $client): void {
            $signer = $patient['signer'] ?? ['name' => $patient['name'], 'relationship' => 'self'];

            $submission = $this->form->submit($this->version, [
                'answers' => $this->answers($patient),
                'signer_name' => $signer['name'],
                'signer_relationship' => $signer['relationship'],
                'consented_at' => now(),
                // Placeholder path: signature image capture and storage arrive with the intake screen.
                'signature_path' => 'signatures/seed/'.str($patient['name'])->slug().'.png',
            ]);

            if ($client !== null) {
                $submission->linkClient($client, $this->frontDesk);
            }
        });
    }

    private function seedUnlinkedWalkIns(): void
    {
        $walkIns = [
            [
                'name' => 'Gerald Mondejar', 'sex' => 'male', 'birthdate' => '1991-04-16', 'phone' => '+63 917 245 6630',
                'email' => null, 'address' => 'Blk 4 Lot 12, Wellspring Village, Catalunan Pequeño, Davao City',
                'conditions' => [], 'allergies' => [], 'hmo' => null, 'reason' => 'Toothache',
                'emergency' => ['name' => 'Carla Mondejar', 'phone' => '+63 917 245 6631', 'relationship' => 'Spouse'],
            ],
            [
                'name' => 'Hazel Anne Uy', 'sex' => 'female', 'birthdate' => '1985-09-02', 'phone' => '+63 922 870 1147',
                'email' => 'hazel.uy@example.com', 'address' => '88 Quirino Avenue, Poblacion District, Davao City',
                'conditions' => ['Asthma'], 'allergies' => ['Aspirin'], 'hmo' => ['provider' => 'Maxicare', 'member_id' => 'MX-55018223'],
                'reason' => 'Check-up or cleaning',
                'emergency' => ['name' => 'Victor Uy', 'phone' => '+63 922 870 1148', 'relationship' => 'Brother'],
            ],
        ];

        foreach ($walkIns as $offset => $walkIn) {
            $this->submitIntake($walkIn, $this->todayAt(20 + $offset), null);
        }
    }

    /**
     * @param  array<string, mixed>  $patient
     * @return array<string, mixed>
     */
    private function answers(array $patient): array
    {
        return [
            'full_name' => $patient['name'],
            'birthdate' => $patient['birthdate'],
            'sex' => $patient['sex'],
            'mobile_number' => $patient['phone'],
            'email' => $patient['email'],
            'home_address' => $patient['address'],
            'occupation' => $patient['occupation'] ?? null,
            'emergency_contact_name' => $patient['emergency']['name'],
            'emergency_contact_phone' => $patient['emergency']['phone'],
            'emergency_contact_relationship' => $patient['emergency']['relationship'],
            'reason_for_visit' => $patient['reason'] ?? 'Check-up or cleaning',
            'in_good_health' => $patient['conditions'] === [],
            'under_medical_treatment' => ($patient['medications'] ?? null) !== null,
            'medical_conditions' => $patient['conditions'],
            'allergies' => $patient['allergies'],
            'other_allergies' => null,
            'current_medications' => $patient['medications'] ?? null,
            'smoker' => false,
            'hmo_provider' => $patient['hmo']['provider'] ?? null,
            'hmo_member_id' => $patient['hmo']['member_id'] ?? null,
        ];
    }

    /**
     * @param  list<array<int, mixed>>  $visits
     * @return list<CarbonImmutable>
     */
    private function visitMoments(array $visits, int $index): array
    {
        $moments = [];

        foreach ($visits as $visitIndex => $visit) {
            $daysAgo = (int) $visit[0];
            $moments[] = $daysAgo === 0
                ? $this->todayAt($index)->addMinutes($visitIndex * 15)->min(CarbonImmutable::now())
                : $this->daysAgo($daysAgo, 9 + ($index % 8), $visitIndex * 40);
        }

        return $moments;
    }

    private function daysAgo(int $days, int $hour = 9, int $minute = 0): CarbonImmutable
    {
        return CarbonImmutable::now(self::TIMEZONE)->subDays($days)->setTime($hour, 0)->addMinutes($minute)->utc();
    }

    /**
     * A time earlier today in the clinic's timezone, spaced by slot and never before midnight.
     */
    private function todayAt(int $slot): CarbonImmutable
    {
        $startOfToday = CarbonImmutable::now(self::TIMEZONE)->startOfDay()->utc();

        return CarbonImmutable::now()->subMinutes(90 + ($slot % 10) * 12)->max($startOfToday);
    }

    /**
     * @template TResult
     *
     * @param  Closure(): TResult  $callback
     * @return TResult
     */
    private function at(CarbonImmutable $moment, Closure $callback): mixed
    {
        CarbonImmutable::setTestNow($moment);

        try {
            return $callback();
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    /**
     * Visits are [days ago, procedure, teeth, surfaces, findings, amount in pesos, method, payment status].
     *
     * @return list<array<string, mixed>>
     */
    private function patients(): array
    {
        $confirmed = Payment::STATUS_CONFIRMED;
        $pending = Payment::STATUS_PENDING;

        return [
            [
                'name' => 'Maria Lourdes Dela Cruz', 'sex' => 'female', 'birthdate' => '1988-03-14', 'phone' => '+63 917 482 1035',
                'email' => 'mldelacruz@example.com', 'address' => 'Purok 3, Matina Crossing, Davao City', 'occupation' => 'Call center agent',
                'conditions' => [], 'allergies' => [], 'hmo' => ['provider' => 'Maxicare', 'member_id' => 'MX-88231045'],
                'emergency' => ['name' => 'Ramil Dela Cruz', 'phone' => '+63 917 482 1036', 'relationship' => 'Spouse'],
                'resubmits_today' => true,
                'follow_up' => [2, 5, 'Check restoration occlusion and sensitivity'],
                'visits' => [
                    [60, 'consultation', [], [], 'Initial exam; calculus on lower anteriors.', 500, 'cash', $confirmed],
                    [60, 'oral_prophylaxis', [], [], null, 1200, 'cash', $confirmed],
                    [0, 'restoration', [36], ['O'], 'Class I caries on 36.', 1500, 'hmo', $pending],
                ],
            ],
            [
                'name' => 'Jose Antonio Villanueva', 'sex' => 'male', 'birthdate' => '1975-11-02', 'phone' => '+63 918 223 4410',
                'email' => null, 'address' => 'Km. 7, Buhangin, Davao City', 'occupation' => 'Jeepney operator',
                'conditions' => ['Hypertension'], 'allergies' => [], 'hmo' => null, 'medications' => 'Amlodipine 5 mg daily',
                'emergency' => ['name' => 'Celia Villanueva', 'phone' => '+63 918 223 4411', 'relationship' => 'Spouse'],
                'reason' => 'Toothache',
                'follow_up' => [1, -2, 'Follow-up BP check & suture site review'],
                'visits' => [
                    [45, 'extraction', [48], [], 'Partially erupted 48 with pericoronitis; BP 135/88 before procedure.', 2500, 'cash', $confirmed, 3500],
                    [38, 'consultation', [], [], 'Post-extraction check; healing well.', 300, 'cash', $confirmed],
                ],
            ],
            [
                'name' => 'Kristine Joy Abellana', 'sex' => 'female', 'birthdate' => '1996-07-21', 'phone' => '+63 927 115 8834',
                'email' => 'kjabellana@example.com', 'address' => 'Lanang Business Park area, Lanang, Davao City', 'occupation' => 'Nurse',
                'conditions' => [], 'allergies' => [], 'hmo' => ['provider' => 'Intellicare', 'member_id' => 'IC-5520318'],
                'emergency' => ['name' => 'Nora Abellana', 'phone' => '+63 927 115 8835', 'relationship' => 'Mother'],
                'visits' => [
                    [30, 'oral_prophylaxis', [], [], null, 1200, 'hmo', $confirmed],
                    [0, 'fluoride', [], [], null, 800, 'gcash', $confirmed],
                ],
            ],
            [
                'name' => 'Rodel Cabahug', 'sex' => 'male', 'birthdate' => '1982-01-09', 'phone' => '+63 995 331 2097',
                'email' => null, 'address' => 'Crossing Bayabas, Toril, Davao City', 'occupation' => 'Welder',
                'conditions' => [], 'allergies' => ['Penicillin or antibiotics'], 'hmo' => null,
                'emergency' => ['name' => 'Merly Cabahug', 'phone' => '+63 995 331 2098', 'relationship' => 'Spouse'],
                'reason' => 'Toothache',
                'visits' => [
                    [21, 'root_canal', [46], [], 'Irreversible pulpitis on 46; access and cleaning, session 1.', 4000, 'gcash', $confirmed, 6500],
                    [7, 'root_canal', [46], [], 'Obturation, session 2.', 4000, 'gcash', $confirmed],
                ],
                'correct_record' => [1, ['summary' => 'Obturation of 46, session 2. Crown recommended.']],
                'follow_up' => [1, 0, 'Crown prep impression & shade matching'],
            ],
            [
                'name' => 'Angelica Mae Santos', 'sex' => 'female', 'birthdate' => '2001-05-30', 'phone' => '+63 966 742 0185',
                'email' => 'angelicasantos@example.com', 'address' => 'Bajada, Davao City', 'occupation' => 'Student',
                'conditions' => [], 'allergies' => [], 'hmo' => null,
                'emergency' => ['name' => 'Rogelio Santos', 'phone' => '+63 966 742 0186', 'relationship' => 'Father'],
                'reason' => 'Braces consultation',
                'visits' => [
                    [14, 'orthodontic_adjustment', [], [], 'Monthly adjustment; upper archwire changed.', 1500, 'gcash', $confirmed, 3000],
                    [0, 'orthodontic_adjustment', [], [], 'Monthly adjustment.', 1500, 'cash', $confirmed],
                ],
            ],
            [
                'name' => 'Ramon Lumbay Jr.', 'sex' => 'male', 'birthdate' => '1969-09-17', 'phone' => '+63 919 604 7751',
                'email' => null, 'address' => 'Obrero, Davao City', 'occupation' => 'Government employee',
                'conditions' => ['Hypertension'], 'allergies' => [], 'hmo' => ['provider' => 'MediCard', 'member_id' => 'MC-1029384'],
                'medications' => 'Losartan 50 mg daily',
                'emergency' => ['name' => 'Gina Lumbay', 'phone' => '+63 919 604 7752', 'relationship' => 'Spouse'],
                'reason' => 'Tooth extraction',
                'visits' => [
                    [50, 'xray', [17], [], 'Periapical X-ray of 17.', 450, 'cash', $confirmed],
                    [50, 'extraction', [17], [], 'BP 130/85 before procedure; simple extraction of 17.', 1000, 'hmo', $confirmed],
                ],
            ],
            [
                'name' => 'Princess Ann Bautista', 'sex' => 'female', 'birthdate' => '2010-12-04', 'phone' => '+63 917 900 3321',
                'email' => null, 'address' => 'Catalunan Grande, Davao City', 'occupation' => 'Student',
                'conditions' => [], 'allergies' => [], 'hmo' => null,
                'emergency' => ['name' => 'Marites Bautista', 'phone' => '+63 917 900 3321', 'relationship' => 'Mother'],
                'signer' => ['name' => 'Marites Bautista', 'relationship' => 'parent'],
                'visits' => [
                    [10, 'fluoride', [], [], null, 800, 'cash', $confirmed],
                    [10, 'restoration', [26], ['O'], 'Occlusal caries on 26.', 1500, 'cash', $confirmed],
                ],
            ],
            [
                'name' => 'Mark Anthony Tan', 'sex' => 'male', 'birthdate' => '1993-08-11', 'phone' => '+63 908 556 1290',
                'email' => 'marktan@example.com', 'address' => 'Lanang, Davao City', 'occupation' => 'Engineer',
                'conditions' => [], 'allergies' => [], 'hmo' => ['provider' => 'Maxicare', 'member_id' => 'MX-77120934'],
                'emergency' => ['name' => 'Grace Tan', 'phone' => '+63 908 556 1291', 'relationship' => 'Sister'],
                'reason' => 'Filling',
                'visits' => [
                    [32, 'consultation', [], [], 'Sensitivity on upper left premolars.', 500, 'hmo', $pending],
                    [0, 'restoration', [24, 25], ['M', 'O'], 'Composite restorations on 24 and 25.', 3000, 'hmo', $pending],
                ],
            ],
            [
                'name' => 'Lea Monteverde', 'sex' => 'female', 'birthdate' => '1979-04-25', 'phone' => '+63 922 418 6603',
                'email' => null, 'address' => 'Talomo, Davao City', 'occupation' => 'Sari-sari store owner',
                'conditions' => ['Diabetes'], 'allergies' => [], 'hmo' => null, 'medications' => 'Metformin 500 mg twice daily',
                'emergency' => ['name' => 'Arnel Monteverde', 'phone' => '+63 922 418 6604', 'relationship' => 'Spouse'],
                'reason' => 'Dentures',
                'visits' => [
                    [35, 'denture', [], [], 'Upper partial denture impressions.', 3000, 'cash', $confirmed],
                    [20, 'denture', [], [], 'Denture delivery and fitting.', 5000, 'bank_transfer', $confirmed],
                ],
                'correct_payment' => [1, 4500, 'Amount entered incorrectly; remaining balance was ₱4,500.'],
            ],
            [
                'name' => 'Christian Paul Reyes', 'sex' => 'male', 'birthdate' => '1999-02-13', 'phone' => '+63 945 210 7718',
                'email' => 'cpreyes@example.com', 'address' => 'Mintal, Davao City', 'occupation' => 'Rider',
                'conditions' => [], 'allergies' => [], 'hmo' => null,
                'emergency' => ['name' => 'Lorna Reyes', 'phone' => '+63 945 210 7719', 'relationship' => 'Mother'],
                'reason' => 'Tooth extraction',
                'visits' => [
                    [3, 'extraction', [38], [], 'Extraction of 38.', 2500, 'gcash', $confirmed],
                ],
            ],
            [
                'name' => 'Rhea Mae Gonzaga', 'sex' => 'female', 'birthdate' => '1990-10-08', 'phone' => '+63 917 334 9022',
                'email' => 'rheagonzaga@example.com', 'address' => 'Ma-a, Davao City', 'occupation' => 'Teacher',
                'conditions' => [], 'allergies' => ['Penicillin or antibiotics', 'Latex'], 'hmo' => ['provider' => 'Intellicare', 'member_id' => 'IC-6641207'],
                'emergency' => ['name' => 'Jun Gonzaga', 'phone' => '+63 917 334 9023', 'relationship' => 'Spouse'],
                'visits' => [
                    [25, 'oral_prophylaxis', [], [], 'Latex-free gloves used.', 1200, 'hmo', $confirmed],
                ],
            ],
            [
                'name' => 'Ernesto Lim', 'sex' => 'male', 'birthdate' => '1958-06-19', 'phone' => '+63 918 771 0346',
                'email' => null, 'address' => 'San Pedro Street, Poblacion District, Davao City', 'occupation' => 'Retired',
                'conditions' => ['Heart disease', 'Hypertension'], 'allergies' => [], 'hmo' => null,
                'medications' => 'Losartan 50 mg, Aspirin 80 mg',
                'emergency' => ['name' => 'Wilma Lim', 'phone' => '+63 918 771 0347', 'relationship' => 'Daughter'],
                'reason' => 'Tooth extraction',
                'visits' => [
                    [40, 'consultation', [], [], 'Cardiologist clearance requested before extraction.', 500, 'cash', $confirmed],
                    [12, 'extraction', [45], [], 'Extraction of 45 with clearance; hemostasis achieved.', 1500, 'cash', $confirmed],
                ],
            ],
            [
                'name' => 'Jasmine Faith Ocampo', 'sex' => 'female', 'birthdate' => '2004-03-03', 'phone' => '+63 961 228 4470',
                'email' => 'jasocampo@example.com', 'address' => 'Agdao, Davao City', 'occupation' => 'Student',
                'conditions' => [], 'allergies' => [], 'hmo' => null,
                'emergency' => ['name' => 'Ruben Ocampo', 'phone' => '+63 961 228 4471', 'relationship' => 'Father'],
                'visits' => [
                    [1, 'oral_prophylaxis', [], [], null, 1200, 'gcash', $confirmed],
                ],
            ],
            [
                'name' => 'Noel Sumalinog', 'sex' => 'male', 'birthdate' => '1986-12-22', 'phone' => '+63 926 553 1184',
                'email' => null, 'address' => 'Sasa, Davao City', 'occupation' => 'Port worker',
                'conditions' => [], 'allergies' => [], 'hmo' => ['provider' => 'PhilCare', 'member_id' => 'PC-3381920'],
                'emergency' => ['name' => 'Annie Sumalinog', 'phone' => '+63 926 553 1185', 'relationship' => 'Spouse'],
                'reason' => 'Toothache',
                'follow_up' => [1, -2, 'Follow-up BP check & suture site review'],
                'visits' => [
                    [0, 'consultation', [], [], 'Toothache upper right; X-ray taken.', 500, 'cash', $confirmed],
                    [12, 'xray', [16], [], null, 450, 'hmo', $pending],
                ],
            ],
            [
                'name' => 'Teresita Alcantara', 'sex' => 'female', 'birthdate' => '1964-07-07', 'phone' => '+63 915 640 2271',
                'email' => null, 'address' => 'Cabantian, Davao City', 'occupation' => 'Retired teacher',
                'conditions' => ['Hypertension'], 'allergies' => [], 'hmo' => null,
                'emergency' => ['name' => 'Paolo Alcantara', 'phone' => '+63 915 640 2272', 'relationship' => 'Son'],
                'visits' => [
                    [55, 'oral_prophylaxis', [], [], null, 1200, 'cash', $confirmed],
                ],
                'archived_days_ago' => 30,
            ],
        ];
    }
}
