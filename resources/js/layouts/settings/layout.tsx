import { Link } from '@inertiajs/react';
import type { PropsWithChildren } from 'react';
import Heading from '@/components/heading';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn, toUrl } from '@/lib/utils';
import { edit as editAppearance } from '@/routes/appearance';
import { edit as editOrganization } from '@/routes/organization';
import { edit } from '@/routes/profile';
import { edit as editSecurity } from '@/routes/security';
import { index as modulesIndex } from '@/routes/settings/modules';
import { edit as editNotifications } from '@/routes/settings/notifications';
import { index as teamIndex } from '@/routes/team';
import type { NavItem } from '@/types';

export default function SettingsLayout({ children }: PropsWithChildren) {
    const { isCurrentOrParentUrl } = useCurrentUrl();
    const { organization, permissions } = useWorkspaceOrganization();

    const sidebarNavItems: NavItem[] = [
        {
            title: 'Profile',
            href: edit(),
            icon: null,
        },
        {
            title: 'Security',
            href: editSecurity(),
            icon: null,
        },
        {
            title: 'Appearance',
            href: editAppearance(),
            icon: null,
        },
        ...(organization
            ? [
                  {
                      title: 'Notifications',
                      href: editNotifications(),
                      icon: null,
                  },
              ]
            : []),
        ...(organization && permissions.manageOrganization
            ? [
                  {
                      title: 'Organization',
                      href: editOrganization(),
                      icon: null,
                  },
                  {
                      title: 'Modules & Add-Ons',
                      href: modulesIndex(),
                      icon: null,
                  },
              ]
            : []),
        ...(organization && permissions.manageTeam
            ? [
                  {
                      title: 'Team / Staff',
                      href: teamIndex(),
                      icon: null,
                  },
              ]
            : []),
    ];

    return (
        <div className="px-4 py-6">
            <Heading
                title="Settings"
                description="Manage your profile, security, and workspace settings"
            />

            <div className="flex flex-col lg:flex-row lg:space-x-12">
                <aside className="w-full lg:w-48 lg:shrink-0">
                    <nav
                        className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:space-y-1 lg:gap-0 lg:overflow-visible lg:pb-0"
                        aria-label="Settings"
                    >
                        {sidebarNavItems.map((item, index) => {
                            const isActive = isCurrentOrParentUrl(item.href);

                            return (
                                <Button
                                    key={`${toUrl(item.href)}-${index}`}
                                    size="default"
                                    variant="ghost"
                                    asChild
                                    className={cn(
                                        'h-9 shrink-0 justify-start rounded-lg px-3 text-sm lg:w-full',
                                        isActive
                                            ? 'bg-primary/12 font-semibold text-accent-foreground ring-1 ring-primary/25 ring-inset hover:bg-primary/15 hover:text-accent-foreground dark:bg-primary/18 dark:ring-primary/35'
                                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                                    )}
                                >
                                    <Link
                                        href={item.href}
                                        aria-current={
                                            isActive ? 'page' : undefined
                                        }
                                    >
                                        {item.icon && (
                                            <item.icon className="h-4 w-4" />
                                        )}
                                        {item.title}
                                    </Link>
                                </Button>
                            );
                        })}
                    </nav>
                </aside>

                <Separator className="my-6 lg:hidden" />

                <div className="flex-1 md:max-w-3xl">
                    <section className="max-w-2xl space-y-10">
                        {children}
                    </section>
                </div>
            </div>
        </div>
    );
}
