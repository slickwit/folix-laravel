import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

const selectClass =
    'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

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

    return (
        <div className="rounded-lg border bg-muted/30">
            <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((previous) => !previous)}
                className="flex min-h-11 w-full touch-manipulation items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
                <span>Medical Alert, HMO &amp; Emergency Details</span>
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
                <div className="flex flex-col gap-5 border-t p-4 sm:p-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex min-w-0 flex-col gap-1.5">
                            <Label htmlFor="dental-birthdate">Birthdate</Label>
                            <Input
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
                                className="h-10"
                            />
                            {errors['metadata.dental.birthdate'] && (
                                <p className="text-xs text-destructive">
                                    {errors['metadata.dental.birthdate']}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="dental-sex">Sex</Label>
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
                                className={selectClass}
                            >
                                <option value="">Not specified…</option>
                                <option value="female">Female</option>
                                <option value="male">Male</option>
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="dental-hmo-provider">
                                HMO Provider
                            </Label>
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
                                className={selectClass}
                            >
                                <option value="">None / Self-pay…</option>
                                {config.hmoProviders.map((provider) => (
                                    <option key={provider} value={provider}>
                                        {provider}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="dental-hmo-member-id">
                                HMO Member ID
                            </Label>
                            <Input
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
                                className="h-10"
                            />
                        </div>
                    </div>

                    <fieldset className="flex flex-col gap-2">
                        <legend className="text-sm font-medium text-foreground">
                            Known Allergies
                        </legend>
                        <div className="flex flex-wrap gap-2">
                            {config.allergies.map((allergy) => {
                                const selected =
                                    dental.allergies.includes(allergy);

                                return (
                                    <label
                                        key={allergy}
                                        className={`inline-flex min-h-9 cursor-pointer touch-manipulation items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-ring ${
                                            selected
                                                ? 'border-destructive bg-destructive/10 text-destructive'
                                                : 'border-input bg-background text-foreground hover:bg-accent'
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
                                            className="size-3.5 rounded accent-destructive"
                                        />
                                        <span>{allergy}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </fieldset>

                    <fieldset className="flex flex-col gap-2">
                        <legend className="text-sm font-medium text-foreground">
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
                                        className={`inline-flex min-h-9 cursor-pointer touch-manipulation items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-ring ${
                                            selected
                                                ? 'border-primary bg-primary text-primary-foreground'
                                                : 'border-input bg-background text-foreground hover:bg-accent'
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
                                            className="size-3.5 rounded"
                                        />
                                        <span>{condition}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </fieldset>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="dental-other-allergies">
                                Other Allergies
                            </Label>
                            <Input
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
                                className="h-10"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="dental-medications">
                                Current Medications
                            </Label>
                            <Input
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
                                className="h-10"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-3">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="dental-emergency-name">
                                Emergency Contact Name
                            </Label>
                            <Input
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
                                className="h-10"
                            />
                            {errors[
                                'metadata.dental.emergency_contact.name'
                            ] && (
                                <p className="text-xs text-destructive">
                                    {
                                        errors[
                                            'metadata.dental.emergency_contact.name'
                                        ]
                                    }
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="dental-emergency-phone">
                                Emergency Contact Phone
                            </Label>
                            <Input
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
                                className="h-10"
                            />
                            {errors[
                                'metadata.dental.emergency_contact.phone'
                            ] && (
                                <p className="text-xs text-destructive">
                                    {
                                        errors[
                                            'metadata.dental.emergency_contact.phone'
                                        ]
                                    }
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="dental-emergency-rel">
                                Relationship
                            </Label>
                            <Input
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
                                className="h-10"
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
