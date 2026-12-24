import { Search } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { OPEN_COMMAND_PALETTE_EVENT } from '@/components/global-command-palette';
import { NotificationBell } from '@/components/notification-bell';
import { SidebarTrigger } from '@/components/ui/sidebar';
import type { BreadcrumbItem as BreadcrumbItemType } from '@/types';

export function AppSidebarHeader({
    breadcrumbs = [],
    showQuickSearch = true,
}: {
    breadcrumbs?: BreadcrumbItemType[];
    showQuickSearch?: boolean;
}) {
    const openPalette = () => {
        window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
    };

    return (
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-dashed border-border/80 bg-background/85 px-6 backdrop-blur-sm transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12 md:px-4">
            <div className="flex items-center gap-2">
                <SidebarTrigger className="-ml-1" />
                <Breadcrumbs breadcrumbs={breadcrumbs} />
            </div>

            {showQuickSearch && (
                <div className="flex items-center gap-2 print:hidden">
                    <button
                        type="button"
                        onClick={openPalette}
                        className="inline-flex h-8 cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 text-xs text-muted-foreground shadow-2xs transition-colors hover:bg-muted/60 hover:text-foreground sm:w-56 md:w-64"
                    >
                        <span className="inline-flex items-center gap-2">
                            <Search aria-hidden="true" className="size-3.5" />
                            <span className="hidden sm:inline">Search…</span>
                        </span>
                        <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline-block">
                            Ctrl K
                        </kbd>
                    </button>
                    <NotificationBell />
                </div>
            )}
        </header>
    );
}
