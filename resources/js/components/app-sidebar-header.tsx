import { Search } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { OPEN_COMMAND_PALETTE_EVENT } from '@/components/global-command-palette';
import { NotificationBell } from '@/components/notification-bell';
import { TrialStatusBadge } from '@/components/trial-status-badge';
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
        <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-dashed border-border/80 bg-background/85 px-4 backdrop-blur-sm transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12 md:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-2">
                <SidebarTrigger className="-ml-1 shrink-0" />
                <Breadcrumbs breadcrumbs={breadcrumbs} />
            </div>

            {showQuickSearch && (
                <div className="flex shrink-0 items-center gap-2 print:hidden">
                    <TrialStatusBadge />
                    <button
                        type="button"
                        onClick={openPalette}
                        aria-label="Quick search"
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-xs text-muted-foreground shadow-2xs transition-colors outline-none hover:bg-muted/60 hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-8 sm:w-56 sm:justify-between sm:gap-2 sm:px-2.5 md:w-64"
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
