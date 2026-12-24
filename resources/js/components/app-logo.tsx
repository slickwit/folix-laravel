import { usePage } from '@inertiajs/react';
import AppLogoIcon from '@/components/app-logo-icon';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';

export default function AppLogo() {
    const { name } = usePage().props;
    const { organization, labels } = useWorkspaceOrganization();
    const displayName = organization?.name ?? name;
    const orgLogoUrl = organization?.logoThumbUrl ?? organization?.logoUrl;
    const showSloganInSidebar =
        Boolean(organization?.displaySettings?.show_slogan_in_sidebar) &&
        Boolean(organization?.slogan?.trim());

    return (
        <>
            <div className="flex aspect-square size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-900 shadow-xs dark:bg-slate-800">
                {orgLogoUrl ? (
                    <img
                        src={orgLogoUrl}
                        alt=""
                        className="size-full bg-white object-contain p-0.5"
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
                        {showSloganInSidebar
                            ? organization.slogan
                            : labels.organization}
                    </span>
                )}
            </div>
        </>
    );
}
