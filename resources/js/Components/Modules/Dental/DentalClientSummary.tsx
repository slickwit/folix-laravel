import { AlertTriangle, CreditCard, HeartPulse, PhoneCall } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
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
                    <Badge variant="destructive">
                        <AlertTriangle aria-hidden="true" />
                        <span>Allergy: {allAllergies.join(', ')}</span>
                    </Badge>
                )}

                {dental.medical_conditions.length > 0 && (
                    <Badge variant="secondary">
                        {dental.medical_conditions.join(', ')}
                    </Badge>
                )}

                {dental.hmo && (
                    <Badge variant="outline">{dental.hmo.provider}</Badge>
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
        <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4">
            {(allAllergies.length > 0 ||
                dental.medical_conditions.length > 0 ||
                dental.medications) && (
                <div className="flex flex-wrap items-center gap-2">
                    {allAllergies.length > 0 && (
                        <Badge variant="destructive">
                            <AlertTriangle aria-hidden="true" />
                            <span>Allergies: {allAllergies.join(', ')}</span>
                        </Badge>
                    )}

                    {dental.medical_conditions.length > 0 && (
                        <Badge variant="secondary">
                            <HeartPulse aria-hidden="true" />
                            <span>
                                Conditions:{' '}
                                {dental.medical_conditions.join(', ')}
                            </span>
                        </Badge>
                    )}

                    {dental.medications && (
                        <Badge variant="outline">
                            Medications: {dental.medications}
                        </Badge>
                    )}
                </div>
            )}

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                {dental.birthdate && (
                    <span className="tabular-nums">
                        Birthdate:{' '}
                        <strong className="font-medium text-foreground">
                            {dental.birthdate}
                        </strong>
                        {dental.sex && dental.sex !== 'unspecified'
                            ? ` (${dental.sex === 'female' ? 'Female' : 'Male'})`
                            : ''}
                    </span>
                )}

                {dental.hmo && (
                    <span className="inline-flex items-center gap-1.5">
                        <CreditCard aria-hidden="true" className="size-3.5" />
                        <span>
                            HMO:{' '}
                            <strong className="font-medium text-foreground">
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
                        <PhoneCall aria-hidden="true" className="size-3.5" />
                        <span>
                            Emergency:{' '}
                            <strong className="font-medium text-foreground">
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
