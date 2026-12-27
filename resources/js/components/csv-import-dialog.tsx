import { router } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowLeft,
    Download,
    FileSpreadsheet,
    Loader2,
    Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

export type CsvPreviewRow = {
    row_number: number;
    status: 'valid' | 'duplicate' | 'error';
    data: Record<string, string | number | null>;
    message: string | null;
};

export type CsvPreviewPayload = {
    valid_count: number;
    duplicate_count: number;
    error_count: number;
    total_rows: number;
    rows: CsvPreviewRow[];
};

export type CsvPreviewColumn = {
    key: string;
    label: string;
};

type CsvImportDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: string;
    entityLabel: string;
    templateUrl: string;
    previewUrl: string;
    importUrl: string;
    expectedColumns: string[];
    previewColumns: CsvPreviewColumn[];
};

function getCsrfToken(): string {
    if (typeof document === 'undefined') {
        return '';
    }

    const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
}

export function CsvImportDialog({
    open,
    onOpenChange,
    title,
    description,
    entityLabel,
    templateUrl,
    previewUrl,
    importUrl,
    expectedColumns,
    previewColumns,
}: CsvImportDialogProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<CsvPreviewPayload | null>(null);
    const [skipDuplicates, setSkipDuplicates] = useState(true);
    const [isDragging, setIsDragging] = useState(false);
    const [isPreviewing, setIsPreviewing] = useState(false);
    const [isImporting, setIsImporting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const resetState = () => {
        setSelectedFile(null);
        setPreview(null);
        setSkipDuplicates(true);
        setIsDragging(false);
        setIsPreviewing(false);
        setIsImporting(false);
        setErrorMessage(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleOpenChange = (nextOpen: boolean) => {
        if (!nextOpen && isImporting) {
            return;
        }
        if (!nextOpen) {
            resetState();
        }
        onOpenChange(nextOpen);
    };

    const runPreview = async (file: File) => {
        setSelectedFile(file);
        setErrorMessage(null);
        setIsPreviewing(true);

        try {
            const formData = new FormData();
            formData.append('file', file);

            const response = await fetch(previewUrl, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getCsrfToken(),
                },
                body: formData,
            });

            if (!response.ok) {
                const payload = (await response.json().catch(() => null)) as {
                    message?: string;
                    errors?: Record<string, string[]>;
                } | null;
                const firstFieldError = payload?.errors
                    ? Object.values(payload.errors).flat()[0]
                    : null;
                setErrorMessage(
                    firstFieldError ||
                        payload?.message ||
                        'Could not preview this CSV file.',
                );
                setPreview(null);
                return;
            }

            const data = (await response.json()) as CsvPreviewPayload;
            setPreview(data);
        } catch {
            setErrorMessage('Network error while uploading the CSV file.');
            setPreview(null);
        } finally {
            setIsPreviewing(false);
        }
    };

    const handleFileChosen = (files: FileList | null) => {
        const file = files?.[0];
        if (!file) {
            return;
        }
        void runPreview(file);
    };

    const importableCount = preview
        ? preview.valid_count + (skipDuplicates ? 0 : preview.duplicate_count)
        : 0;

    const handleCommitImport = () => {
        if (!selectedFile || !preview || importableCount === 0) {
            return;
        }

        setIsImporting(true);
        setErrorMessage(null);

        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('skip_duplicates', skipDuplicates ? '1' : '0');

        router.post(importUrl, formData, {
            preserveScroll: true,
            forceFormData: true,
            onSuccess: () => {
                resetState();
                onOpenChange(false);
            },
            onError: (errors) => {
                const firstError = Object.values(errors)[0];
                setErrorMessage(
                    typeof firstError === 'string'
                        ? firstError
                        : 'Import failed. Please review your CSV file and try again.',
                );
            },
            onFinish: () => setIsImporting(false),
        });
    };

    return (
        <Sheet open={open} onOpenChange={handleOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-2xl"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <SheetTitle>{title}</SheetTitle>
                    <SheetDescription>{description}</SheetDescription>
                </SheetHeader>

                <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-4">
                    {errorMessage && (
                        <Alert variant="destructive">
                            <AlertCircle className="size-4" />
                            <AlertDescription>{errorMessage}</AlertDescription>
                        </Alert>
                    )}

                    {!preview ? (
                        <div className="space-y-4">
                            <div
                                onDragOver={(event) => {
                                    event.preventDefault();
                                    setIsDragging(true);
                                }}
                                onDragLeave={() => setIsDragging(false)}
                                onDrop={(event) => {
                                    event.preventDefault();
                                    setIsDragging(false);
                                    handleFileChosen(event.dataTransfer.files);
                                }}
                                onClick={() => fileInputRef.current?.click()}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(event) => {
                                    if (
                                        event.key === 'Enter' ||
                                        event.key === ' '
                                    ) {
                                        event.preventDefault();
                                        fileInputRef.current?.click();
                                    }
                                }}
                                className={cn(
                                    'flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
                                    isDragging
                                        ? 'border-primary bg-primary/5'
                                        : 'border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40',
                                )}
                            >
                                {isPreviewing ? (
                                    <Loader2
                                        aria-hidden="true"
                                        className="size-8 animate-spin text-primary"
                                    />
                                ) : (
                                    <Upload
                                        aria-hidden="true"
                                        className="size-8 text-muted-foreground"
                                    />
                                )}
                                <div className="space-y-1">
                                    <p className="text-sm font-medium text-foreground">
                                        {isPreviewing
                                            ? 'Validating CSV file…'
                                            : 'Drop a .csv file here, or click to browse'}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        Max 2 MB · Up to 1,000 rows per upload ·
                                        UTF-8 supported
                                    </p>
                                </div>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".csv,text/csv"
                                    className="sr-only"
                                    onChange={(event) =>
                                        handleFileChosen(event.target.files)
                                    }
                                />
                            </div>

                            <div className="flex flex-col justify-between gap-3 rounded-lg border bg-muted/20 p-3.5 sm:flex-row sm:items-center">
                                <div className="space-y-1">
                                    <p className="text-xs font-medium text-foreground">
                                        Expected columns
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {expectedColumns.map((column) => (
                                            <code
                                                key={column}
                                                className="rounded border bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground"
                                            >
                                                {column}
                                            </code>
                                        ))}
                                    </div>
                                </div>

                                <Button
                                    asChild
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="shrink-0"
                                >
                                    <a href={templateUrl} download>
                                        <Download aria-hidden="true" />
                                        <span>Download Sample CSV</span>
                                    </a>
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Badge
                                        variant="success"
                                        className="tabular-nums"
                                    >
                                        {preview.valid_count} Valid
                                    </Badge>
                                    <Badge
                                        variant="warning"
                                        className="tabular-nums"
                                    >
                                        {preview.duplicate_count} Duplicates
                                    </Badge>
                                    <Badge
                                        variant={
                                            preview.error_count > 0
                                                ? 'danger'
                                                : 'outline'
                                        }
                                        className="tabular-nums"
                                    >
                                        {preview.error_count} Errors
                                    </Badge>
                                    {selectedFile && (
                                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                            <FileSpreadsheet
                                                aria-hidden="true"
                                                className="size-3.5"
                                            />
                                            {selectedFile.name}
                                        </span>
                                    )}
                                </div>

                                {preview.duplicate_count > 0 && (
                                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                                        <Checkbox
                                            checked={skipDuplicates}
                                            onCheckedChange={(checked) =>
                                                setSkipDuplicates(
                                                    checked === true,
                                                )
                                            }
                                        />
                                        <span>Skip duplicate rows</span>
                                    </label>
                                )}
                            </div>

                            <div className="max-h-72 overflow-auto rounded-lg border">
                                <table className="w-full text-left text-xs">
                                    <thead className="sticky top-0 border-b bg-muted/80 font-medium text-muted-foreground backdrop-blur">
                                        <tr>
                                            <th className="px-3 py-2">Row</th>
                                            <th className="px-3 py-2">
                                                Status
                                            </th>
                                            {previewColumns.map((col) => (
                                                <th
                                                    key={col.key}
                                                    className="px-3 py-2"
                                                >
                                                    {col.label}
                                                </th>
                                            ))}
                                            <th className="px-3 py-2">Note</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {preview.rows.map((row) => (
                                            <tr
                                                key={row.row_number}
                                                className={cn(
                                                    row.status === 'error' &&
                                                        'bg-destructive/5',
                                                    row.status ===
                                                        'duplicate' &&
                                                        'bg-amber-500/5',
                                                )}
                                            >
                                                <td className="px-3 py-2 text-muted-foreground tabular-nums">
                                                    #{row.row_number}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap">
                                                    {row.status === 'valid' ? (
                                                        <Badge variant="success">
                                                            Valid
                                                        </Badge>
                                                    ) : row.status ===
                                                      'duplicate' ? (
                                                        <Badge variant="warning">
                                                            Duplicate
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="danger">
                                                            Error
                                                        </Badge>
                                                    )}
                                                </td>
                                                {previewColumns.map((col) => (
                                                    <td
                                                        key={col.key}
                                                        className="max-w-[180px] truncate px-3 py-2 text-foreground"
                                                    >
                                                        {row.data[col.key] !==
                                                            null &&
                                                        row.data[col.key] !==
                                                            undefined &&
                                                        String(
                                                            row.data[col.key],
                                                        ) !== ''
                                                            ? String(
                                                                  row.data[
                                                                      col.key
                                                                  ],
                                                              )
                                                            : '—'}
                                                    </td>
                                                ))}
                                                <td className="px-3 py-2 text-muted-foreground">
                                                    {row.message ?? '—'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {preview.total_rows > preview.rows.length && (
                                <p className="text-xs text-muted-foreground">
                                    Showing the first {preview.rows.length} of{' '}
                                    {preview.total_rows} rows.
                                </p>
                            )}
                        </div>
                    )}
                </div>

                <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:justify-end">
                    {!preview ? (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleOpenChange(false)}
                        >
                            Cancel
                        </Button>
                    ) : (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={resetState}
                                disabled={isImporting}
                            >
                                <ArrowLeft aria-hidden="true" />
                                <span>Choose Different File</span>
                            </Button>

                            <Button
                                type="button"
                                onClick={handleCommitImport}
                                disabled={isImporting || importableCount === 0}
                            >
                                {isImporting && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>
                                    {isImporting
                                        ? 'Importing…'
                                        : `Import ${importableCount} ${entityLabel}`}
                                </span>
                            </Button>
                        </>
                    )}
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}
