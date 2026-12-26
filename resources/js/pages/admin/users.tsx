import { Head, router, setLayoutProps } from '@inertiajs/react';
import {
    Building2,
    CheckCircle2,
    Loader2,
    Search,
    ShieldCheck,
    UserCheck,
    Users,
    UserX,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { index as adminIndex } from '@/actions/App/Http/Controllers/Admin/AdminOrganizationController';
import {
    index as adminUsersIndex,
    updateStatus as updateUserStatus,
} from '@/actions/App/Http/Controllers/Admin/AdminUserController';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

type UserOrganizationMembership = {
    id: string;
    name: string;
    slug: string;
    role: string;
};

type AdminUserRow = {
    id: number;
    name: string;
    email: string;
    isSuperAdmin: boolean;
    isActive: boolean;
    isOnline: boolean;
    lastSeenAt: string | null;
    lastSeenHuman: string | null;
    deactivatedAt: string | null;
    mustChangePassword: boolean;
    canToggleStatus: boolean;
    organizations: UserOrganizationMembership[];
};

type OrganizationOption = {
    id: string;
    name: string;
};

type AdminUsersProps = {
    users: {
        data: AdminUserRow[];
        currentPage: number;
        lastPage: number;
        total: number;
        from: number | null;
        to: number | null;
        prevPageUrl: string | null;
        nextPageUrl: string | null;
    };
    stats: {
        total: number;
        online: number;
        active: number;
        deactivated: number;
    };
    organizations: OrganizationOption[];
    filters: {
        search: string;
        organization_id: string;
        role: string;
        status: string;
    };
};

function initialsFor(name: string): string {
    const parts = name
        .trim()
        .split(/\s+/)
        .filter((part) => part.length > 0);

    if (parts.length === 0) {
        return '?';
    }

    if (parts.length === 1) {
        return parts[0].slice(0, 2).toUpperCase();
    }

    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function AdminUsers({
    users,
    stats,
    organizations,
    filters,
}: AdminUsersProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Super Admin',
                    href: adminIndex(),
                },
                {
                    title: 'Users',
                    href: adminUsersIndex(),
                },
            ],
        });
    }, []);

    const [searchInput, setSearchInput] = useState(filters.search);
    const [pendingAction, setPendingAction] = useState<{
        user: AdminUserRow;
        nextActive: boolean;
    } | null>(null);
    const [toggling, setToggling] = useState(false);

    useEffect(() => {
        setSearchInput(filters.search);
    }, [filters.search]);

    const applyFilters = (next: Partial<AdminUsersProps['filters']>) => {
        const merged = {
            search: next.search ?? filters.search,
            organization_id: next.organization_id ?? filters.organization_id,
            role: next.role ?? filters.role,
            status: next.status ?? filters.status,
        };

        const query: Record<string, string> = {};
        if (merged.search.trim() !== '') {
            query.search = merged.search.trim();
        }
        if (merged.organization_id !== '') {
            query.organization_id = merged.organization_id;
        }
        if (merged.role !== '') {
            query.role = merged.role;
        }
        if (merged.status !== '') {
            query.status = merged.status;
        }

        router.get(adminUsersIndex.url(), query, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    useEffect(() => {
        const trimmed = searchInput.trim();
        if (trimmed === filters.search) {
            return;
        }

        const timer = window.setTimeout(() => {
            applyFilters({ search: trimmed });
        }, 300);

        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchInput]);

    const hasActiveFilters =
        filters.search !== '' ||
        filters.organization_id !== '' ||
        filters.role !== '' ||
        filters.status !== '';

    const clearFilters = () => {
        setSearchInput('');
        router.get(
            adminUsersIndex.url(),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    const handleConfirmToggle = () => {
        if (!pendingAction) {
            return;
        }

        setToggling(true);
        router.patch(
            updateUserStatus.url(pendingAction.user.id),
            { is_active: pendingAction.nextActive },
            {
                preserveScroll: true,
                onFinish: () => {
                    setToggling(false);
                    setPendingAction(null);
                },
            },
        );
    };

    const renderOrgBadges = (user: AdminUserRow) => {
        if (user.isSuperAdmin && user.organizations.length === 0) {
            return (
                <Badge variant="info" className="gap-1">
                    <ShieldCheck aria-hidden="true" className="size-3" />
                    Platform Admin
                </Badge>
            );
        }

        if (user.organizations.length === 0) {
            return (
                <span className="text-xs text-muted-foreground">
                    No organization
                </span>
            );
        }

        return (
            <div className="flex flex-col gap-1.5">
                {user.organizations.map((org) => (
                    <div
                        key={`${user.id}-${org.id}`}
                        className="flex flex-wrap items-center gap-1.5"
                    >
                        <Building2
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-muted-foreground"
                        />
                        <span className="text-xs font-medium text-foreground">
                            {org.name}
                        </span>
                        <Badge
                            variant={
                                org.role === 'owner' ? 'info' : 'secondary'
                            }
                            className="capitalize"
                        >
                            {org.role}
                        </Badge>
                    </div>
                ))}
            </div>
        );
    };

    const renderPresence = (user: AdminUserRow) => {
        if (user.isOnline) {
            return (
                <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full bg-emerald-500"
                    />
                    <span>Online</span>
                </div>
            );
        }

        return (
            <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full bg-muted-foreground/40"
                    />
                    <span>Offline</span>
                </div>
                <span className="text-[11px] text-muted-foreground">
                    {user.lastSeenHuman
                        ? `Last seen ${user.lastSeenHuman}`
                        : 'Never signed in'}
                </span>
            </div>
        );
    };

    return (
        <>
            <Head title="Users — Super Admin" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                        <div className="flex items-center gap-2">
                            <Users
                                aria-hidden="true"
                                className="size-5 text-primary"
                            />
                            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                                Users
                            </h1>
                        </div>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            View every account across all organizations, monitor
                            live online presence, and activate or deactivate
                            access.
                        </p>
                    </div>
                </div>

                {/* KPI Strip */}
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                    <Card className="py-4">
                        <CardContent className="px-4 sm:px-5">
                            <p className="text-xs font-medium text-muted-foreground">
                                Total Users
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-foreground tabular-nums">
                                {stats.total}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="py-4">
                        <CardContent className="px-4 sm:px-5">
                            <p className="text-xs font-medium text-muted-foreground">
                                Online Now
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                                {stats.online}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="py-4">
                        <CardContent className="px-4 sm:px-5">
                            <p className="text-xs font-medium text-muted-foreground">
                                Active Accounts
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-foreground tabular-nums">
                                {stats.active}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="py-4">
                        <CardContent className="px-4 sm:px-5">
                            <p className="text-xs font-medium text-muted-foreground">
                                Deactivated
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-red-600 tabular-nums dark:text-red-400">
                                {stats.deactivated}
                            </p>
                        </CardContent>
                    </Card>
                </div>

                {/* Filter Toolbar */}
                <Card className="py-3">
                    <CardContent className="flex flex-col gap-2.5 px-4 lg:flex-row lg:flex-wrap lg:items-center">
                        <div className="relative w-full lg:max-w-xs lg:flex-1">
                            <Search
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                            <Input
                                type="search"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                placeholder="Search name or email…"
                                className="h-9 pl-9"
                                aria-label="Search users"
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center">
                            <Select
                                value={filters.organization_id || 'all'}
                                onValueChange={(val) =>
                                    applyFilters({
                                        organization_id:
                                            val === 'all' ? '' : val,
                                    })
                                }
                            >
                                <SelectTrigger className="h-9 w-full lg:w-[200px]">
                                    <SelectValue placeholder="All Organizations" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All Organizations
                                    </SelectItem>
                                    <SelectItem value="none">
                                        No Organization
                                    </SelectItem>
                                    {organizations.map((org) => (
                                        <SelectItem key={org.id} value={org.id}>
                                            {org.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <Select
                                value={filters.role || 'all'}
                                onValueChange={(val) =>
                                    applyFilters({
                                        role: val === 'all' ? '' : val,
                                    })
                                }
                            >
                                <SelectTrigger className="h-9 w-full lg:w-[160px]">
                                    <SelectValue placeholder="All Roles" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All Roles
                                    </SelectItem>
                                    <SelectItem value="owner">Owner</SelectItem>
                                    <SelectItem value="staff">Staff</SelectItem>
                                    <SelectItem value="super_admin">
                                        Super Admin
                                    </SelectItem>
                                </SelectContent>
                            </Select>

                            <Select
                                value={filters.status || 'all'}
                                onValueChange={(val) =>
                                    applyFilters({
                                        status: val === 'all' ? '' : val,
                                    })
                                }
                            >
                                <SelectTrigger className="h-9 w-full lg:w-[160px]">
                                    <SelectValue placeholder="All Statuses" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All Statuses
                                    </SelectItem>
                                    <SelectItem value="online">
                                        Online Now
                                    </SelectItem>
                                    <SelectItem value="active">
                                        Active
                                    </SelectItem>
                                    <SelectItem value="deactivated">
                                        Deactivated
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {hasActiveFilters && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-9 self-start lg:self-auto"
                                onClick={clearFilters}
                            >
                                <X aria-hidden="true" className="size-3.5" />
                                <span>Clear</span>
                            </Button>
                        )}
                    </CardContent>
                </Card>

                {/* Content */}
                {users.data.length === 0 ? (
                    <Card className="py-0">
                        <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
                            <Users className="size-8 text-muted-foreground" />
                            <p className="text-sm font-medium text-foreground">
                                No matching users found
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Try adjusting your search or filter criteria.
                            </p>
                            {hasActiveFilters && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="mt-2"
                                    onClick={clearFilters}
                                >
                                    Clear Filters
                                </Button>
                            )}
                        </CardContent>
                    </Card>
                ) : (
                    <>
                        {/* Desktop Table */}
                        <Card className="hidden overflow-hidden py-0 md:block">
                            <CardContent className="p-0">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-sm">
                                        <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                            <tr>
                                                <th className="px-4 py-2.5">
                                                    User
                                                </th>
                                                <th className="px-4 py-2.5">
                                                    Organizations &amp; Role
                                                </th>
                                                <th className="px-4 py-2.5">
                                                    Presence
                                                </th>
                                                <th className="px-4 py-2.5">
                                                    Account Status
                                                </th>
                                                <th className="px-4 py-2.5 text-right">
                                                    Actions
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-dashed divide-border/80">
                                            {users.data.map((user) => (
                                                <tr
                                                    key={user.id}
                                                    className={cn(
                                                        'align-middle transition-colors hover:bg-muted/35',
                                                        !user.isActive &&
                                                            'opacity-75',
                                                    )}
                                                >
                                                    <td className="px-4 py-3">
                                                        <div className="flex items-center gap-3">
                                                            <div className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
                                                                {initialsFor(
                                                                    user.name,
                                                                )}
                                                                <span
                                                                    aria-hidden="true"
                                                                    className={cn(
                                                                        'absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-card',
                                                                        user.isOnline
                                                                            ? 'bg-emerald-500'
                                                                            : 'bg-muted-foreground/40',
                                                                    )}
                                                                />
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <span className="font-medium text-foreground">
                                                                        {
                                                                            user.name
                                                                        }
                                                                    </span>
                                                                    {user.isSuperAdmin && (
                                                                        <Badge variant="info">
                                                                            Super
                                                                            Admin
                                                                        </Badge>
                                                                    )}
                                                                    {user.mustChangePassword && (
                                                                        <Badge variant="warning">
                                                                            Temp
                                                                            Password
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                                <p className="truncate text-xs text-muted-foreground">
                                                                    {user.email}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        {renderOrgBadges(user)}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {renderPresence(user)}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {user.isActive ? (
                                                            <Badge variant="success">
                                                                Active
                                                            </Badge>
                                                        ) : (
                                                            <Badge variant="danger">
                                                                Deactivated
                                                            </Badge>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        {user.canToggleStatus ? (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant={
                                                                    user.isActive
                                                                        ? 'outline'
                                                                        : 'default'
                                                                }
                                                                onClick={() =>
                                                                    setPendingAction(
                                                                        {
                                                                            user,
                                                                            nextActive:
                                                                                !user.isActive,
                                                                        },
                                                                    )
                                                                }
                                                            >
                                                                {user.isActive ? (
                                                                    <>
                                                                        <UserX
                                                                            aria-hidden="true"
                                                                            className="size-3.5"
                                                                        />
                                                                        <span>
                                                                            Deactivate
                                                                        </span>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <UserCheck
                                                                            aria-hidden="true"
                                                                            className="size-3.5"
                                                                        />
                                                                        <span>
                                                                            Activate
                                                                        </span>
                                                                    </>
                                                                )}
                                                            </Button>
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">
                                                                Protected
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Mobile Stacked Cards */}
                        <div className="space-y-3 md:hidden">
                            {users.data.map((user) => (
                                <Card
                                    key={user.id}
                                    className={cn(
                                        'py-0',
                                        !user.isActive && 'opacity-80',
                                    )}
                                >
                                    <CardContent className="space-y-3 p-4">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex min-w-0 items-center gap-3">
                                                <div className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
                                                    {initialsFor(user.name)}
                                                    <span
                                                        aria-hidden="true"
                                                        className={cn(
                                                            'absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-card',
                                                            user.isOnline
                                                                ? 'bg-emerald-500'
                                                                : 'bg-muted-foreground/40',
                                                        )}
                                                    />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-semibold text-foreground">
                                                        {user.name}
                                                    </p>
                                                    <p className="truncate text-xs text-muted-foreground">
                                                        {user.email}
                                                    </p>
                                                </div>
                                            </div>
                                            {user.isActive ? (
                                                <Badge
                                                    variant="success"
                                                    className="shrink-0"
                                                >
                                                    Active
                                                </Badge>
                                            ) : (
                                                <Badge
                                                    variant="danger"
                                                    className="shrink-0"
                                                >
                                                    Deactivated
                                                </Badge>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {user.isSuperAdmin && (
                                                <Badge variant="info">
                                                    Super Admin
                                                </Badge>
                                            )}
                                            {user.mustChangePassword && (
                                                <Badge variant="warning">
                                                    Temp Password
                                                </Badge>
                                            )}
                                            {renderPresence(user)}
                                        </div>

                                        <div className="border-t border-dashed border-border/80 pt-2.5">
                                            {renderOrgBadges(user)}
                                        </div>

                                        {user.canToggleStatus ? (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={
                                                    user.isActive
                                                        ? 'outline'
                                                        : 'default'
                                                }
                                                className="w-full"
                                                onClick={() =>
                                                    setPendingAction({
                                                        user,
                                                        nextActive:
                                                            !user.isActive,
                                                    })
                                                }
                                            >
                                                {user.isActive ? (
                                                    <>
                                                        <UserX
                                                            aria-hidden="true"
                                                            className="size-3.5"
                                                        />
                                                        <span>Deactivate</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <UserCheck
                                                            aria-hidden="true"
                                                            className="size-3.5"
                                                        />
                                                        <span>Activate</span>
                                                    </>
                                                )}
                                            </Button>
                                        ) : (
                                            <p className="text-center text-xs text-muted-foreground">
                                                Protected account
                                            </p>
                                        )}
                                    </CardContent>
                                </Card>
                            ))}
                        </div>

                        {/* Pagination */}
                        <div className="flex flex-col items-center justify-between gap-3 text-xs text-muted-foreground sm:flex-row">
                            <span className="tabular-nums">
                                Showing {users.from ?? 0}–{users.to ?? 0} of{' '}
                                {users.total} users
                            </span>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={!users.prevPageUrl}
                                    onClick={() => {
                                        if (users.prevPageUrl) {
                                            router.get(
                                                users.prevPageUrl,
                                                {},
                                                {
                                                    preserveState: true,
                                                    preserveScroll: true,
                                                },
                                            );
                                        }
                                    }}
                                >
                                    Previous
                                </Button>
                                <span className="tabular-nums">
                                    Page {users.currentPage} of {users.lastPage}
                                </span>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={!users.nextPageUrl}
                                    onClick={() => {
                                        if (users.nextPageUrl) {
                                            router.get(
                                                users.nextPageUrl,
                                                {},
                                                {
                                                    preserveState: true,
                                                    preserveScroll: true,
                                                },
                                            );
                                        }
                                    }}
                                >
                                    Next
                                </Button>
                            </div>
                        </div>
                    </>
                )}
            </div>

            <AlertDialog
                open={pendingAction !== null}
                onOpenChange={(open) => {
                    if (!open && !toggling) {
                        setPendingAction(null);
                    }
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {pendingAction?.nextActive
                                ? `Activate ${pendingAction.user.name}?`
                                : `Deactivate ${pendingAction?.user.name}?`}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {pendingAction?.nextActive
                                ? `${pendingAction.user.email} will immediately regain the ability to sign in and access their assigned workspace(s).`
                                : `${pendingAction?.user.email} will be signed out of all active sessions immediately and blocked from signing in until reactivated.`}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={toggling}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={toggling}
                            onClick={(e) => {
                                e.preventDefault();
                                handleConfirmToggle();
                            }}
                        >
                            {toggling ? (
                                <Loader2 className="mr-1.5 size-4 animate-spin" />
                            ) : pendingAction?.nextActive ? (
                                <CheckCircle2 className="mr-1.5 size-4" />
                            ) : (
                                <UserX className="mr-1.5 size-4" />
                            )}
                            {pendingAction?.nextActive
                                ? 'Activate Account'
                                : 'Deactivate Account'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
