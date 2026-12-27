import { zodResolver } from '@hookform/resolvers/zod';
import { Head, router, setLayoutProps } from '@inertiajs/react';
import {
    Building2,
    Check,
    Copy,
    Eye,
    KeyRound,
    Loader2,
    MoreHorizontal,
    PackageCheck,
    Plus,
    RefreshCw,
    ShieldCheck,
    SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
    index as adminIndex,
    resendCredentials,
    store as storeOrganization,
    updateEntitlements,
    updateSubscription,
} from '@/actions/App/Http/Controllers/Admin/AdminOrganizationController';
import { start as startImpersonation } from '@/actions/App/Http/Controllers/ImpersonationController';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';

type AdminOrganizationMember = {
    id: number;
    name: string;
    email: string;
    role: string;
    isActive?: boolean;
};

type AddonModuleOption = {
    key: string;
    name: string;
    tagline: string;
    availability: 'available' | 'coming_soon';
    requires: string[];
};

type AdminOrganizationRow = {
    id: string;
    name: string;
    slug: string;
    logoThumbUrl?: string | null;
    presetKey: string | null;
    isOnboarded: boolean;
    onboardedAt: string | null;
    planTier: string;
    subscriptionStatus: string;
    effectiveStatus: string;
    trialDurationDays: number;
    trialStartedAt: string | null;
    trialEndsAt: string | null;
    trialEndsDate: string | null;
    subscriptionEndsAt: string | null;
    subscriptionEndsDate: string | null;
    trialDaysRemaining: number | null;
    owner: {
        id: number;
        name: string;
        email: string;
        mustChangePassword: boolean;
    } | null;
    members?: AdminOrganizationMember[];
    canResendCredentials: boolean;
    entitledModules?: string[];
    activeModules?: string[];
    createdAt: string | null;
};

type ProvisionedCredentials = {
    organizationName: string;
    ownerName: string;
    ownerEmail: string;
    temporaryPassword: string;
    loginUrl: string;
    trialDurationDays: number;
};

type AdminIndexProps = {
    organizations: {
        data: AdminOrganizationRow[];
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
        trialing: number;
        active: number;
        pendingOrExpired: number;
    };
    provisionedCredentials: ProvisionedCredentials | null;
    addonModules?: AddonModuleOption[];
};

const provisionSchema = z.object({
    organization_name: z
        .string()
        .trim()
        .min(1, 'Organization name is required.')
        .max(255),
    owner_name: z.string().trim().max(255),
    owner_email: z
        .string()
        .trim()
        .min(1, 'Owner email is required.')
        .email('Enter a valid email address.'),
    trial_duration_days: z
        .string()
        .trim()
        .refine((val) => {
            const num = Number(val);
            return Number.isInteger(num) && num >= 7 && num <= 365;
        }, 'Enter a whole number between 7 and 365 days.'),
});

type ProvisionFormValues = z.infer<typeof provisionSchema>;

const subscriptionSchema = z.object({
    plan_tier: z.enum(['free_trial', 'standard', 'pilot']),
    subscription_status: z.enum([
        'pending_trial',
        'trialing',
        'active',
        'expired',
        'suspended',
    ]),
    trial_ends_at: z.string(),
    subscription_ends_at: z.string(),
});

type SubscriptionFormValues = z.infer<typeof subscriptionSchema>;

function addDaysToDateString(base: string, days: number): string {
    const start = base ? new Date(`${base}T00:00:00`) : new Date();
    const safeStart = Number.isNaN(start.getTime()) ? new Date() : start;
    const baseTime =
        safeStart.getTime() < Date.now() ? Date.now() : safeStart.getTime();
    const next = new Date(baseTime + days * 86_400_000);
    const pad = (n: number) => String(n).padStart(2, '0');

    return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

function planLabel(tier: string): string {
    switch (tier) {
        case 'pilot':
            return 'Pilot';
        case 'standard':
            return 'Standard';
        default:
            return 'Free Trial';
    }
}

function subscriptionBadge(row: AdminOrganizationRow): {
    label: string;
    variant: 'success' | 'warning' | 'danger' | 'info' | 'outline';
} {
    switch (row.effectiveStatus) {
        case 'active':
            return { label: 'Active', variant: 'success' };
        case 'trialing':
            return {
                label:
                    row.trialDaysRemaining !== null
                        ? `Trialing (${row.trialDaysRemaining}d left)`
                        : 'Trialing',
                variant: 'info',
            };
        case 'pending_trial':
            return { label: 'Pending Trial', variant: 'warning' };
        case 'suspended':
            return { label: 'Suspended', variant: 'danger' };
        default:
            return { label: 'Expired', variant: 'danger' };
    }
}

export default function AdminIndex({
    organizations,
    stats,
    provisionedCredentials,
    addonModules = [],
}: AdminIndexProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Super Admin',
                    href: adminIndex(),
                },
            ],
        });
    }, []);

    const [provisionOpen, setProvisionOpen] = useState(false);
    const [processingProvision, setProcessingProvision] = useState(false);
    const [credentialsOpen, setCredentialsOpen] = useState(
        Boolean(provisionedCredentials),
    );
    const [latestCredentials, setLatestCredentials] =
        useState<ProvisionedCredentials | null>(provisionedCredentials);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [managingOrg, setManagingOrg] = useState<AdminOrganizationRow | null>(
        null,
    );
    const [viewAsOrg, setViewAsOrg] = useState<AdminOrganizationRow | null>(
        null,
    );
    const [impersonatingUserId, setImpersonatingUserId] = useState<
        number | null
    >(null);
    const [processingSub, setProcessingSub] = useState(false);
    const [resendingOrgId, setResendingOrgId] = useState<string | null>(null);
    const [entitlementsOrg, setEntitlementsOrg] =
        useState<AdminOrganizationRow | null>(null);
    const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
    const [savingEntitlements, setSavingEntitlements] = useState(false);

    const openManageEntitlements = (org: AdminOrganizationRow) => {
        setEntitlementsOrg(org);
        setSelectedAddons(org.entitledModules ?? []);
    };

    const toggleAddonSelection = (key: string, checked: boolean) => {
        setSelectedAddons((current) => {
            if (checked) {
                return current.includes(key) ? current : [...current, key];
            }
            return current.filter((item) => item !== key);
        });
    };

    const handleSaveEntitlements = () => {
        if (!entitlementsOrg) {
            return;
        }
        setSavingEntitlements(true);
        router.patch(
            updateEntitlements.url(entitlementsOrg.id),
            { entitled_modules: selectedAddons },
            {
                preserveScroll: true,
                onSuccess: () => setEntitlementsOrg(null),
                onFinish: () => setSavingEntitlements(false),
            },
        );
    };

    useEffect(() => {
        if (provisionedCredentials) {
            setLatestCredentials(provisionedCredentials);
            setCredentialsOpen(true);
        }
    }, [provisionedCredentials]);

    const provisionForm = useForm<ProvisionFormValues>({
        resolver: zodResolver(provisionSchema),
        defaultValues: {
            organization_name: '',
            owner_name: '',
            owner_email: '',
            trial_duration_days: '30',
        },
    });

    const subscriptionForm = useForm<SubscriptionFormValues>({
        resolver: zodResolver(subscriptionSchema),
        defaultValues: {
            plan_tier: 'free_trial',
            subscription_status: 'pending_trial',
            trial_ends_at: '',
            subscription_ends_at: '',
        },
    });

    const copyText = async (key: string, text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedKey(key);
            window.setTimeout(() => {
                setCopiedKey((current) => (current === key ? null : current));
            }, 2000);
        } catch {
            // Clipboard unavailable in restricted contexts.
        }
    };

    const handleProvisionSubmit = (values: ProvisionFormValues) => {
        setProcessingProvision(true);

        router.post(
            storeOrganization.url(),
            {
                organization_name: values.organization_name,
                owner_name: values.owner_name,
                owner_email: values.owner_email,
                trial_duration_days: Number(values.trial_duration_days),
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    provisionForm.reset();
                    setProvisionOpen(false);
                },
                onError: (errors: Record<string, string>) => {
                    applyInertiaFormErrors(errors, provisionForm.setError);
                },
                onFinish: () => setProcessingProvision(false),
            },
        );
    };

    const handleStartViewAs = (org: AdminOrganizationRow, userId: number) => {
        if (impersonatingUserId !== null) {
            return;
        }

        setImpersonatingUserId(userId);
        router.post(
            startImpersonation.url(org.id),
            { user_id: userId },
            {
                onFinish: () => setImpersonatingUserId(null),
            },
        );
    };

    const openManageSubscription = (org: AdminOrganizationRow) => {
        setManagingOrg(org);
        subscriptionForm.reset({
            plan_tier:
                org.planTier === 'pilot' || org.planTier === 'standard'
                    ? org.planTier
                    : 'free_trial',
            subscription_status:
                org.subscriptionStatus === 'pending_trial' ||
                org.subscriptionStatus === 'trialing' ||
                org.subscriptionStatus === 'active' ||
                org.subscriptionStatus === 'expired' ||
                org.subscriptionStatus === 'suspended'
                    ? org.subscriptionStatus
                    : 'pending_trial',
            trial_ends_at: org.trialEndsDate ?? '',
            subscription_ends_at: org.subscriptionEndsDate ?? '',
        });
    };

    const handleSubscriptionSubmit = (values: SubscriptionFormValues) => {
        if (!managingOrg) {
            return;
        }

        setProcessingSub(true);
        router.patch(updateSubscription.url(managingOrg.id), values, {
            preserveScroll: true,
            onSuccess: () => setManagingOrg(null),
            onError: (errors: Record<string, string>) => {
                applyInertiaFormErrors(errors, subscriptionForm.setError);
            },
            onFinish: () => setProcessingSub(false),
        });
    };

    const handleResendCredentials = (org: AdminOrganizationRow) => {
        setResendingOrgId(org.id);
        router.post(
            resendCredentials.url(org.id),
            {},
            {
                preserveScroll: true,
                onFinish: () => setResendingOrgId(null),
            },
        );
    };

    const fullLoginMessage = latestCredentials
        ? `Your Folix workspace "${latestCredentials.organizationName}" is ready!\n\nLogin URL: ${latestCredentials.loginUrl}\nEmail: ${latestCredentials.ownerEmail}\nTemporary Password: ${latestCredentials.temporaryPassword}\n\nYour ${latestCredentials.trialDurationDays}-day free trial starts when you click Start inside setup. Please change your password after signing in.`
        : '';

    return (
        <>
            <Head title="Super Admin" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <div className="flex items-center gap-2">
                            <ShieldCheck
                                aria-hidden="true"
                                className="size-5 text-primary"
                            />
                            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                                Super Admin
                            </h1>
                        </div>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Provision client workspaces, issue temporary owner
                            credentials, and manage trial/subscription access.
                        </p>
                    </div>

                    <Button
                        type="button"
                        onClick={() => {
                            provisionForm.reset();
                            setProvisionOpen(true);
                        }}
                    >
                        <Plus aria-hidden="true" />
                        <span>Provision Organization</span>
                    </Button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Card className="py-4">
                        <CardContent className="px-5">
                            <p className="text-xs font-medium text-muted-foreground">
                                Total Organizations
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-foreground tabular-nums">
                                {stats.total}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="py-4">
                        <CardContent className="px-5">
                            <p className="text-xs font-medium text-muted-foreground">
                                Trialing
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-sky-600 tabular-nums dark:text-sky-400">
                                {stats.trialing}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="py-4">
                        <CardContent className="px-5">
                            <p className="text-xs font-medium text-muted-foreground">
                                Active (Paid / Pilot)
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                                {stats.active}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="py-4">
                        <CardContent className="px-5">
                            <p className="text-xs font-medium text-muted-foreground">
                                Pending / Expired
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                                {stats.pendingOrExpired}
                            </p>
                        </CardContent>
                    </Card>
                </div>

                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {organizations.data.length === 0 ? (
                            <div className="flex flex-col items-center gap-2 py-14 text-center">
                                <Building2 className="size-8 text-muted-foreground" />
                                <p className="text-sm font-medium text-foreground">
                                    No organizations yet
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    Provision your first client workspace to
                                    generate owner credentials.
                                </p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-2.5">
                                                Organization
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Preset
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Setup
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Subscription
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Owner
                                            </th>
                                            <th className="px-4 py-2.5 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {organizations.data.map((org) => {
                                            const badge =
                                                subscriptionBadge(org);
                                            const expirySubtitle =
                                                org.effectiveStatus ===
                                                    'trialing' &&
                                                org.trialEndsDate
                                                    ? `Ends ${org.trialEndsDate}`
                                                    : org.subscriptionEndsDate
                                                      ? `Ends ${org.subscriptionEndsDate}`
                                                      : null;

                                            return (
                                                <tr
                                                    key={org.id}
                                                    className="align-middle"
                                                >
                                                    <td className="px-4 py-3">
                                                        <div className="flex items-center gap-3">
                                                            <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/40">
                                                                {org.logoThumbUrl ? (
                                                                    <img
                                                                        src={
                                                                            org.logoThumbUrl
                                                                        }
                                                                        alt=""
                                                                        className="size-full bg-white object-contain p-0.5"
                                                                    />
                                                                ) : (
                                                                    <Building2 className="size-4 text-muted-foreground" />
                                                                )}
                                                            </div>
                                                            <div className="flex flex-col gap-0.5">
                                                                <span className="font-medium text-foreground">
                                                                    {org.name}
                                                                </span>
                                                                <span className="text-xs text-muted-foreground">
                                                                    {org.slug}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {org.presetKey ? (
                                                            <Badge
                                                                variant="outline"
                                                                className="capitalize"
                                                            >
                                                                {org.presetKey}
                                                            </Badge>
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">
                                                                Not set
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {org.isOnboarded ? (
                                                            <Badge variant="success">
                                                                Onboarded
                                                            </Badge>
                                                        ) : (
                                                            <Badge variant="warning">
                                                                Pending Setup
                                                            </Badge>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        <div className="flex flex-col items-start gap-1">
                                                            <div className="flex items-center gap-1.5">
                                                                <Badge
                                                                    variant={
                                                                        badge.variant
                                                                    }
                                                                >
                                                                    {
                                                                        badge.label
                                                                    }
                                                                </Badge>
                                                                <span className="text-xs text-muted-foreground">
                                                                    {planLabel(
                                                                        org.planTier,
                                                                    )}
                                                                </span>
                                                            </div>
                                                            {expirySubtitle && (
                                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                                    {
                                                                        expirySubtitle
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        {org.owner ? (
                                                            <div className="flex flex-col gap-0.5">
                                                                <span className="font-medium text-foreground">
                                                                    {
                                                                        org
                                                                            .owner
                                                                            .name
                                                                    }
                                                                </span>
                                                                <span className="text-xs text-muted-foreground">
                                                                    {
                                                                        org
                                                                            .owner
                                                                            .email
                                                                    }
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">
                                                                No owner
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        <DropdownMenu>
                                                            <DropdownMenuTrigger
                                                                asChild
                                                            >
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    aria-label={`Actions for ${org.name}`}
                                                                >
                                                                    {resendingOrgId ===
                                                                    org.id ? (
                                                                        <Loader2 className="size-4 animate-spin" />
                                                                    ) : (
                                                                        <MoreHorizontal className="size-4" />
                                                                    )}
                                                                </Button>
                                                            </DropdownMenuTrigger>
                                                            <DropdownMenuContent align="end">
                                                                <DropdownMenuItem
                                                                    disabled={
                                                                        (org
                                                                            .members
                                                                            ?.length ??
                                                                            0) ===
                                                                        0
                                                                    }
                                                                    onClick={() =>
                                                                        setViewAsOrg(
                                                                            org,
                                                                        )
                                                                    }
                                                                >
                                                                    <Eye className="mr-2 size-4" />
                                                                    View As User
                                                                </DropdownMenuItem>
                                                                <DropdownMenuItem
                                                                    onClick={() =>
                                                                        openManageSubscription(
                                                                            org,
                                                                        )
                                                                    }
                                                                >
                                                                    <SlidersHorizontal className="mr-2 size-4" />
                                                                    Manage
                                                                    Subscription
                                                                </DropdownMenuItem>
                                                                {addonModules.length >
                                                                    0 && (
                                                                    <DropdownMenuItem
                                                                        onClick={() =>
                                                                            openManageEntitlements(
                                                                                org,
                                                                            )
                                                                        }
                                                                    >
                                                                        <PackageCheck className="mr-2 size-4" />
                                                                        Pro
                                                                        Module
                                                                        Entitlements
                                                                    </DropdownMenuItem>
                                                                )}
                                                                {org.canResendCredentials && (
                                                                    <DropdownMenuItem
                                                                        onClick={() =>
                                                                            handleResendCredentials(
                                                                                org,
                                                                            )
                                                                        }
                                                                    >
                                                                        <RefreshCw className="mr-2 size-4" />
                                                                        Resend
                                                                        Credentials
                                                                    </DropdownMenuItem>
                                                                )}
                                                            </DropdownMenuContent>
                                                        </DropdownMenu>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {organizations.lastPage > 1 && (
                            <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
                                <span className="tabular-nums">
                                    Showing {organizations.from ?? 0}–
                                    {organizations.to ?? 0} of{' '}
                                    {organizations.total}
                                </span>
                                <div className="flex items-center gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={!organizations.prevPageUrl}
                                        onClick={() => {
                                            if (organizations.prevPageUrl) {
                                                router.visit(
                                                    organizations.prevPageUrl,
                                                    { preserveScroll: true },
                                                );
                                            }
                                        }}
                                    >
                                        Previous
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={!organizations.nextPageUrl}
                                        onClick={() => {
                                            if (organizations.nextPageUrl) {
                                                router.visit(
                                                    organizations.nextPageUrl,
                                                    { preserveScroll: true },
                                                );
                                            }
                                        }}
                                    >
                                        Next
                                    </Button>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Provision Organization Sheet */}
            <Sheet open={provisionOpen} onOpenChange={setProvisionOpen}>
                <SheetContent
                    side="right"
                    className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
                >
                    <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                        <SheetTitle>Provision New Organization</SheetTitle>
                        <SheetDescription>
                            Create the workspace and owner account with a
                            temporary password emailed to them. Their free trial
                            starts when they click Start inside{' '}
                            <strong>/setup</strong>.
                        </SheetDescription>
                    </SheetHeader>

                    <Form {...provisionForm}>
                        <form
                            onSubmit={provisionForm.handleSubmit(
                                handleProvisionSubmit,
                            )}
                            noValidate
                            className="flex min-h-0 flex-1 flex-col overflow-hidden"
                        >
                            <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
                                <FormField
                                    control={provisionForm.control}
                                    name="organization_name"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Organization Name
                                                <span
                                                    aria-hidden="true"
                                                    className="text-destructive"
                                                >
                                                    *
                                                </span>
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    autoComplete="off"
                                                    placeholder="Smile Craft Dental Clinic"
                                                    className="h-10"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={provisionForm.control}
                                    name="owner_name"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Owner Name (optional)
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    autoComplete="off"
                                                    placeholder="Dr. Maria Santos"
                                                    className="h-10"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={provisionForm.control}
                                    name="owner_email"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Owner Email
                                                <span
                                                    aria-hidden="true"
                                                    className="text-destructive"
                                                >
                                                    *
                                                </span>
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="email"
                                                    inputMode="email"
                                                    autoComplete="off"
                                                    placeholder="owner@clinic.com"
                                                    className="h-10"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={provisionForm.control}
                                    name="trial_duration_days"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Free Trial Length (days)
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="number"
                                                    min={7}
                                                    max={365}
                                                    className="h-10 tabular-nums"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>

                            <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:justify-end">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setProvisionOpen(false)}
                                    disabled={processingProvision}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={processingProvision}
                                >
                                    {processingProvision && (
                                        <Loader2
                                            aria-hidden="true"
                                            className="animate-spin"
                                        />
                                    )}
                                    <span>
                                        {processingProvision
                                            ? 'Provisioning…'
                                            : 'Create & Send Credentials'}
                                    </span>
                                </Button>
                            </SheetFooter>
                        </form>
                    </Form>
                </SheetContent>
            </Sheet>

            {/* One-Time Owner Credentials Dialog */}
            <Dialog open={credentialsOpen} onOpenChange={setCredentialsOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <div className="flex items-center gap-2">
                            <KeyRound className="size-5 text-primary" />
                            <DialogTitle>Owner Credentials Created</DialogTitle>
                        </div>
                        <DialogDescription>
                            These credentials were emailed to the owner for{' '}
                            <strong>
                                {latestCredentials?.organizationName}
                            </strong>
                            . Copy them now — this temporary password will not
                            be shown again.
                        </DialogDescription>
                    </DialogHeader>

                    {latestCredentials && (
                        <div className="space-y-3">
                            <Alert>
                                <AlertDescription className="text-xs">
                                    The owner will be prompted to set a new
                                    password and click{' '}
                                    <strong>
                                        Start{' '}
                                        {latestCredentials.trialDurationDays}
                                        -Day Free Trial
                                    </strong>{' '}
                                    when they sign in.
                                </AlertDescription>
                            </Alert>

                            <div className="space-y-2 rounded-lg border bg-muted/30 p-3.5 text-sm">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="text-xs text-muted-foreground">
                                            Email
                                        </p>
                                        <p className="truncate font-medium text-foreground">
                                            {latestCredentials.ownerEmail}
                                        </p>
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                            void copyText(
                                                'email',
                                                latestCredentials.ownerEmail,
                                            )
                                        }
                                    >
                                        {copiedKey === 'email' ? (
                                            <Check className="size-3.5" />
                                        ) : (
                                            <Copy className="size-3.5" />
                                        )}
                                        <span>
                                            {copiedKey === 'email'
                                                ? 'Copied'
                                                : 'Copy'}
                                        </span>
                                    </Button>
                                </div>

                                <div className="flex items-center justify-between gap-2 border-t pt-2">
                                    <div className="min-w-0">
                                        <p className="text-xs text-muted-foreground">
                                            Temporary Password
                                        </p>
                                        <code className="font-mono text-sm font-semibold text-foreground">
                                            {
                                                latestCredentials.temporaryPassword
                                            }
                                        </code>
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                            void copyText(
                                                'password',
                                                latestCredentials.temporaryPassword,
                                            )
                                        }
                                    >
                                        {copiedKey === 'password' ? (
                                            <Check className="size-3.5" />
                                        ) : (
                                            <Copy className="size-3.5" />
                                        )}
                                        <span>
                                            {copiedKey === 'password'
                                                ? 'Copied'
                                                : 'Copy'}
                                        </span>
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}

                    <DialogFooter className="gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                                void copyText('message', fullLoginMessage)
                            }
                        >
                            {copiedKey === 'message' ? (
                                <Check className="size-3.5" />
                            ) : (
                                <Copy className="size-3.5" />
                            )}
                            <span>
                                {copiedKey === 'message'
                                    ? 'Message Copied'
                                    : 'Copy Full Message'}
                            </span>
                        </Button>
                        <Button
                            type="button"
                            onClick={() => setCredentialsOpen(false)}
                        >
                            Done
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Manage Subscription Dialog */}
            <Sheet
                open={managingOrg !== null}
                onOpenChange={(open) => {
                    if (!open && !processingSub) {
                        setManagingOrg(null);
                    }
                }}
            >
                <SheetContent
                    side="right"
                    className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
                >
                    <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                        <SheetTitle>Manage Subscription</SheetTitle>
                        <SheetDescription>
                            Update plan tier, access status, or extend dates for{' '}
                            <strong>{managingOrg?.name}</strong>.
                        </SheetDescription>
                    </SheetHeader>

                    <Form {...subscriptionForm}>
                        <form
                            onSubmit={subscriptionForm.handleSubmit(
                                handleSubscriptionSubmit,
                            )}
                            noValidate
                            className="flex min-h-0 flex-1 flex-col overflow-hidden"
                        >
                            <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <FormField
                                        control={subscriptionForm.control}
                                        name="plan_tier"
                                        render={({ field }) => (
                                            <FormItem className="gap-1.5">
                                                <FormLabel>Plan Tier</FormLabel>
                                                <Select
                                                    value={field.value}
                                                    onValueChange={
                                                        field.onChange
                                                    }
                                                >
                                                    <FormControl>
                                                        <SelectTrigger className="h-10 w-full">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                    </FormControl>
                                                    <SelectContent>
                                                        <SelectItem value="free_trial">
                                                            Free Trial
                                                        </SelectItem>
                                                        <SelectItem value="standard">
                                                            Standard
                                                        </SelectItem>
                                                        <SelectItem value="pilot">
                                                            Pilot
                                                        </SelectItem>
                                                    </SelectContent>
                                                </Select>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={subscriptionForm.control}
                                        name="subscription_status"
                                        render={({ field }) => (
                                            <FormItem className="gap-1.5">
                                                <FormLabel>Status</FormLabel>
                                                <Select
                                                    value={field.value}
                                                    onValueChange={
                                                        field.onChange
                                                    }
                                                >
                                                    <FormControl>
                                                        <SelectTrigger className="h-10 w-full">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                    </FormControl>
                                                    <SelectContent>
                                                        <SelectItem value="pending_trial">
                                                            Pending Trial
                                                        </SelectItem>
                                                        <SelectItem value="trialing">
                                                            Trialing
                                                        </SelectItem>
                                                        <SelectItem value="active">
                                                            Active
                                                        </SelectItem>
                                                        <SelectItem value="expired">
                                                            Expired
                                                        </SelectItem>
                                                        <SelectItem value="suspended">
                                                            Suspended
                                                        </SelectItem>
                                                    </SelectContent>
                                                </Select>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </div>

                                <FormField
                                    control={subscriptionForm.control}
                                    name="trial_ends_at"
                                    render={({ field }) => (
                                        <FormItem className="min-w-0 gap-1.5">
                                            <div className="flex items-center justify-between">
                                                <FormLabel>
                                                    Trial Ends (optional)
                                                </FormLabel>
                                                <div className="flex gap-1">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-6 px-2 text-xs"
                                                        onClick={() =>
                                                            field.onChange(
                                                                addDaysToDateString(
                                                                    field.value,
                                                                    14,
                                                                ),
                                                            )
                                                        }
                                                    >
                                                        +14d
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-6 px-2 text-xs"
                                                        onClick={() =>
                                                            field.onChange(
                                                                addDaysToDateString(
                                                                    field.value,
                                                                    30,
                                                                ),
                                                            )
                                                        }
                                                    >
                                                        +30d
                                                    </Button>
                                                </div>
                                            </div>
                                            <FormControl>
                                                <Input
                                                    type="date"
                                                    className="h-10"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={subscriptionForm.control}
                                    name="subscription_ends_at"
                                    render={({ field }) => (
                                        <FormItem className="min-w-0 gap-1.5">
                                            <div className="flex items-center justify-between">
                                                <FormLabel>
                                                    Subscription Ends (optional)
                                                </FormLabel>
                                                <div className="flex gap-1">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-6 px-2 text-xs"
                                                        onClick={() =>
                                                            field.onChange(
                                                                addDaysToDateString(
                                                                    field.value,
                                                                    30,
                                                                ),
                                                            )
                                                        }
                                                    >
                                                        +30d
                                                    </Button>
                                                </div>
                                            </div>
                                            <FormControl>
                                                <Input
                                                    type="date"
                                                    className="h-10"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>

                            <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:justify-end">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setManagingOrg(null)}
                                    disabled={processingSub}
                                >
                                    Cancel
                                </Button>
                                <Button type="submit" disabled={processingSub}>
                                    {processingSub && (
                                        <Loader2
                                            aria-hidden="true"
                                            className="animate-spin"
                                        />
                                    )}
                                    <span>Save Subscription</span>
                                </Button>
                            </SheetFooter>
                        </form>
                    </Form>
                </SheetContent>
            </Sheet>

            {/* View As User (Impersonation) Dialog */}
            <Dialog
                open={viewAsOrg !== null}
                onOpenChange={(open) => {
                    if (!open && impersonatingUserId === null) {
                        setViewAsOrg(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>View As User</DialogTitle>
                        <DialogDescription>
                            Enter <strong>{viewAsOrg?.name}</strong> exactly as
                            one of its members sees it.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3">
                        <Alert>
                            <AlertDescription className="text-xs">
                                Every action performed during View As is
                                transparently attributed in the workspace
                                Activity Log, and account security mutations
                                (password, 2FA, profile deletion) are disabled.
                            </AlertDescription>
                        </Alert>

                        {(viewAsOrg?.members?.length ?? 0) === 0 ? (
                            <p className="py-6 text-center text-sm text-muted-foreground">
                                This organization has no eligible members yet.
                            </p>
                        ) : (
                            <div className="max-h-72 divide-y overflow-y-auto rounded-lg border">
                                {viewAsOrg?.members?.map((member) => {
                                    const isBusy =
                                        impersonatingUserId === member.id;

                                    return (
                                        <div
                                            key={member.id}
                                            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="truncate text-sm font-medium text-foreground">
                                                        {member.name}
                                                    </span>
                                                    <Badge
                                                        variant={
                                                            member.role ===
                                                            'owner'
                                                                ? 'info'
                                                                : 'outline'
                                                        }
                                                        className="capitalize"
                                                    >
                                                        {member.role}
                                                    </Badge>
                                                    {member.isActive ===
                                                        false && (
                                                        <Badge variant="danger">
                                                            Deactivated
                                                        </Badge>
                                                    )}
                                                </div>
                                                <p className="truncate text-xs text-muted-foreground">
                                                    {member.email}
                                                </p>
                                            </div>

                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                disabled={
                                                    impersonatingUserId !==
                                                        null ||
                                                    member.isActive === false
                                                }
                                                onClick={() => {
                                                    if (viewAsOrg) {
                                                        handleStartViewAs(
                                                            viewAsOrg,
                                                            member.id,
                                                        );
                                                    }
                                                }}
                                            >
                                                {isBusy ? (
                                                    <Loader2
                                                        aria-hidden="true"
                                                        className="size-3.5 animate-spin"
                                                    />
                                                ) : (
                                                    <Eye
                                                        aria-hidden="true"
                                                        className="size-3.5"
                                                    />
                                                )}
                                                <span>View As</span>
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={impersonatingUserId !== null}
                            onClick={() => setViewAsOrg(null)}
                        >
                            Close
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Pro Module Entitlements Dialog */}
            <Sheet
                open={entitlementsOrg !== null}
                onOpenChange={(open) => {
                    if (!open && !savingEntitlements) {
                        setEntitlementsOrg(null);
                    }
                }}
            >
                <SheetContent
                    side="right"
                    className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
                >
                    <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                        <SheetTitle>Pro Module Entitlements</SheetTitle>
                        <SheetDescription>
                            Grant or revoke Pro Add-Ons for{' '}
                            <strong>{entitlementsOrg?.name}</strong>. Revoking a
                            module automatically disables it in that workspace.
                        </SheetDescription>
                    </SheetHeader>

                    <div className="min-h-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-5 py-4">
                        {addonModules.map((addon) => {
                            const checked = selectedAddons.includes(addon.key);
                            const isActive = (
                                entitlementsOrg?.activeModules ?? []
                            ).includes(addon.key);

                            return (
                                <label
                                    key={addon.key}
                                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-border/80 bg-muted/20 p-3 text-xs transition-colors hover:bg-muted/40"
                                >
                                    <Checkbox
                                        checked={checked}
                                        onCheckedChange={(next) =>
                                            toggleAddonSelection(
                                                addon.key,
                                                next === true,
                                            )
                                        }
                                        className="mt-0.5"
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-semibold text-foreground">
                                                {addon.name}
                                            </span>
                                            {addon.availability ===
                                            'coming_soon' ? (
                                                <Badge variant="outline">
                                                    Coming Soon
                                                </Badge>
                                            ) : (
                                                <Badge variant="info">
                                                    Available
                                                </Badge>
                                            )}
                                            {isActive && (
                                                <Badge variant="success">
                                                    Enabled
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="text-muted-foreground">
                                            {addon.tagline}
                                        </p>
                                    </div>
                                </label>
                            );
                        })}
                    </div>

                    <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            disabled={savingEntitlements}
                            onClick={() => setEntitlementsOrg(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={savingEntitlements}
                            onClick={handleSaveEntitlements}
                        >
                            {savingEntitlements && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>Save Entitlements</span>
                        </Button>
                    </SheetFooter>
                </SheetContent>
            </Sheet>
        </>
    );
}
