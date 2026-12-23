import { router, useForm } from '@inertiajs/react';
import {
    Download,
    ExternalLink,
    FileText,
    Image as ImageIcon,
    Loader2,
    Trash2,
    Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
    destroy as destroyAttachment,
    store as storeAttachment,
} from '@/actions/App/Http/Controllers/Workspace/ClientAttachmentController';
import InputError from '@/components/input-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import type { ClientAttachmentItem } from '@/types';

type ClientAttachmentsCardProps = {
    clientId: string;
    attachments: ClientAttachmentItem[];
};

function formatFileSize(bytes: number): string {
    if (bytes < 1024) {
        return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ClientAttachmentsCard({
    clientId,
    attachments,
}: ClientAttachmentsCardProps) {
    const { permissions } = useWorkspaceOrganization();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [deleteTarget, setDeleteTarget] =
        useState<ClientAttachmentItem | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const { data, setData, post, processing, errors, reset, clearErrors } =
        useForm<{
            file: File | null;
            label: string;
        }>({
            file: null,
            label: '',
        });

    const handleUpload = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        clearErrors();

        post(storeAttachment.url(clientId), {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                reset();
                if (fileInputRef.current) {
                    fileInputRef.current.value = '';
                }
            },
        });
    };

    const confirmDelete = () => {
        if (!deleteTarget) {
            return;
        }

        setIsDeleting(true);
        router.delete(destroyAttachment.url([clientId, deleteTarget.id]), {
            preserveScroll: true,
            onFinish: () => {
                setIsDeleting(false);
                setDeleteTarget(null);
            },
        });
    };

    return (
        <>
            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">
                        Documents / Attachments ({attachments.length})
                    </CardTitle>
                    <CardDescription>
                        Private JPG, PNG, WebP, or PDF files (max 10 MB). Served
                        only to authenticated workspace members.
                    </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5">
                    <form
                        onSubmit={handleUpload}
                        className="flex flex-col gap-3 rounded-xl border border-dashed bg-muted/30 p-3.5 sm:flex-row sm:items-end"
                    >
                        <div className="grid flex-1 gap-1.5">
                            <Label
                                htmlFor="attachment-file"
                                className="text-xs"
                            >
                                File
                            </Label>
                            <Input
                                ref={fileInputRef}
                                id="attachment-file"
                                type="file"
                                accept=".jpg,.jpeg,.png,.webp,.pdf"
                                onChange={(event) =>
                                    setData(
                                        'file',
                                        event.target.files?.[0] ?? null,
                                    )
                                }
                                required
                                className="cursor-pointer bg-background"
                            />
                            <InputError message={errors.file} />
                        </div>

                        <div className="grid flex-1 gap-1.5">
                            <Label
                                htmlFor="attachment-label"
                                className="text-xs"
                            >
                                Label (optional)
                            </Label>
                            <Input
                                id="attachment-label"
                                value={data.label}
                                onChange={(event) =>
                                    setData('label', event.target.value)
                                }
                                placeholder="e.g. Lab result, ID copy, Referral"
                                maxLength={120}
                                className="bg-background"
                            />
                            <InputError message={errors.label} />
                        </div>

                        <Button
                            type="submit"
                            disabled={processing || data.file === null}
                            className="shrink-0"
                        >
                            {processing ? (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            ) : (
                                <Upload aria-hidden="true" />
                            )}
                            <span>Upload</span>
                        </Button>
                    </form>

                    {attachments.length === 0 ? (
                        <p className="py-4 text-center text-sm text-muted-foreground">
                            No documents or attachments uploaded yet.
                        </p>
                    ) : (
                        <ul className="divide-y divide-dashed divide-border/80">
                            {attachments.map((item) => (
                                <li
                                    key={item.id}
                                    className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                >
                                    <div className="flex min-w-0 items-start gap-3">
                                        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-status-info text-status-info-foreground">
                                            {item.isImage ? (
                                                <ImageIcon
                                                    aria-hidden="true"
                                                    className="size-4"
                                                />
                                            ) : (
                                                <FileText
                                                    aria-hidden="true"
                                                    className="size-4"
                                                />
                                            )}
                                        </span>

                                        <div className="min-w-0 space-y-0.5">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="truncate text-sm font-medium text-foreground">
                                                    {item.name}
                                                </span>
                                                <Badge variant="outline">
                                                    {item.isImage
                                                        ? 'Image'
                                                        : 'PDF'}
                                                </Badge>
                                            </div>
                                            <p className="truncate text-xs text-muted-foreground tabular-nums">
                                                {item.fileName} ·{' '}
                                                {formatFileSize(item.size)}
                                                {item.createdAt && (
                                                    <>
                                                        {' · '}
                                                        <FormattedTimestamp
                                                            iso={item.createdAt}
                                                        />
                                                    </>
                                                )}
                                                {item.uploadedByName &&
                                                    ` · ${item.uploadedByName}`}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                        >
                                            <a
                                                href={item.viewUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                <ExternalLink aria-hidden="true" />
                                                <span>View</span>
                                            </a>
                                        </Button>

                                        <Button
                                            asChild
                                            variant="ghost"
                                            size="sm"
                                        >
                                            <a href={item.downloadUrl}>
                                                <Download aria-hidden="true" />
                                                <span>Download</span>
                                            </a>
                                        </Button>

                                        {permissions.deleteAttachments && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() =>
                                                    setDeleteTarget(item)
                                                }
                                            >
                                                <Trash2 aria-hidden="true" />
                                                <span>Delete</span>
                                            </Button>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </CardContent>
            </Card>

            <Dialog
                open={deleteTarget !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setDeleteTarget(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Delete {deleteTarget?.name}?</DialogTitle>
                        <DialogDescription>
                            This permanently removes the private file from
                            storage. This action cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDeleteTarget(null)}
                            disabled={isDeleting}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={confirmDelete}
                            disabled={isDeleting}
                        >
                            {isDeleting ? 'Deleting…' : 'Delete Attachment'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
