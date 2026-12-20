import { AlertTriangle, CreditCard, HeartPulse, PhoneCall } from 'lucide-react';
import { extractDentalClientMetadata } from './types';

type DentalClientSummaryProps = {
    metadata: Record<string, unknown> | null;
    variant?: 'compact' | 'full';
};

export function DentalClientSummary({
    metadata,
    variant = 'full',
}: DentalClientSummaryProps) {
    const dental = extractDentalClientMetadata(metadata);

    const allAllergies = [
        ...dental.allergies,
        ...(dental.other_allergies ? [dental.other_allergies] : []),
    ];

    if (variant === 'compact') {
        if (
            allAllergies.length === 0 &&
            dental.medical_conditions.length === 0 &&
            !dental.hmo
        ) {
            return null;
        }

        return (
            <div className="flex flex-wrap items-center gap-1.5">
                {allAllergies.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#B91C1C]/25 bg-[#FEF2F2] px-2 py-0.5 text-xs font-medium text-[#991B1B] dark:border-red-500/35 dark:bg-red-950/35 dark:text-red-200">
                        <AlertTriangle
                            aria-hidden="true"
                            className="size-3 shrink-0"
                        />
                        <span>Allergy: {allAllergies.join(', ')}</span>
                    </span>
                )}

                {dental.medical_conditions.length > 0 && (
                    <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-200">
                        {dental.medical_conditions.join(', ')}
                    </span>
                )}

                {dental.hmo && (
                    <span className="inline-flex items-center rounded-md border border-[#0F766E]/25 bg-[#F2F6F5] px-2 py-0.5 text-xs font-medium text-[#0F766E] dark:border-teal-500/35 dark:bg-teal-950/35 dark:text-teal-300">
                        {dental.hmo.provider}
                    </span>
                )}
            </div>
        );
    }

    const hasAnyChartInfo =
        allAllergies.length > 0 ||
        dental.medical_conditions.length > 0 ||
        Boolean(dental.medications) ||
        Boolean(dental.hmo) ||
        Boolean(dental.birthdate) ||
        Boolean(dental.emergency_contact);

    if (!hasAnyChartInfo) {
        return null;
    }

    return (
        <div className="flex flex-col gap-3 rounded-xl border border-[#DCE4E2] bg-[#F8FAFA] p-4 dark:border-[#243331] dark:bg-[#101817]">
            {(allAllergies.length > 0 ||
                dental.medical_conditions.length > 0 ||
                dental.medications) && (
                <div className="flex flex-wrap items-start gap-2">
                    {allAllergies.length > 0 && (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#991B1B] dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-200">
                            <AlertTriangle
                                aria-hidden="true"
                                className="size-3.5 shrink-0"
                            />
                            <span>Allergies: {allAllergies.join(', ')}</span>
                        </div>
                    )}

                    {dental.medical_conditions.length > 0 && (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200">
                            <HeartPulse
                                aria-hidden="true"
                                className="size-3.5 shrink-0"
                            />
                            <span>
                                Conditions:{' '}
                                {dental.medical_conditions.join(', ')}
                            </span>
                        </div>
                    )}

                    {dental.medications && (
                        <div className="inline-flex items-center rounded-lg border border-[#C5D3D0] bg-white px-3 py-1.5 text-xs text-[#243735] dark:border-[#2D403D] dark:bg-[#141E1D] dark:text-[#D5E2DF]">
                            <span>Medications: {dental.medications}</span>
                        </div>
                    )}
                </div>
            )}

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#4E6360] dark:text-[#97ACA8]">
                {dental.birthdate && (
                    <span className="tabular-nums">
                        Birthdate:{' '}
                        <strong className="font-medium text-[#10201E] dark:text-[#ECF3F2]">
                            {dental.birthdate}
                        </strong>
                        {dental.sex && dental.sex !== 'unspecified'
                            ? ` (${dental.sex === 'female' ? 'Female' : 'Male'})`
                            : ''}
                    </span>
                )}

                {dental.hmo && (
                    <span className="inline-flex items-center gap-1.5">
                        <CreditCard
                            aria-hidden="true"
                            className="size-3.5 text-[#0F766E] dark:text-teal-400"
                        />
                        <span>
                            HMO:{' '}
                            <strong className="font-medium text-[#10201E] dark:text-[#ECF3F2]">
                                {dental.hmo.provider}
                            </strong>
                            {dental.hmo.member_id
                                ? ` (${dental.hmo.member_id})`
                                : ''}
                        </span>
                    </span>
                )}

                {dental.emergency_contact && (
                    <span className="inline-flex items-center gap-1.5">
                        <PhoneCall
                            aria-hidden="true"
                            className="size-3.5 text-[#0F766E] dark:text-teal-400"
                        />
                        <span>
                            Emergency:{' '}
                            <strong className="font-medium text-[#10201E] dark:text-[#ECF3F2]">
                                {dental.emergency_contact.name}
                            </strong>
                            {dental.emergency_contact.relationship
                                ? ` (${dental.emergency_contact.relationship})`
                                : ''}{' '}
                            <span className="tabular-nums">
                                {dental.emergency_contact.phone}
                            </span>
                        </span>
                    </span>
                )}
            </div>
        </div>
    );
}
