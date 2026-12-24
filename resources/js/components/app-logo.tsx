import { usePage } from '@inertiajs/react';
import AppLogoIcon from '@/components/app-logo-icon';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';

export default function AppLogo() {
    const { name } = usePage().props;
    const { organization, labels } = useWorkspaceOrganization();
    const displayName = organization?.name ?? name;

    return (
        <>
            <div className="flex aspect-square size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-900 shadow-xs dark:bg-slate-800">
                {organization?.logoUrl ? (
                    <img
                        src={organization.logoUrl}
                        alt=""
                        className="size-full object-cover"
                    />
                ) : (
                    <AppLogoIcon className="size-5" aria-hidden="true" />
                )}
            </div>
            <div className="ml-1 grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold text-foreground">
                    {displayName}
                </span>
                {organization && (
                    <span className="truncate text-xs text-muted-foreground">
                        {labels.organization}
                    </span>
                )}
            </div>
        </>
    );
}
