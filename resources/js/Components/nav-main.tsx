import { Link } from '@inertiajs/react';
import {
    SidebarGroup,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuBadge,
    SidebarMenuButton,
    SidebarMenuItem,
} from '@/Components/ui/sidebar';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { cn, toUrl } from '@/lib/utils';
import { dashboard } from '@/routes';
import type { NavGroup, NavItem } from '@/types';

function badgeToneClass(variant: NavItem['badgeVariant']): string {
    switch (variant) {
        case 'danger':
            return 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300';
        case 'warning':
            return 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300';
        default:
            return 'bg-muted text-muted-foreground';
    }
}

export function NavMain({ groups }: { groups: NavGroup[] }) {
    const { currentUrl, isCurrentUrl, isCurrentOrParentUrl } = useCurrentUrl();

    return (
        <div className="flex flex-col gap-2">
            {groups.map((group) => {
                if (group.items.length === 0) {
                    return null;
                }

                return (
                    <SidebarGroup key={group.label} className="px-0 py-1">
                        <SidebarGroupLabel className="px-3 text-[11px] font-semibold tracking-wider text-muted-foreground/75 uppercase">
                            {group.label}
                        </SidebarGroupLabel>
                        <SidebarMenu className="gap-1">
                            {group.items.map((item) => {
                                const targetUrl = toUrl(item.href);
                                const isActive =
                                    targetUrl === dashboard.url()
                                        ? isCurrentUrl(item.href)
                                        : targetUrl.startsWith('/settings/')
                                          ? currentUrl.startsWith('/settings')
                                          : isCurrentOrParentUrl(item.href);
                                const showBadge =
                                    typeof item.badge === 'number' &&
                                    item.badge > 0;

                                return (
                                    <SidebarMenuItem key={item.title}>
                                        <SidebarMenuButton
                                            asChild
                                            isActive={isActive}
                                            tooltip={{ children: item.title }}
                                            className={cn(
                                                'h-10 gap-3 rounded-lg px-3 text-sm font-medium data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground',
                                                showBadge && 'pr-9',
                                            )}
                                        >
                                            <Link href={item.href} prefetch>
                                                {item.icon && <item.icon />}
                                                <span>{item.title}</span>
                                            </Link>
                                        </SidebarMenuButton>

                                        {showBadge && (
                                            <SidebarMenuBadge
                                                className={cn(
                                                    'top-1/2 right-2.5 -translate-y-1/2 rounded-full px-1.5 text-[11px] font-semibold tabular-nums peer-data-[size=default]/menu-button:top-1/2',
                                                    badgeToneClass(
                                                        item.badgeVariant,
                                                    ),
                                                )}
                                            >
                                                {item.badge}
                                            </SidebarMenuBadge>
                                        )}
                                    </SidebarMenuItem>
                                );
                            })}
                        </SidebarMenu>
                    </SidebarGroup>
                );
            })}
        </div>
    );
}
