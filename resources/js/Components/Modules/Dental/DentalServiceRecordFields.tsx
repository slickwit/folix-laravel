import { useState } from 'react';
import type { MetadataMap } from '@/types';
import {
    type DentalServiceRecordMetadata,
    extractDentalServiceMetadata,
    parseDentalConfig,
} from './types';

type DentalServiceRecordFieldsProps = {
    metadata: MetadataMap | null;
    verticalConfig: Record<string, unknown> | null;
    errors: Record<string, string | undefined>;
    onChange: (
        metadata: MetadataMap | null,
        suggestedTitle?: string,
    ) => void;
};

const PERMANENT_UPPER_RIGHT = [18, 17, 16, 15, 14, 13, 12, 11];
const PERMANENT_UPPER_LEFT = [21, 22, 23, 24, 25, 26, 27, 28];
const PERMANENT_LOWER_RIGHT = [48, 47, 46, 45, 44, 43, 42, 41];
const PERMANENT_LOWER_LEFT = [31, 32, 33, 34, 35, 36, 37, 38];

const PRIMARY_UPPER_RIGHT = [55, 54, 53, 52, 51];
const PRIMARY_UPPER_LEFT = [61, 62, 63, 64, 65];
const PRIMARY_LOWER_RIGHT = [85, 84, 83, 82, 81];
const PRIMARY_LOWER_LEFT = [71, 72, 73, 74, 75];

const SURFACE_NAMES: Record<string, string> = {
    M: 'Mesial',
    O: 'Occlusal',
    D: 'Distal',
    B: 'Buccal',
    L: 'Lingual',
    I: 'Incisal',
};

function ToothQuadrantRow({
    leftLabel,
    rightQuadrant,
    leftQuadrant,
    selectedTeeth,
    onToggle,
}: {
    leftLabel: string;
    rightQuadrant: number[];
    leftQuadrant: number[];
    selectedTeeth: number[];
    onToggle: (tooth: number) => void;
}) {
    const renderButton = (tooth: number) => {
        const selected = selectedTeeth.includes(tooth);

        return (
            <button
                key={tooth}
                type="button"
                aria-pressed={selected}
                aria-label={`Tooth ${tooth}`}
                onClick={() => onToggle(tooth)}
                className={`flex size-9 shrink-0 touch-manipulation items-center justify-center rounded-lg border text-xs font-semibold tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none sm:size-10 ${
                    selected
                        ? 'border-[#0F766E] bg-[#0F766E] text-white shadow-xs dark:border-teal-400 dark:bg-teal-600'
                        : 'border-[#C5D3D0] bg-white text-[#10201E] hover:bg-[#EFF5F3] dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2] dark:hover:bg-[#1C2A28]'
                }`}
            >
                {tooth}
            </button>
        );
    };

    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#4E6360] dark:text-[#97ACA8]">
                {leftLabel}
            </span>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <div className="flex items-center gap-1">
                    {rightQuadrant.map(renderButton)}
                </div>

                <div
                    aria-hidden="true"
                    className="h-7 w-0.5 shrink-0 bg-[#0F766E]/40 dark:bg-teal-400/40"
                />

                <div className="flex items-center gap-1">
                    {leftQuadrant.map(renderButton)}
                </div>
            </div>
        </div>
    );
}

export function DentalServiceRecordFields({
    metadata,
    verticalConfig,
    errors,
    onChange,
}: DentalServiceRecordFieldsProps) {
    const config = parseDentalConfig(verticalConfig);
    const existing = extractDentalServiceMetadata(metadata);
    const procedureKeys = Object.keys(config.procedures);
    const defaultProcedure = procedureKeys[0] ?? 'consultation';

    const current: DentalServiceRecordMetadata = existing ?? {
        procedure: defaultProcedure,
        teeth: [],
        surfaces: [],
        findings: null,
    };

    const hasPrimarySelected = current.teeth.some((tooth) => tooth >= 51);
    const [dentition, setDentition] = useState<'permanent' | 'primary'>(
        hasPrimarySelected ? 'primary' : 'permanent',
    );

    const commit = (
        patch: Partial<DentalServiceRecordMetadata>,
        suggestedTitle?: string,
    ) => {
        const next: DentalServiceRecordMetadata = {
            ...current,
            ...patch,
        };

        onChange(
            {
                ...(metadata ?? {}),
                dental: next,
            },
            suggestedTitle,
        );
    };

    const toggleTooth = (tooth: number) => {
        const nextTeeth = current.teeth.includes(tooth)
            ? current.teeth.filter((item) => item !== tooth)
            : [...current.teeth, tooth].sort((a, b) => a - b);

        commit({ teeth: nextTeeth });
    };

    const toggleSurface = (surface: string) => {
        const nextSurfaces = current.surfaces.includes(surface)
            ? current.surfaces.filter((item) => item !== surface)
            : [...current.surfaces, surface];

        commit({ surfaces: nextSurfaces });
    };

    return (
        <div className="flex flex-col gap-5 rounded-xl border border-[#DCE4E2] bg-[#F8FAFA] p-4 sm:p-5 dark:border-[#243331] dark:bg-[#101817]">
            <div className="flex flex-col gap-1.5">
                <label
                    htmlFor="dental-procedure"
                    className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                >
                    Dental Procedure
                    <span
                        aria-hidden="true"
                        className="ml-1 text-[#B91C1C] dark:text-red-400"
                    >
                        *
                    </span>
                </label>

                <select
                    id="dental-procedure"
                    name="dental_procedure"
                    value={current.procedure}
                    onChange={(event) => {
                        const procedure = event.target.value;
                        commit(
                            { procedure },
                            config.procedures[procedure] ?? undefined,
                        );
                    }}
                    className="min-h-12 w-full rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2.5 text-base text-[#10201E] transition-colors focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                >
                    {Object.entries(config.procedures).map(([key, label]) => (
                        <option
                            key={key}
                            value={key}
                            className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                        >
                            {label}
                        </option>
                    ))}
                </select>

                {errors['metadata.dental.procedure'] && (
                    <p className="text-xs text-[#B91C1C] dark:text-red-400">
                        {errors['metadata.dental.procedure']}
                    </p>
                )}
            </div>

            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <p className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]">
                            FDI Tooth Chart
                        </p>
                        <p className="text-xs text-[#4E6360] dark:text-[#97ACA8]">
                            Tap treated teeth (optional for full-mouth visits)
                        </p>
                    </div>

                    <div
                        role="group"
                        aria-label="Dentition chart type"
                        className="inline-flex rounded-xl border border-[#C5D3D0] bg-white p-0.5 dark:border-[#2D403D] dark:bg-[#131C1B]"
                    >
                        {(
                            [
                                ['permanent', 'Adult (11–48)'],
                                ['primary', 'Pediatric (51–85)'],
                            ] as const
                        ).map(([tab, label]) => (
                            <button
                                key={tab}
                                type="button"
                                aria-pressed={dentition === tab}
                                onClick={() => setDentition(tab)}
                                className={`min-h-8 touch-manipulation rounded-lg px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none ${
                                    dentition === tab
                                        ? 'bg-[#0F766E] text-white dark:bg-teal-600'
                                        : 'text-[#4E6360] hover:text-[#10201E] dark:text-[#97ACA8] dark:hover:text-[#ECF3F2]'
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                {dentition === 'permanent' ? (
                    <div className="flex flex-col gap-3">
                        <ToothQuadrantRow
                            leftLabel="Upper Arch (Right 18–11 | Left 21–28)"
                            rightQuadrant={PERMANENT_UPPER_RIGHT}
                            leftQuadrant={PERMANENT_UPPER_LEFT}
                            selectedTeeth={current.teeth}
                            onToggle={toggleTooth}
                        />
                        <ToothQuadrantRow
                            leftLabel="Lower Arch (Right 48–41 | Left 31–38)"
                            rightQuadrant={PERMANENT_LOWER_RIGHT}
                            leftQuadrant={PERMANENT_LOWER_LEFT}
                            selectedTeeth={current.teeth}
                            onToggle={toggleTooth}
                        />
                    </div>
                ) : (
                    <div className="flex flex-col gap-3">
                        <ToothQuadrantRow
                            leftLabel="Primary Upper Arch (Right 55–51 | Left 61–65)"
                            rightQuadrant={PRIMARY_UPPER_RIGHT}
                            leftQuadrant={PRIMARY_UPPER_LEFT}
                            selectedTeeth={current.teeth}
                            onToggle={toggleTooth}
                        />
                        <ToothQuadrantRow
                            leftLabel="Primary Lower Arch (Right 85–81 | Left 71–75)"
                            rightQuadrant={PRIMARY_LOWER_RIGHT}
                            leftQuadrant={PRIMARY_LOWER_LEFT}
                            selectedTeeth={current.teeth}
                            onToggle={toggleTooth}
                        />
                    </div>
                )}

                {current.teeth.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs dark:bg-[#131C1B]">
                        <span className="font-medium text-[#10201E] tabular-nums dark:text-[#ECF3F2]">
                            Selected teeth: {current.teeth.join(', ')}
                        </span>
                        <button
                            type="button"
                            onClick={() =>
                                commit({ teeth: [], surfaces: [] })
                            }
                            className="font-medium text-[#0F766E] hover:underline focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:text-teal-400"
                        >
                            Clear Teeth
                        </button>
                    </div>
                )}
            </div>

            <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]">
                    Tooth Surfaces
                </span>

                <div className="flex flex-wrap gap-2">
                    {config.surfaces.map((surface) => {
                        const selected = current.surfaces.includes(surface);
                        const fullName = SURFACE_NAMES[surface] ?? surface;

                        return (
                            <button
                                key={surface}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => toggleSurface(surface)}
                                className={`inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none ${
                                    selected
                                        ? 'border-[#0F766E] bg-[#0F766E] text-white dark:border-teal-400 dark:bg-teal-600'
                                        : 'border-[#C5D3D0] bg-white text-[#10201E] hover:bg-[#EFF5F3] dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]'
                                }`}
                            >
                                <span className="font-semibold">{surface}</span>
                                <span
                                    className={
                                        selected
                                            ? 'text-white/85'
                                            : 'text-[#4E6360] dark:text-[#97ACA8]'
                                    }
                                >
                                    {fullName}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="flex flex-col gap-1.5">
                <label
                    htmlFor="dental-findings"
                    className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                >
                    Chairside Findings
                </label>
                <textarea
                    id="dental-findings"
                    name="dental_findings"
                    rows={2}
                    autoComplete="off"
                    placeholder="Caries class, pre-op blood pressure, anesthesia, post-op advice…"
                    value={current.findings ?? ''}
                    onChange={(event) =>
                        commit({
                            findings:
                                event.target.value.trim() === ''
                                    ? null
                                    : event.target.value,
                        })
                    }
                    className="w-full rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2.5 text-base text-[#10201E] transition-colors placeholder:text-[#738A86] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                />
            </div>
        </div>
    );
}
