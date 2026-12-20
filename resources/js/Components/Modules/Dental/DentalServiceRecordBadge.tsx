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
                <span className="inline-flex items-center rounded-lg border border-[#0F766E]/25 bg-[#F2F6F5] px-2.5 py-1 text-xs font-medium text-[#0F766E] dark:border-teal-500/35 dark:bg-teal-950/35 dark:text-teal-300">
                    {procedureLabel}
                </span>

                {dental.teeth.length > 0 && (
                    <span className="inline-flex items-center rounded-lg border border-[#C5D3D0] bg-white px-2.5 py-1 text-xs font-semibold text-[#10201E] tabular-nums dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]">
                        {dental.teeth.length === 1
                            ? `Tooth ${dental.teeth[0]}`
                            : `Teeth ${dental.teeth.join(', ')}`}
                    </span>
                )}

                {dental.surfaces.length > 0 && (
                    <span className="inline-flex items-center rounded-lg border border-[#C5D3D0] bg-white px-2.5 py-1 text-xs font-medium text-[#4E6360] dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#97ACA8]">
                        Surfaces: {dental.surfaces.join(', ')}
                    </span>
                )}
            </div>

            {showFindings && (
                <p className="text-sm leading-relaxed text-[#243735] dark:text-[#D5E2DF]">
                    {dental.findings}
                </p>
            )}
        </div>
    );
}
