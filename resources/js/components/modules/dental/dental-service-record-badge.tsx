import { Badge } from '@/components/ui/badge';
import { extractDentalServiceMetadata, parseDentalConfig } from './types';

type DentalServiceRecordBadgeProps = {
    metadata: Record<string, unknown> | null | undefined;
    verticalConfig: Record<string, unknown> | null;
    hideFindingsIfMatchesSummary?: string | null;
    forPrint?: boolean;
};

export function DentalServiceRecordBadge({
    metadata,
    verticalConfig,
    hideFindingsIfMatchesSummary,
    forPrint = false,
}: DentalServiceRecordBadgeProps) {
    const dental = extractDentalServiceMetadata(metadata);

    if (!dental) {
        return null;
    }

    const config = parseDentalConfig(verticalConfig);
    const procedureLabel =
        config.procedures[dental.procedure] ?? dental.procedure;
    const showFindings =
        dental.findings &&
        dental.findings.trim() !== (hideFindingsIfMatchesSummary ?? '').trim();

    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                    variant="success"
                    className={
                        forPrint
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : undefined
                    }
                >
                    {procedureLabel}
                </Badge>

                {dental.teeth.length > 0 && (
                    <Badge
                        variant="outline"
                        className={
                            forPrint
                                ? 'border-slate-300 bg-slate-50 text-slate-800 tabular-nums'
                                : 'tabular-nums'
                        }
                    >
                        {dental.teeth.length === 1
                            ? `Tooth ${dental.teeth[0]}`
                            : `Teeth ${dental.teeth.join(', ')}`}
                    </Badge>
                )}

                {dental.surfaces.length > 0 && (
                    <Badge
                        variant="outline"
                        className={
                            forPrint
                                ? 'border-slate-300 bg-slate-50 text-slate-800'
                                : undefined
                        }
                    >
                        Surfaces: {dental.surfaces.join(', ')}
                    </Badge>
                )}
            </div>

            {showFindings && (
                <p
                    className={
                        forPrint
                            ? 'text-sm leading-relaxed text-slate-800'
                            : 'text-sm leading-relaxed text-foreground/90'
                    }
                >
                    {dental.findings}
                </p>
            )}
        </div>
    );
}
