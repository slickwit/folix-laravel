import { zodResolver } from '@hookform/resolvers/zod';
import { Head, router, setLayoutProps } from '@inertiajs/react';
import {
    Building2,
    Check,
    Copy,
    Loader2,
    Plus,
    ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
    index as adminIndex,
    store as storeOrganization,
} from '@/actions/App/Http/Controllers/Admin/AdminOrganizationController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';

type AdminOrganizationRow = {
    id: string;
    name: string;
    slug: string;
    presetKey: string | null;
    isOnboarded: boolean;
    onboardedAt: string | null;
    ownerEmails: string[];
    pendingInvite: {
        email: string;
        url: string;
        expiresAt: string;
    } | null;
    createdAt: string | null;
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
        active: number;
        pendingSetup: number;
    };
};

const provisionSchema = z.object({
    owner_email: z
        .string()
        .trim()
        .min(1, 'Owner email is required.')
        .email('Enter a valid email address.'),
    organization_name: z.string().trim().max(255),
});

type ProvisionFormValues = z.infer<typeof provisionSchema>;

export default function AdminIndex({ organizations, stats }: AdminIndexProps) {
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

    const [dialogOpen, setDialogOpen] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const form = useForm<ProvisionFormValues>({
        resolver: zodResolver(provisionSchema),
        defaultValues: {
            owner_email: '',
            organization_name: '',
        },
    });

    const handleCopy = async (id: string, url: string) => {
        try {
            await navigator.clipboard.writeText(url);
            setCopiedId(id);
            window.setTimeout(() => {
                setCopiedId((current) => (current === id ? null : current));
            }, 2000);
        } catch {
            // Clipboard API may be unavailable in restricted contexts.
        }
    };

    const onSubmit = (values: ProvisionFormValues) => {
        setProcessing(true);

        router.post(storeOrganization.url(), values, {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                setDialogOpen(false);
            },
            onError: (errors: Record<string, string>) => {
                applyInertiaFormErrors(errors, form.setError);
            },
            onFinish: () => setProcessing(false),
        });
    };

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
                            Provision new client workspaces and copy owner
                            onboarding invite links.
                        </p>
                    </div>

                    <Button
                        type="button"
                        onClick={() => {
                            form.reset();
                            setDialogOpen(true);
                        }}
                    >
                        <Plus aria-hidden="true" />
                        <span>Provision Organization</span>
                    </Button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
                                Active (Onboarded)
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                                {stats.active}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="py-4">
                        <CardContent className="px-5">
                            <p className="text-xs font-medium text-muted-foreground">
                                Pending Setup
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                                {stats.pendingSetup}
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
                                    Provision your first pilot workspace to
                                    generate an owner invite link.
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
                                                Status
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Owner / Invite
                                            </th>
                                            <th className="px-4 py-2.5 text-right">
                                                Invite Link
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {organizations.data.map((org) => (
                                            <tr
                                                key={org.id}
                                                className="align-middle"
                                            >
                                                <td className="px-4 py-3">
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="font-medium text-foreground">
                                                            {org.name}
                                                        </span>
                                                        <span className="text-xs text-muted-foreground">
                                                            {org.slug}
                                                        </span>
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
                                                            Active
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="warning">
                                                            Pending Setup
                                                        </Badge>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3">
                                                    {org.ownerEmails.length >
                                                    0 ? (
                                                        <span className="text-sm text-foreground">
                                                            {org.ownerEmails.join(
                                                                ', ',
                                                            )}
                                                        </span>
                                                    ) : org.pendingInvite ? (
                                                        <div className="flex flex-col gap-0.5">
                                                            <span className="text-sm text-foreground">
                                                                {
                                                                    org
                                                                        .pendingInvite
                                                                        .email
                                                                }
                                                            </span>
                                                            <span className="text-xs text-muted-foreground">
                                                                Pending
                                                                acceptance
                                                            </span>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">
                                                            No owner assigned
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                                    {org.pendingInvite ? (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            onClick={() =>
                                                                void handleCopy(
                                                                    org.id,
                                                                    org
                                                                        .pendingInvite!
                                                                        .url,
                                                                )
                                                            }
                                                        >
                                                            {copiedId ===
                                                            org.id ? (
                                                                <Check
                                                                    aria-hidden="true"
                                                                    className="size-3.5"
                                                                />
                                                            ) : (
                                                                <Copy
                                                                    aria-hidden="true"
                                                                    className="size-3.5"
                                                                />
                                                            )}
                                                            <span>
                                                                {copiedId ===
                                                                org.id
                                                                    ? 'Copied'
                                                                    : 'Copy Invite Link'}
                                                            </span>
                                                        </Button>
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">
                                                            —
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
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

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Provision New Organization</DialogTitle>
                        <DialogDescription>
                            Create an unboarded workspace and generate a
                            single-use owner invite link. They will complete{' '}
                            <strong>/setup</strong> on first login.
                        </DialogDescription>
                    </DialogHeader>

                    <Form {...form}>
                        <form
                            onSubmit={form.handleSubmit(onSubmit)}
                            noValidate
                            className="space-y-4"
                        >
                            <FormField
                                control={form.control}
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
                                control={form.control}
                                name="organization_name"
                                render={({ field }) => (
                                    <FormItem className="gap-1.5">
                                        <FormLabel>
                                            Organization Name (optional)
                                        </FormLabel>
                                        <FormControl>
                                            <Input
                                                type="text"
                                                autoComplete="off"
                                                placeholder="New Workspace"
                                                className="h-10"
                                                {...field}
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <DialogFooter className="gap-2 pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setDialogOpen(false)}
                                    disabled={processing}
                                >
                                    Cancel
                                </Button>
                                <Button type="submit" disabled={processing}>
                                    {processing && (
                                        <Loader2
                                            aria-hidden="true"
                                            className="animate-spin"
                                        />
                                    )}
                                    <span>
                                        {processing
                                            ? 'Provisioning…'
                                            : 'Create & Generate Invite'}
                                    </span>
                                </Button>
                            </DialogFooter>
                        </form>
                    </Form>
                </DialogContent>
            </Dialog>
        </>
    );
}
