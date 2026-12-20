import { Badge } from '@/Components/ui/badge';
import { extractDentalServiceMetadata, parseDentalConfig } from './types';

type DentalServiceRecordBadgeProps = {
    metadata: Record<string, unknown> | null | undefined;
    verticalConfig: Record<string, unknown> | null;
    hideFindingsIfMatchesSummary?: string | null;
};

export function DentalServiceRecordBadge({
    metadata,
    verticalConfig,
    hideFindingsIfMatchesSummary,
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
        dental.findings.trim() !==
            (hideFindingsIfMatchesSummary ?? '').trim();

    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary">{procedureLabel}</Badge>

                {dental.teeth.length > 0 && (
                    <Badge variant="outline" className="tabular-nums">
                        {dental.teeth.length === 1
                            ? `Tooth ${dental.teeth[0]}`
                            : `Teeth ${dental.teeth.join(', ')}`}
                    </Badge>
                )}

                {dental.surfaces.length > 0 && (
                    <Badge variant="outline">
                        Surfaces: {dental.surfaces.join(', ')}
                    </Badge>
                )}
            </div>

            {showFindings && (
                <p className="text-sm leading-relaxed text-foreground/90">
                    {dental.findings}
                </p>
            )}
        </div>
    );
}
