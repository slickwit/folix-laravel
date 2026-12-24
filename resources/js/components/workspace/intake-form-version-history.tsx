import { ChevronDown, ChevronUp, History, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import type { IntakeFormVersionItem } from '@/types';

type IntakeFormVersionHistoryProps = {
    versions: IntakeFormVersionItem[];
    currentVersionNumber: number | null;
};

const FIELD_TYPE_LABELS: Record<string, string> = {
    text: 'Short text',
    tel: 'Phone',
    email: 'Email',
    date: 'Date',
    textarea: 'Long text',
    select: 'Dropdown',
    checkbox: 'Checkbox',
    checkbox_group: 'Checkbox list',
    yes_no: 'Yes / No',
};

export function IntakeFormVersionHistory({
    versions,
    currentVersionNumber,
}: IntakeFormVersionHistoryProps) {
    const [expandedId, setExpandedId] = useState<string | null>(null);

    if (versions.length === 0) {
        return (
            <Card>
                <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                        <History aria-hidden="true" className="size-5" />
                    </span>
                    <p className="text-sm font-medium text-foreground">
                        No published versions yet
                    </p>
                    <p className="max-w-md text-sm text-muted-foreground">
                        Publish this form to create version 1. Every future
                        publish preserves older snapshots and submissions
                        unchanged.
                    </p>
                </CardContent>
            </Card>
        );
    }

    return (
        <div className="flex flex-col gap-3">
            {versions.map((version) => {
                const isExpanded = expandedId === version.id;
                const isCurrent =
                    currentVersionNumber !== null &&
                    version.versionNumber === currentVersionNumber;

                return (
                    <Card
                        key={version.id}
                        className="gap-0 overflow-hidden py-0"
                    >
                        <div className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Badge
                                        variant={isCurrent ? 'info' : 'outline'}
                                        className="tabular-nums"
                                    >
                                        v{version.versionNumber}
                                    </Badge>
                                    {isCurrent && (
                                        <Badge variant="success">Current</Badge>
                                    )}
                                    <span className="truncate text-sm font-semibold text-foreground">
                                        {version.name}
                                    </span>
                                </div>

                                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                                    <span>
                                        Published{' '}
                                        {version.publishedAt ? (
                                            <FormattedTimestamp
                                                iso={version.publishedAt}
                                            />
                                        ) : (
                                            '—'
                                        )}
                                    </span>
                                    <span>
                                        {version.fieldCount}{' '}
                                        {version.fieldCount === 1
                                            ? 'field'
                                            : 'fields'}
                                    </span>
                                    <span>
                                        {version.submissionsCount}{' '}
                                        {version.submissionsCount === 1
                                            ? 'submission'
                                            : 'submissions'}
                                    </span>
                                </div>
                            </div>

                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                    setExpandedId(
                                        isExpanded ? null : version.id,
                                    )
                                }
                                className="shrink-0"
                            >
                                {isExpanded ? (
                                    <ChevronUp aria-hidden="true" />
                                ) : (
                                    <ChevronDown aria-hidden="true" />
                                )}
                                <span>
                                    {isExpanded
                                        ? 'Hide Snapshot'
                                        : 'Inspect Snapshot'}
                                </span>
                            </Button>
                        </div>

                        {isExpanded && (
                            <div className="flex flex-col gap-4 border-t border-dashed bg-muted/30 p-5">
                                {version.definition.sections.map((section) => (
                                    <div
                                        key={section.key}
                                        className="rounded-lg border bg-card p-4"
                                    >
                                        <h4 className="text-sm font-semibold text-foreground">
                                            {section.title}
                                        </h4>
                                        {section.description && (
                                            <p className="mt-0.5 text-xs text-muted-foreground">
                                                {section.description}
                                            </p>
                                        )}
                                        <ul className="mt-3 divide-y divide-dashed">
                                            {section.fields.map((field) => (
                                                <li
                                                    key={field.key}
                                                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0"
                                                >
                                                    <div className="min-w-0">
                                                        <span className="font-medium text-foreground">
                                                            {field.label}
                                                        </span>
                                                        {field.required && (
                                                            <span className="ml-1 text-destructive">
                                                                *
                                                            </span>
                                                        )}
                                                        {field.options &&
                                                            field.options
                                                                .length > 0 && (
                                                                <p className="text-xs text-muted-foreground">
                                                                    Options:{' '}
                                                                    {field.options
                                                                        .map(
                                                                            (
                                                                                opt,
                                                                            ) =>
                                                                                opt.label,
                                                                        )
                                                                        .join(
                                                                            ', ',
                                                                        )}
                                                                </p>
                                                            )}
                                                    </div>
                                                    <Badge variant="outline">
                                                        {FIELD_TYPE_LABELS[
                                                            field.type
                                                        ] ?? field.type}
                                                    </Badge>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}

                                {version.consentConfig && (
                                    <div className="rounded-lg border bg-card p-4">
                                        <div className="mb-2 flex flex-wrap items-center gap-2">
                                            <ShieldCheck
                                                aria-hidden="true"
                                                className="size-4 text-primary"
                                            />
                                            <h4 className="text-sm font-semibold text-foreground">
                                                {version.consentConfig.title}
                                            </h4>
                                            {version.consentConfig
                                                .signatureRequired && (
                                                <Badge variant="info">
                                                    Signature required
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="text-xs leading-relaxed whitespace-pre-line text-muted-foreground">
                                            {version.consentConfig.text}
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}
                    </Card>
                );
            })}
        </div>
    );
}
