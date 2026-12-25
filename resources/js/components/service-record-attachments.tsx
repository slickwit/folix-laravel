import { router } from '@inertiajs/react';
import {
    Camera,
    ChevronLeft,
    ChevronRight,
    Download,
    FileText,
    Loader2,
    Paperclip,
    Trash2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import {
    destroy as deleteAttachment,
    store as uploadAttachments,
} from '@/actions/App/Http/Controllers/Workspace/ServiceRecordAttachmentController';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import type { ServiceRecordAttachmentItem } from '@/types';

const MAX_ATTACHMENTS = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
];

function formatBytes(bytes: number): string {
    if (bytes < 1024) {
        return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type ServiceRecordAttachmentsProps = {
    serviceRecordId: string;
    attachments: ServiceRecordAttachmentItem[];
    canManage?: boolean;
};

export function ServiceRecordAttachments({
    serviceRecordId,
    attachments,
    canManage = true,
}: ServiceRecordAttachmentsProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);

    const [uploading, setUploading] = useState(false);
    const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
    const [deletingItem, setDeletingItem] =
        useState<ServiceRecordAttachmentItem | null>(null);
    const [deleting, setDeleting] = useState(false);

    const remainingSlots = Math.max(0, MAX_ATTACHMENTS - attachments.length);
    const canUploadMore = canManage && remainingSlots > 0;
    const activeItem =
        lightboxIndex !== null ? (attachments[lightboxIndex] ?? null) : null;

    const handleFilesSelected = (fileList: FileList | null) => {
        if (!fileList || fileList.length === 0) {
            return;
        }

        const files = Array.from(fileList);

        if (files.length > remainingSlots) {
            toast.error(
                `You can upload up to ${remainingSlots} more ${remainingSlots === 1 ? 'file' : 'files'} (max ${MAX_ATTACHMENTS} per record).`,
            );
            return;
        }

        for (const file of files) {
            if (!ALLOWED_MIME_TYPES.includes(file.type)) {
                toast.error(
                    `"${file.name}" is not supported. Use JPG, PNG, WebP, or PDF.`,
                );
                return;
            }
            if (file.size > MAX_FILE_BYTES) {
                toast.error(
                    `"${file.name}" exceeds the 10 MB limit (${formatBytes(file.size)}).`,
                );
                return;
            }
        }

        const formData = new FormData();
        files.forEach((file) => {
            formData.append('files[]', file);
        });

        setUploading(true);
        router.post(uploadAttachments.url(serviceRecordId), formData, {
            preserveScroll: true,
            forceFormData: true,
            onFinish: () => {
                setUploading(false);
                if (fileInputRef.current) {
                    fileInputRef.current.value = '';
                }
                if (cameraInputRef.current) {
                    cameraInputRef.current.value = '';
                }
            },
        });
    };

    const handleConfirmDelete = () => {
        if (!deletingItem) {
            return;
        }
        setDeleting(true);
        router.delete(
            deleteAttachment.url([serviceRecordId, deletingItem.id]),
            {
                preserveScroll: true,
                onSuccess: () => {
                    setDeletingItem(null);
                    setLightboxIndex(null);
                },
                onFinish: () => setDeleting(false),
            },
        );
    };

    const stepLightbox = (delta: number) => {
        if (lightboxIndex === null || attachments.length === 0) {
            return;
        }
        const nextIndex =
            (lightboxIndex + delta + attachments.length) % attachments.length;
        setLightboxIndex(nextIndex);
    };

    return (
        <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Paperclip aria-hidden="true" className="size-3.5" />
                    <span>Photos &amp; PDFs</span>
                    <Badge
                        variant="secondary"
                        className="px-1.5 py-0 text-[10px] tabular-nums"
                    >
                        {attachments.length} / {MAX_ATTACHMENTS}
                    </Badge>
                </div>

                {canUploadMore && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        <input
                            ref={fileInputRef}
                            type="file"
                            multiple
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            className="hidden"
                            onChange={(e) =>
                                handleFilesSelected(e.target.files)
                            }
                        />
                        <input
                            ref={cameraInputRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) =>
                                handleFilesSelected(e.target.files)
                            }
                        />
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            disabled={uploading}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {uploading ? (
                                <Loader2
                                    aria-hidden="true"
                                    className="size-3.5 animate-spin"
                                />
                            ) : (
                                <Paperclip
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                            )}
                            <span>Add Photo / PDF</span>
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs sm:hidden"
                            disabled={uploading}
                            onClick={() => cameraInputRef.current?.click()}
                        >
                            <Camera aria-hidden="true" className="size-3.5" />
                            <span>Take Photo</span>
                        </Button>
                    </div>
                )}
            </div>

            {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {attachments.map((item, index) =>
                        item.isImage ? (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setLightboxIndex(index)}
                                className="group relative size-16 shrink-0 overflow-hidden rounded-lg border bg-muted/40 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                title={item.caption ?? item.fileName}
                            >
                                <img
                                    src={item.thumbUrl}
                                    alt={item.caption ?? item.fileName}
                                    className="size-full object-cover"
                                    loading="lazy"
                                />
                            </button>
                        ) : (
                            <div
                                key={item.id}
                                className="inline-flex max-w-full items-center gap-1.5 rounded-lg border bg-muted/30 px-2.5 py-1.5 text-xs"
                            >
                                <a
                                    href={item.viewUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex min-w-0 items-center gap-1.5 text-foreground hover:underline"
                                >
                                    <FileText
                                        aria-hidden="true"
                                        className="size-3.5 shrink-0 text-muted-foreground"
                                    />
                                    <span className="max-w-36 truncate">
                                        {item.caption ?? item.fileName}
                                    </span>
                                </a>
                                <a
                                    href={item.downloadUrl}
                                    aria-label={`Download ${item.fileName}`}
                                    className="shrink-0 text-muted-foreground hover:text-foreground"
                                >
                                    <Download
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                </a>
                                {canManage && (
                                    <button
                                        type="button"
                                        aria-label={`Delete ${item.fileName}`}
                                        onClick={() => setDeletingItem(item)}
                                        className="shrink-0 text-muted-foreground hover:text-destructive"
                                    >
                                        <Trash2
                                            aria-hidden="true"
                                            className="size-3.5"
                                        />
                                    </button>
                                )}
                            </div>
                        ),
                    )}
                </div>
            )}

            <Dialog
                open={activeItem !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setLightboxIndex(null);
                    }
                }}
            >
                <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] flex-col overflow-hidden sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle className="truncate pr-6">
                            {activeItem?.caption ?? activeItem?.fileName}
                        </DialogTitle>
                        <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <span>{activeItem?.fileName}</span>
                            {activeItem && (
                                <span>{formatBytes(activeItem.size)}</span>
                            )}
                            {activeItem?.uploadedByName && (
                                <span>By {activeItem.uploadedByName}</span>
                            )}
                        </DialogDescription>
                    </DialogHeader>

                    {activeItem && (
                        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-muted/40">
                            {activeItem.isImage ? (
                                <img
                                    src={activeItem.viewUrl}
                                    alt={
                                        activeItem.caption ??
                                        activeItem.fileName
                                    }
                                    className="max-h-[65dvh] w-auto object-contain"
                                />
                            ) : (
                                <div className="p-8 text-center text-sm">
                                    <FileText
                                        aria-hidden="true"
                                        className="mx-auto mb-2 size-8 text-muted-foreground"
                                    />
                                    <a
                                        href={activeItem.viewUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="font-medium text-primary hover:underline"
                                    >
                                        Open PDF in New Tab
                                    </a>
                                </div>
                            )}

                            {attachments.length > 1 && (
                                <>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="icon"
                                        className="absolute left-2 size-8 rounded-full opacity-90"
                                        aria-label="Previous attachment"
                                        onClick={() => stepLightbox(-1)}
                                    >
                                        <ChevronLeft aria-hidden="true" />
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="icon"
                                        className="absolute right-2 size-8 rounded-full opacity-90"
                                        aria-label="Next attachment"
                                        onClick={() => stepLightbox(1)}
                                    >
                                        <ChevronRight aria-hidden="true" />
                                    </Button>
                                </>
                            )}
                        </div>
                    )}

                    {activeItem && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-xs text-muted-foreground tabular-nums">
                                {(lightboxIndex ?? 0) + 1} of{' '}
                                {attachments.length}
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    asChild
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                >
                                    <a href={activeItem.downloadUrl}>
                                        <Download aria-hidden="true" />
                                        <span>Download</span>
                                    </a>
                                </Button>
                                {canManage && (
                                    <Button
                                        type="button"
                                        variant="destructive"
                                        size="sm"
                                        onClick={() =>
                                            setDeletingItem(activeItem)
                                        }
                                    >
                                        <Trash2 aria-hidden="true" />
                                        <span>Delete</span>
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            <AlertDialog
                open={deletingItem !== null}
                onOpenChange={(open) => {
                    if (!open && !deleting) {
                        setDeletingItem(null);
                    }
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete attachment?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently remove{' '}
                            <span className="font-medium text-foreground">
                                {deletingItem?.fileName}
                            </span>{' '}
                            from this record. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deleting}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={deleting}
                            onClick={(e) => {
                                e.preventDefault();
                                handleConfirmDelete();
                            }}
                        >
                            {deleting ? 'Deleting…' : 'Delete'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
