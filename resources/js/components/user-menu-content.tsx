import { Link, router } from '@inertiajs/react';
import {
    Compass,
    ListChecks,
    LogOut,
    Settings,
    ShieldCheck,
} from 'lucide-react';
import { index as adminIndex } from '@/actions/App/Http/Controllers/Admin/AdminOrganizationController';
import { index as workflowsIndex } from '@/actions/App/Http/Controllers/Workspace/WorkflowController';
import {
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { UserInfo } from '@/components/user-info';
import { useMobileNavigation } from '@/hooks/use-mobile-navigation';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { dashboard, logout } from '@/routes';
import { edit } from '@/routes/profile';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';
import type { User } from '@/types';

type Props = {
    user: User;
};

export function UserMenuContent({ user }: Props) {
    const cleanup = useMobileNavigation();
    const { organization } = useWorkspaceOrganization();
    const checklistDismissed = useWorkflowTourStore(
        (state) => state.checklistDismissed,
    );
    const checklistCompleted = useWorkflowTourStore(
        (state) => state.checklistCompleted,
    );
    const restoreChecklist = useWorkflowTourStore(
        (state) => state.restoreChecklist,
    );

    const handleLogout = () => {
        cleanup();
        router.flushAll();
    };

    return (
        <>
            <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                    <UserInfo user={user} showEmail={true} />
                </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
                <DropdownMenuItem asChild>
                    <Link
                        className="block w-full cursor-pointer"
                        href={edit()}
                        prefetch
                        onClick={cleanup}
                    >
                        <Settings className="mr-2" />
                        Settings
                    </Link>
                </DropdownMenuItem>
                {organization && (
                    <DropdownMenuItem asChild>
                        <Link
                            className="block w-full cursor-pointer"
                            href={workflowsIndex()}
                            prefetch
                            onClick={cleanup}
                        >
                            <Compass className="mr-2" />
                            Guided Workflows
                        </Link>
                    </DropdownMenuItem>
                )}
                {organization && checklistDismissed && !checklistCompleted && (
                    <DropdownMenuItem
                        className="cursor-pointer"
                        onSelect={() => {
                            restoreChecklist();
                            cleanup();
                            router.visit(dashboard.url());
                        }}
                    >
                        <ListChecks className="mr-2" />
                        Show Setup Checklist
                    </DropdownMenuItem>
                )}
                {user.is_super_admin === true && (
                    <DropdownMenuItem asChild>
                        <Link
                            className="block w-full cursor-pointer"
                            href={adminIndex()}
                            prefetch
                            onClick={cleanup}
                        >
                            <ShieldCheck className="mr-2" />
                            Super Admin
                        </Link>
                    </DropdownMenuItem>
                )}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
                <Link
                    className="block w-full cursor-pointer"
                    href={logout()}
                    as="button"
                    onClick={handleLogout}
                    data-test="logout-button"
                >
                    <LogOut className="mr-2" />
                    Log out
                </Link>
            </DropdownMenuItem>
        </>
    );
}
