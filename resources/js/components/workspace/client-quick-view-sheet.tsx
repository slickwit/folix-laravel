import type { MouseEvent } from 'react';
import { toast } from 'sonner';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { ClientQuickViewPanel } from '@/components/workspace/client-quick-view-panel';
import { isTourSampleId } from '@/lib/workflow-sample-data';

export type ClientQuickViewSheetProps = {
    clientId: string | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
};

export function isModifiedClick(event: MouseEvent<Element>): boolean {
    return (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
    );
}

export function shouldInterceptClientPreviewClick(
    event: MouseEvent<Element>,
    clientId: string | null | undefined,
): boolean {
    if (!clientId || isModifiedClick(event)) {
        return false;
    }

    event.preventDefault();

    if (isTourSampleId(clientId)) {
        toast.info(
            'Sample walkthrough row — click Next in the walkthrough to continue.',
        );
        return false;
    }

    return true;
}

export function ClientQuickViewSheet({
    clientId,
    open,
    onOpenChange,
}: ClientQuickViewSheetProps) {
    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
            >
                <ClientQuickViewPanel
                    clientId={clientId}
                    active={open}
                    onCloseParentSheet={() => onOpenChange(false)}
                    onReopenParentSheet={() => onOpenChange(true)}
                />
            </SheetContent>
        </Sheet>
    );
}
