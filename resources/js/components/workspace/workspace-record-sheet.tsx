import { type ReactNode, useEffect, useState } from 'react';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ClientQuickViewPanel } from '@/components/workspace/client-quick-view-panel';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';

export type WorkspaceRecordSheetTab = 'details' | 'client';

export type WorkspaceRecordSheetProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    recordKey: string | null;
    initialTab?: WorkspaceRecordSheetTab;
    title: string;
    subtitle?: ReactNode;
    badges?: ReactNode;
    headerExtra?: ReactNode;
    detailsTabLabel: string;
    detailsContent: ReactNode;
    detailsFooter?: ReactNode;
    clientId: string | null;
    clientTabLabel?: string;
    unlinkedClientContent?: ReactNode;
    onReopenSheet?: () => void;
    className?: string;
};

export function WorkspaceRecordSheet({
    open,
    onOpenChange,
    recordKey,
    initialTab = 'details',
    title,
    subtitle,
    badges,
    headerExtra,
    detailsTabLabel,
    detailsContent,
    detailsFooter,
    clientId,
    clientTabLabel,
    unlinkedClientContent,
    onReopenSheet,
    className,
}: WorkspaceRecordSheetProps) {
    const { labels } = useWorkspaceOrganization();
    const [activeTab, setActiveTab] =
        useState<WorkspaceRecordSheetTab>(initialTab);

    useEffect(() => {
        if (open) {
            setActiveTab(initialTab);
        }
    }, [open, recordKey, initialTab]);

    const resolvedClientTabLabel = clientTabLabel ?? `${labels.client} Profile`;

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className={cn(
                    'flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg',
                    className,
                )}
            >
                <SheetHeader className="shrink-0 gap-2.5 border-b border-dashed border-border/80 bg-card px-5 py-4 pr-12 text-left">
                    <div className="flex flex-wrap items-center gap-2">
                        <SheetTitle className="truncate text-lg font-semibold text-foreground">
                            {title}
                        </SheetTitle>
                        {badges}
                    </div>
                    {subtitle ? (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            {subtitle}
                        </div>
                    ) : (
                        <SheetDescription className="sr-only">
                            {title}
                        </SheetDescription>
                    )}
                    {headerExtra}
                    <Tabs
                        value={activeTab}
                        onValueChange={(value) =>
                            setActiveTab(
                                value === 'client' ? 'client' : 'details',
                            )
                        }
                        className="mt-1 w-full"
                    >
                        <TabsList className="grid h-9 w-full grid-cols-2">
                            <TabsTrigger
                                value="details"
                                className="text-xs sm:text-sm"
                            >
                                {detailsTabLabel}
                            </TabsTrigger>
                            <TabsTrigger
                                value="client"
                                className="text-xs sm:text-sm"
                            >
                                {resolvedClientTabLabel}
                            </TabsTrigger>
                        </TabsList>
                    </Tabs>
                </SheetHeader>

                {activeTab === 'details' ? (
                    <>
                        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
                            {detailsContent}
                        </div>
                        {detailsFooter && (
                            <SheetFooter className="shrink-0 flex-row flex-wrap gap-2 border-t border-border/80 bg-card px-5 py-3.5">
                                {detailsFooter}
                            </SheetFooter>
                        )}
                    </>
                ) : clientId ? (
                    <ClientQuickViewPanel
                        embedded
                        active={open && activeTab === 'client'}
                        clientId={clientId}
                        onCloseParentSheet={() => onOpenChange(false)}
                        onReopenParentSheet={onReopenSheet}
                    />
                ) : (
                    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                        {unlinkedClientContent ?? (
                            <p className="rounded-xl border border-dashed py-8 text-center text-xs text-muted-foreground">
                                No {labels.client.toLowerCase()} profile is
                                linked yet.
                            </p>
                        )}
                    </div>
                )}
            </SheetContent>
        </Sheet>
    );
}
