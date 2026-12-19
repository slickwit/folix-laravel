<?php

namespace App\Modules\Dental;

use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Structure and validation for dental data stored in core `metadata` columns.
 *
 * Dental attributes live under a `dental` key so other verticals can share the same
 * columns without collisions. Teeth use FDI two-digit notation (11–48 permanent,
 * 51–85 primary).
 */
final class DentalMetadata
{
    public const KEY = 'dental';

    /** @var list<string> */
    public const SURFACES = ['M', 'O', 'D', 'B', 'L', 'I'];

    /** @var array<string, string> */
    public const PROCEDURES = [
        'consultation' => 'Consultation',
        'oral_prophylaxis' => 'Oral prophylaxis (cleaning)',
        'restoration' => 'Restoration (filling)',
        'extraction' => 'Tooth extraction',
        'root_canal' => 'Root canal treatment',
        'fluoride' => 'Fluoride application',
        'orthodontic_adjustment' => 'Orthodontic adjustment',
        'denture' => 'Denture fitting',
        'xray' => 'Dental X-ray',
    ];

    /** @var list<string> */
    public const MEDICAL_CONDITIONS = [
        'Hypertension', 'Diabetes', 'Heart disease', 'Asthma', 'Bleeding disorder',
        'Hepatitis', 'Epilepsy', 'Kidney disease',
    ];

    /** @var list<string> */
    public const ALLERGIES = ['Penicillin or antibiotics', 'Local anesthetic', 'Latex', 'Aspirin', 'Sulfa drugs'];

    /** @var list<string> */
    public const HMO_PROVIDERS = ['Maxicare', 'Intellicare', 'MediCard', 'PhilCare', 'Avega', 'Cocolife', 'ValuCare', 'Other'];

    /**
     * Every valid FDI tooth number.
     *
     * @return list<int>
     */
    public static function toothNumbers(): array
    {
        $teeth = [];

        foreach ([1 => 8, 2 => 8, 3 => 8, 4 => 8, 5 => 5, 6 => 5, 7 => 5, 8 => 5] as $quadrant => $count) {
            foreach (range(1, $count) as $position) {
                $teeth[] = $quadrant * 10 + $position;
            }
        }

        return $teeth;
    }

    /**
     * Rules for `clients.metadata`.
     *
     * @return array<string, mixed>
     */
    public static function clientRules(): array
    {
        return [
            'dental' => ['required', 'array:birthdate,sex,medical_conditions,allergies,other_allergies,medications,emergency_contact,hmo'],
            'dental.birthdate' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'dental.sex' => ['nullable', Rule::in(['female', 'male', 'unspecified'])],
            'dental.medical_conditions' => ['array'],
            'dental.medical_conditions.*' => ['string', Rule::in(self::MEDICAL_CONDITIONS)],
            'dental.allergies' => ['array'],
            'dental.allergies.*' => ['string', Rule::in(self::ALLERGIES)],
            'dental.other_allergies' => ['nullable', 'string', 'max:255'],
            'dental.medications' => ['nullable', 'string', 'max:1000'],
            'dental.emergency_contact' => ['nullable', 'array:name,phone,relationship'],
            'dental.emergency_contact.name' => ['required_with:dental.emergency_contact', 'string', 'max:255'],
            'dental.emergency_contact.phone' => ['required_with:dental.emergency_contact', 'string', 'max:40'],
            'dental.emergency_contact.relationship' => ['nullable', 'string', 'max:64'],
            'dental.hmo' => ['nullable', 'array:provider,member_id'],
            'dental.hmo.provider' => ['required_with:dental.hmo', Rule::in(self::HMO_PROVIDERS)],
            'dental.hmo.member_id' => ['nullable', 'string', 'max:64'],
        ];
    }

    /**
     * Rules for `service_records.metadata`. One service record holds one procedure.
     *
     * @return array<string, mixed>
     */
    public static function serviceRecordRules(): array
    {
        return [
            'dental' => ['required', 'array:procedure,teeth,surfaces,findings'],
            'dental.procedure' => ['required', Rule::in(array_keys(self::PROCEDURES))],
            'dental.teeth' => ['array'],
            'dental.teeth.*' => ['integer', 'distinct', Rule::in(self::toothNumbers())],
            'dental.surfaces' => ['array'],
            'dental.surfaces.*' => ['string', 'distinct', Rule::in(self::SURFACES)],
            'dental.findings' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * @param  array<string, mixed>  $metadata
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    public static function validateClient(array $metadata): array
    {
        return Validator::make($metadata, self::clientRules())->validate();
    }

    /**
     * @param  array<string, mixed>  $metadata
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    public static function validateServiceRecord(array $metadata): array
    {
        return Validator::make($metadata, self::serviceRecordRules())->validate();
    }
}
