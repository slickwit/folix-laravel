import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import type { MetadataMap } from '@/types';
import {
    type DentalClientMetadata,
    extractDentalClientMetadata,
    parseDentalConfig,
    serializeDentalClientMetadata,
} from './types';

type DentalClientFieldsProps = {
    metadata: MetadataMap | null;
    verticalConfig: Record<string, unknown> | null;
    errors: Record<string, string | undefined>;
    onChange: (metadata: MetadataMap | null) => void;
    defaultExpanded?: boolean;
};

export function DentalClientFields({
    metadata,
    verticalConfig,
    errors,
    onChange,
    defaultExpanded = false,
}: DentalClientFieldsProps) {
    const config = parseDentalConfig(verticalConfig);
    const dental = extractDentalClientMetadata(metadata);

    const hasExistingClinicalData =
        dental.birthdate !== null ||
        dental.allergies.length > 0 ||
        dental.medical_conditions.length > 0 ||
        dental.hmo !== null ||
        dental.emergency_contact !== null;

    const hasDentalErrors = Object.keys(errors).some((key) =>
        key.startsWith('metadata.dental'),
    );

    const [expanded, setExpanded] = useState(
        defaultExpanded || hasExistingClinicalData || hasDentalErrors,
    );

    const [emergencyName, setEmergencyName] = useState(
        dental.emergency_contact?.name ?? '',
    );
    const [emergencyPhone, setEmergencyPhone] = useState(
        dental.emergency_contact?.phone ?? '',
    );
    const [emergencyRelationship, setEmergencyRelationship] = useState(
        dental.emergency_contact?.relationship ?? '',
    );

    const commit = (patch: Partial<DentalClientMetadata>) => {
        const next: DentalClientMetadata = {
            ...dental,
            ...patch,
        };
        onChange(serializeDentalClientMetadata(next, metadata));
    };

    const commitEmergency = (
        name: string,
        phone: string,
        relationship: string,
    ) => {
        setEmergencyName(name);
        setEmergencyPhone(phone);
        setEmergencyRelationship(relationship);

        if (name.trim() === '' && phone.trim() === '') {
            commit({ emergency_contact: null });
            return;
        }

        commit({
            emergency_contact: {
                name,
                phone,
                relationship:
                    relationship.trim() === '' ? null : relationship.trim(),
            },
        });
    };

    const toggleListValue = (
        field: 'allergies' | 'medical_conditions',
        item: string,
    ) => {
        const current = dental[field];
        const next = current.includes(item)
            ? current.filter((entry) => entry !== item)
            : [...current, item];
        commit({ [field]: next });
    };

    const inputClass =
        'min-h-11 w-full rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2 text-base text-[#10201E] transition-colors placeholder:text-[#738A86] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]';

    return (
        <div className="rounded-xl border border-[#DCE4E2] bg-[#F8FAFA] dark:border-[#243331] dark:bg-[#101817]/70">
            <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((previous) => !previous)}
                className="flex min-h-12 w-full touch-manipulation items-center justify-between gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold text-[#10201E] transition-colors hover:bg-[#EFF5F3] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:text-[#ECF3F2] dark:hover:bg-[#182422]"
            >
                <span>Medical Alert, HMO & Emergency Details</span>
                {expanded ? (
                    <ChevronUp aria-hidden="true" className="size-4 shrink-0" />
                ) : (
                    <ChevronDown
                        aria-hidden="true"
                        className="size-4 shrink-0"
                    />
                )}
            </button>

            {expanded && (
                <div className="flex flex-col gap-5 border-t border-[#DCE4E2] p-4 sm:p-5 dark:border-[#243331]">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="dental-birthdate"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                Birthdate
                            </label>
                            <input
                                id="dental-birthdate"
                                name="dental_birthdate"
                                type="date"
                                autoComplete="off"
                                value={dental.birthdate ?? ''}
                                onChange={(event) =>
                                    commit({
                                        birthdate:
                                            event.target.value === ''
                                                ? null
                                                : event.target.value,
                                    })
                                }
                                className={inputClass}
                            />
                            {errors['metadata.dental.birthdate'] && (
                                <p className="text-xs text-[#B91C1C] dark:text-red-400">
                                    {errors['metadata.dental.birthdate']}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="dental-sex"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                Sex
                            </label>
                            <select
                                id="dental-sex"
                                name="dental_sex"
                                autoComplete="off"
                                value={dental.sex ?? ''}
                                onChange={(event) => {
                                    const raw = event.target.value;
                                    commit({
                                        sex:
                                            raw === 'female' ||
                                            raw === 'male' ||
                                            raw === 'unspecified'
                                                ? raw
                                                : null,
                                    });
                                }}
                                className={inputClass}
                            >
                                <option
                                    value=""
                                    className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                >
                                    Not specified…
                                </option>
                                <option
                                    value="female"
                                    className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                >
                                    Female
                                </option>
                                <option
                                    value="male"
                                    className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                >
                                    Male
                                </option>
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="dental-hmo-provider"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                HMO Provider
                            </label>
                            <select
                                id="dental-hmo-provider"
                                name="dental_hmo_provider"
                                autoComplete="off"
                                value={dental.hmo?.provider ?? ''}
                                onChange={(event) => {
                                    const provider = event.target.value;
                                    commit({
                                        hmo:
                                            provider === ''
                                                ? null
                                                : {
                                                      provider,
                                                      member_id:
                                                          dental.hmo
                                                              ?.member_id ??
                                                          null,
                                                  },
                                    });
                                }}
                                className={inputClass}
                            >
                                <option
                                    value=""
                                    className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                >
                                    None / Self-pay…
                                </option>
                                {config.hmoProviders.map((provider) => (
                                    <option
                                        key={provider}
                                        value={provider}
                                        className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                    >
                                        {provider}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="dental-hmo-member-id"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                HMO Member ID
                            </label>
                            <input
                                id="dental-hmo-member-id"
                                name="dental_hmo_member_id"
                                type="text"
                                autoComplete="off"
                                spellCheck={false}
                                disabled={!dental.hmo}
                                placeholder="MX-00000000…"
                                value={dental.hmo?.member_id ?? ''}
                                onChange={(event) => {
                                    if (!dental.hmo) {
                                        return;
                                    }
                                    commit({
                                        hmo: {
                                            provider: dental.hmo.provider,
                                            member_id:
                                                event.target.value.trim() === ''
                                                    ? null
                                                    : event.target.value,
                                        },
                                    });
                                }}
                                className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-50`}
                            />
                        </div>
                    </div>

                    <fieldset className="flex flex-col gap-2">
                        <legend className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]">
                            Known Allergies
                        </legend>
                        <div className="flex flex-wrap gap-2">
                            {config.allergies.map((allergy) => {
                                const selected =
                                    dental.allergies.includes(allergy);

                                return (
                                    <label
                                        key={allergy}
                                        className={`inline-flex min-h-10 cursor-pointer touch-manipulation items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-[#0F766E] ${
                                            selected
                                                ? 'border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B] dark:border-red-400 dark:bg-red-950/40 dark:text-red-200'
                                                : 'border-[#C5D3D0] bg-white text-[#10201E] hover:bg-[#F2F6F5] dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]'
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={selected}
                                            onChange={() =>
                                                toggleListValue(
                                                    'allergies',
                                                    allergy,
                                                )
                                            }
                                            className="size-3.5 rounded accent-[#B91C1C]"
                                        />
                                        <span>{allergy}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </fieldset>

                    <fieldset className="flex flex-col gap-2">
                        <legend className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]">
                            Medical Conditions
                        </legend>
                        <div className="flex flex-wrap gap-2">
                            {config.medicalConditions.map((condition) => {
                                const selected =
                                    dental.medical_conditions.includes(
                                        condition,
                                    );

                                return (
                                    <label
                                        key={condition}
                                        className={`inline-flex min-h-10 cursor-pointer touch-manipulation items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-[#0F766E] ${
                                            selected
                                                ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#10201E] dark:border-teal-500 dark:bg-teal-500/15 dark:text-[#ECF3F2]'
                                                : 'border-[#C5D3D0] bg-white text-[#10201E] hover:bg-[#F2F6F5] dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]'
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={selected}
                                            onChange={() =>
                                                toggleListValue(
                                                    'medical_conditions',
                                                    condition,
                                                )
                                            }
                                            className="size-3.5 rounded accent-[#0F766E]"
                                        />
                                        <span>{condition}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </fieldset>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="dental-other-allergies"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                Other Allergies
                            </label>
                            <input
                                id="dental-other-allergies"
                                name="dental_other_allergies"
                                type="text"
                                autoComplete="off"
                                placeholder="Food or medication allergy…"
                                value={dental.other_allergies ?? ''}
                                onChange={(event) =>
                                    commit({
                                        other_allergies:
                                            event.target.value.trim() === ''
                                                ? null
                                                : event.target.value,
                                    })
                                }
                                className={inputClass}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="dental-medications"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                Current Medications
                            </label>
                            <input
                                id="dental-medications"
                                name="dental_medications"
                                type="text"
                                autoComplete="off"
                                placeholder="Maintenance medications…"
                                value={dental.medications ?? ''}
                                onChange={(event) =>
                                    commit({
                                        medications:
                                            event.target.value.trim() === ''
                                                ? null
                                                : event.target.value,
                                    })
                                }
                                className={inputClass}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 border-t border-[#DCE4E2] pt-4 sm:grid-cols-3 dark:border-[#243331]">
                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="dental-emergency-name"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                Emergency Contact Name
                            </label>
                            <input
                                id="dental-emergency-name"
                                name="dental_emergency_name"
                                type="text"
                                autoComplete="off"
                                placeholder="Contact full name…"
                                value={emergencyName}
                                onChange={(event) =>
                                    commitEmergency(
                                        event.target.value,
                                        emergencyPhone,
                                        emergencyRelationship,
                                    )
                                }
                                className={inputClass}
                            />
                            {errors['metadata.dental.emergency_contact.name'] && (
                                <p className="text-xs text-[#B91C1C] dark:text-red-400">
                                    {
                                        errors[
                                            'metadata.dental.emergency_contact.name'
                                        ]
                                    }
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="dental-emergency-phone"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                Emergency Contact Phone
                            </label>
                            <input
                                id="dental-emergency-phone"
                                name="dental_emergency_phone"
                                type="tel"
                                inputMode="tel"
                                spellCheck={false}
                                autoComplete="off"
                                placeholder="+63 917 000 0000…"
                                value={emergencyPhone}
                                onChange={(event) =>
                                    commitEmergency(
                                        emergencyName,
                                        event.target.value,
                                        emergencyRelationship,
                                    )
                                }
                                className={inputClass}
                            />
                            {errors[
                                'metadata.dental.emergency_contact.phone'
                            ] && (
                                <p className="text-xs text-[#B91C1C] dark:text-red-400">
                                    {
                                        errors[
                                            'metadata.dental.emergency_contact.phone'
                                        ]
                                    }
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="dental-emergency-rel"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                Relationship
                            </label>
                            <input
                                id="dental-emergency-rel"
                                name="dental_emergency_relationship"
                                type="text"
                                autoComplete="off"
                                placeholder="Spouse, Parent…"
                                value={emergencyRelationship}
                                onChange={(event) =>
                                    commitEmergency(
                                        emergencyName,
                                        emergencyPhone,
                                        event.target.value,
                                    )
                                }
                                className={inputClass}
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
