import { usePage } from '@inertiajs/react';
import AppLogoIcon from '@/Components/app-logo-icon';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';

export default function AppLogo() {
    const { name } = usePage().props;
    const { organization, labels } = useWorkspaceOrganization();
    const displayName = organization?.name ?? name;

    return (
        <>
            <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
                <AppLogoIcon className="size-5 fill-current text-white dark:text-black" />
            </div>
            <div className="ml-1 grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">{displayName}</span>
                {organization && (
                    <span className="truncate text-xs text-muted-foreground">
                        {labels.organization}
                    </span>
                )}
            </div>
        </>
    );
}
