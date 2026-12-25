import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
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
    onChange: (metadata: MetadataMap | null, suggestedTitle?: string) => void;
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
                className={`flex h-8 w-full min-w-0 touch-manipulation items-center justify-center rounded-md border px-0 text-xs font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                    selected
                        ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                        : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'
                }`}
            >
                {tooth}
            </button>
        );
    };

    const gridColsClass =
        rightQuadrant.length === 5 ? 'grid-cols-5' : 'grid-cols-8';

    return (
        <div className="flex w-full min-w-0 flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
                {leftLabel}
            </span>

            <div className="grid w-full min-w-0 grid-cols-1 gap-2 md:grid-cols-2">
                <div className={`grid min-w-0 gap-1 ${gridColsClass}`}>
                    {rightQuadrant.map(renderButton)}
                </div>

                <div className={`grid min-w-0 gap-1 ${gridColsClass}`}>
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
        <div className="flex w-full min-w-0 max-w-full flex-col gap-5 overflow-hidden rounded-lg border bg-muted/30 p-3.5 sm:p-5">
            <div className="flex flex-col gap-1.5">
                <Label htmlFor="dental-procedure">
                    Dental Procedure
                    <span aria-hidden="true" className="text-destructive">
                        *
                    </span>
                </Label>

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
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                    {Object.entries(config.procedures).map(([key, label]) => (
                        <option key={key} value={key}>
                            {label}
                        </option>
                    ))}
                </select>

                {errors['metadata.dental.procedure'] && (
                    <p className="text-xs text-destructive">
                        {errors['metadata.dental.procedure']}
                    </p>
                )}
            </div>

            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <p className="text-sm font-medium text-foreground">
                            FDI Tooth Chart
                        </p>
                        <p className="text-xs text-muted-foreground">
                            Tap treated teeth (optional for full-mouth visits)
                        </p>
                    </div>

                    <div
                        role="group"
                        aria-label="Dentition chart type"
                        className="inline-flex max-w-full flex-wrap rounded-md border bg-muted p-0.5"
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
                                className={`min-h-8 touch-manipulation rounded-sm px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                                    dentition === tab
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground'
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
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-xs">
                        <span className="font-medium text-foreground tabular-nums">
                            Selected teeth: {current.teeth.join(', ')}
                        </span>
                        <Button
                            type="button"
                            variant="link"
                            size="sm"
                            onClick={() => commit({ teeth: [], surfaces: [] })}
                            className="h-auto p-0 text-xs"
                        >
                            Clear Teeth
                        </Button>
                    </div>
                )}
            </div>

            <div className="flex min-w-0 max-w-full flex-col gap-2">
                <span className="text-sm font-medium text-foreground">
                    Tooth Surfaces
                </span>

                <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
                    {config.surfaces.map((surface) => {
                        const selected = current.surfaces.includes(surface);
                        const fullName = SURFACE_NAMES[surface] ?? surface;

                        return (
                            <button
                                key={surface}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => toggleSurface(surface)}
                                className={`inline-flex min-h-9 touch-manipulation items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                                    selected
                                        ? 'border-primary bg-primary text-primary-foreground'
                                        : 'border-input bg-background text-foreground hover:bg-accent'
                                }`}
                            >
                                <span className="font-semibold">{surface}</span>
                                <span
                                    className={
                                        selected
                                            ? 'text-primary-foreground/80'
                                            : 'text-muted-foreground'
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
                <Label htmlFor="dental-findings">Chairside Findings</Label>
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
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
            </div>
        </div>
    );
}
