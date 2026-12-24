import type { MetadataMap } from '@/types';

export type DentalEmergencyContact = {
    name: string;
    phone: string;
    relationship: string | null;
};

export type DentalHmoInfo = {
    provider: string;
    member_id: string | null;
};

export type DentalClientMetadata = {
    birthdate: string | null;
    sex: 'female' | 'male' | 'unspecified' | null;
    medical_conditions: string[];
    allergies: string[];
    other_allergies: string | null;
    medications: string | null;
    emergency_contact: DentalEmergencyContact | null;
    hmo: DentalHmoInfo | null;
};

export type DentalServiceRecordMetadata = {
    procedure: string;
    teeth: number[];
    surfaces: string[];
    findings: string | null;
};

export type DentalVerticalConfig = {
    procedures: Record<string, string>;
    surfaces: string[];
    medicalConditions: string[];
    allergies: string[];
    hmoProviders: string[];
};

const DEFAULT_PROCEDURES: Record<string, string> = {
    consultation: 'Consultation',
    oral_prophylaxis: 'Oral prophylaxis (cleaning)',
    restoration: 'Restoration (filling)',
    extraction: 'Tooth extraction',
    root_canal: 'Root canal treatment',
    fluoride: 'Fluoride application',
    orthodontic_adjustment: 'Orthodontic adjustment',
    denture: 'Denture fitting',
    xray: 'Dental X-ray',
};

const DEFAULT_SURFACES = ['M', 'O', 'D', 'B', 'L', 'I'];

const DEFAULT_CONDITIONS = [
    'Hypertension',
    'Diabetes',
    'Heart disease',
    'Asthma',
    'Bleeding disorder',
    'Hepatitis',
    'Epilepsy',
    'Kidney disease',
];

const DEFAULT_ALLERGIES = [
    'Penicillin or antibiotics',
    'Local anesthetic',
    'Latex',
    'Aspirin',
    'Sulfa drugs',
];

const DEFAULT_HMOS = [
    'Maxicare',
    'Intellicare',
    'MediCard',
    'PhilCare',
    'Avega',
    'Cocolife',
    'ValuCare',
    'Other',
];

export function parseDentalConfig(
    raw: Record<string, unknown> | null | undefined,
): DentalVerticalConfig {
    if (!raw) {
        return {
            procedures: DEFAULT_PROCEDURES,
            surfaces: DEFAULT_SURFACES,
            medicalConditions: DEFAULT_CONDITIONS,
            allergies: DEFAULT_ALLERGIES,
            hmoProviders: DEFAULT_HMOS,
        };
    }

    return {
        procedures:
            typeof raw.procedures === 'object' && raw.procedures !== null
                ? (raw.procedures as Record<string, string>)
                : DEFAULT_PROCEDURES,
        surfaces: Array.isArray(raw.surfaces)
            ? (raw.surfaces as string[])
            : DEFAULT_SURFACES,
        medicalConditions: Array.isArray(raw.medicalConditions)
            ? (raw.medicalConditions as string[])
            : DEFAULT_CONDITIONS,
        allergies: Array.isArray(raw.allergies)
            ? (raw.allergies as string[])
            : DEFAULT_ALLERGIES,
        hmoProviders: Array.isArray(raw.hmoProviders)
            ? (raw.hmoProviders as string[])
            : DEFAULT_HMOS,
    };
}

export function extractDentalClientMetadata(
    metadata: Record<string, unknown> | null | undefined,
): DentalClientMetadata {
    const raw =
        metadata &&
        typeof metadata.dental === 'object' &&
        metadata.dental !== null
            ? (metadata.dental as Record<string, unknown>)
            : {};

    const rawEmergency =
        typeof raw.emergency_contact === 'object' &&
        raw.emergency_contact !== null
            ? (raw.emergency_contact as Record<string, unknown>)
            : null;

    const rawHmo =
        typeof raw.hmo === 'object' && raw.hmo !== null
            ? (raw.hmo as Record<string, unknown>)
            : null;

    return {
        birthdate:
            typeof raw.birthdate === 'string' && raw.birthdate !== ''
                ? raw.birthdate
                : null,
        sex:
            raw.sex === 'female' ||
            raw.sex === 'male' ||
            raw.sex === 'unspecified'
                ? raw.sex
                : null,
        medical_conditions: Array.isArray(raw.medical_conditions)
            ? raw.medical_conditions.filter(
                  (item): item is string => typeof item === 'string',
              )
            : [],
        allergies: Array.isArray(raw.allergies)
            ? raw.allergies.filter(
                  (item): item is string => typeof item === 'string',
              )
            : [],
        other_allergies:
            typeof raw.other_allergies === 'string' &&
            raw.other_allergies.trim() !== ''
                ? raw.other_allergies
                : null,
        medications:
            typeof raw.medications === 'string' && raw.medications.trim() !== ''
                ? raw.medications
                : null,
        emergency_contact:
            rawEmergency &&
            typeof rawEmergency.name === 'string' &&
            rawEmergency.name.trim() !== '' &&
            typeof rawEmergency.phone === 'string' &&
            rawEmergency.phone.trim() !== ''
                ? {
                      name: rawEmergency.name,
                      phone: rawEmergency.phone,
                      relationship:
                          typeof rawEmergency.relationship === 'string' &&
                          rawEmergency.relationship.trim() !== ''
                              ? rawEmergency.relationship
                              : null,
                  }
                : null,
        hmo:
            rawHmo &&
            typeof rawHmo.provider === 'string' &&
            rawHmo.provider.trim() !== ''
                ? {
                      provider: rawHmo.provider,
                      member_id:
                          typeof rawHmo.member_id === 'string' &&
                          rawHmo.member_id.trim() !== ''
                              ? rawHmo.member_id
                              : null,
                  }
                : null,
    };
}

export function serializeDentalClientMetadata(
    dental: DentalClientMetadata,
    existingMetadata?: MetadataMap | null,
): MetadataMap | null {
    const hasAnyValue =
        dental.birthdate !== null ||
        dental.sex !== null ||
        dental.medical_conditions.length > 0 ||
        dental.allergies.length > 0 ||
        dental.other_allergies !== null ||
        dental.medications !== null ||
        dental.emergency_contact !== null ||
        dental.hmo !== null;

    if (
        !hasAnyValue &&
        (!existingMetadata || Object.keys(existingMetadata).length === 0)
    ) {
        return null;
    }

    return {
        ...(existingMetadata ?? {}),
        dental,
    };
}

export function extractDentalServiceMetadata(
    metadata: Record<string, unknown> | null | undefined,
): DentalServiceRecordMetadata | null {
    if (
        !metadata ||
        typeof metadata.dental !== 'object' ||
        metadata.dental === null
    ) {
        return null;
    }

    const raw = metadata.dental as Record<string, unknown>;

    if (typeof raw.procedure !== 'string' || raw.procedure === '') {
        return null;
    }

    return {
        procedure: raw.procedure,
        teeth: Array.isArray(raw.teeth)
            ? raw.teeth
                  .map((item) => Number(item))
                  .filter((num) => Number.isInteger(num) && num > 0)
            : [],
        surfaces: Array.isArray(raw.surfaces)
            ? raw.surfaces.filter(
                  (item): item is string => typeof item === 'string',
              )
            : [],
        findings:
            typeof raw.findings === 'string' && raw.findings.trim() !== ''
                ? raw.findings
                : null,
    };
}
