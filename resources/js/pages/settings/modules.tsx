import { Head, router, setLayoutProps } from '@inertiajs/react';
import {
    Building2,
    Check,
    CheckCircle2,
    Copy,
    Lock,
    Mail,
    Monitor,
    Package,
    ShoppingBag,
    Sparkles,
    Stethoscope,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { update as updateModule } from '@/actions/App/Http/Controllers/Settings/ModuleSettingsController';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { index as modulesIndex } from '@/routes/settings/modules';

type ModuleRequirement = {
    key: string;
    name: string;
};

type ModuleCatalogItem = {
    key: string;
    name: string;
    tagline: string;
    description: string;
    industry_hint: string;
    highlights: string[];
    icon: string;
    tier: 'included' | 'addon';
    tier_badge: string;
    availability: 'available' | 'coming_soon';
    requires: string[];
    is_entitled: boolean;
    is_enabled: boolean;
    is_active: boolean;
    missing_requirements: ModuleRequirement[];
};

type ModulesPageProps = {
    modules: ModuleCatalogItem[];
    supportEmail: string;
    organizationName: string;
    organizationSlug: string;
};

function renderModuleIcon(icon: string) {
    switch (icon) {
        case 'stethoscope':
            return <Stethoscope aria-hidden="true" className="size-5" />;
        case 'building':
            return <Building2 aria-hidden="true" className="size-5" />;
        case 'mail':
            return <Mail aria-hidden="true" className="size-5" />;
        case 'package':
            return <Package aria-hidden="true" className="size-5" />;
        case 'shopping-bag':
            return <ShoppingBag aria-hidden="true" className="size-5" />;
        case 'monitor':
            return <Monitor aria-hidden="true" className="size-5" />;
        default:
            return <Sparkles aria-hidden="true" className="size-5" />;
    }
}

export default function ModuleSettingsPage({
    modules,
    supportEmail,
    organizationName,
    organizationSlug,
}: ModulesPageProps) {
    const [togglingKey, setTogglingKey] = useState<string | null>(null);
    const [requestTarget, setRequestTarget] =
        useState<ModuleCatalogItem | null>(null);
    const [copiedInquiry, setCopiedInquiry] = useState(false);

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Modules & Add-Ons',
                    href: modulesIndex(),
                },
            ],
        });
    }, []);

    const includedModules = modules.filter((m) => m.tier === 'included');
    const addonModules = modules.filter((m) => m.tier === 'addon');

    const handleToggle = (module: ModuleCatalogItem, nextEnabled: boolean) => {
        setTogglingKey(module.key);
        router.patch(
            updateModule.url(module.key),
            { enabled: nextEnabled },
            {
                preserveScroll: true,
                onFinish: () => setTogglingKey(null),
            },
        );
    };

    const inquirySubject = requestTarget
        ? `Request access: ${requestTarget.name} (${organizationName})`
        : '';
    const inquiryBody = requestTarget
        ? [
              'Hi Folix team,',
              '',
              `We would like to request access to the "${requestTarget.name}" add-on for our workspace:`,
              `Workspace: ${organizationName}`,
              `Slug: ${organizationSlug}`,
              `Module: ${requestTarget.key}`,
              '',
              'Please let us know about pricing and activation steps.',
          ].join('\n')
        : '';

    const mailtoHref = requestTarget
        ? `mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent(inquirySubject)}&body=${encodeURIComponent(inquiryBody)}`
        : '#';

    const handleCopyInquiry = async () => {
        try {
            await navigator.clipboard.writeText(
                `To: ${supportEmail}\nSubject: ${inquirySubject}\n\n${inquiryBody}`,
            );
            setCopiedInquiry(true);
            toast.success('Inquiry message copied.');
            window.setTimeout(() => setCopiedInquiry(false), 2000);
        } catch {
            toast.error('Could not copy inquiry message.');
        }
    };

    return (
        <>
            <Head title="Modules & Add-Ons" />

            <h1 className="sr-only">Modules &amp; Add-Ons</h1>

            <div className="space-y-8">
                <Heading
                    variant="small"
                    title="Modules & Add-Ons"
                    description="Turn included features on or off for your workspace, and explore Pro add-ons as your business grows."
                />

                {/* Included Modules */}
                <section className="space-y-3">
                    <div className="space-y-0.5">
                        <h2 className="text-sm font-semibold tracking-tight text-foreground">
                            Optional Industry Modules (Included)
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Specialized features included in your plan — turn on
                            only what fits your business. Toggle anytime without
                            affecting existing historical records.
                        </p>
                    </div>

                    <div className="space-y-3">
                        {includedModules.map((module) => {
                            const isBusy = togglingKey === module.key;
                            const missingDeps =
                                module.missing_requirements.length > 0;

                            return (
                                <Card
                                    key={module.key}
                                    className="gap-0 overflow-hidden py-0"
                                >
                                    <CardHeader className="p-4 sm:p-5">
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="flex min-w-0 items-start gap-3">
                                                <div
                                                    className={cn(
                                                        'flex size-10 shrink-0 items-center justify-center rounded-xl border',
                                                        module.is_active
                                                            ? 'border-primary/25 bg-primary/10 text-primary'
                                                            : 'border-border bg-muted/50 text-muted-foreground',
                                                    )}
                                                >
                                                    {renderModuleIcon(
                                                        module.icon,
                                                    )}
                                                </div>
                                                <div className="min-w-0 space-y-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <CardTitle className="text-sm font-semibold text-foreground sm:text-base">
                                                            {module.name}
                                                        </CardTitle>
                                                        <Badge variant="outline">
                                                            {module.tier_badge}
                                                        </Badge>
                                                        <Badge
                                                            variant={
                                                                module.is_active
                                                                    ? 'success'
                                                                    : 'secondary'
                                                            }
                                                        >
                                                            {module.is_active
                                                                ? 'Active'
                                                                : 'Off'}
                                                        </Badge>
                                                    </div>
                                                    <CardDescription className="text-xs">
                                                        {module.tagline}
                                                    </CardDescription>
                                                </div>
                                            </div>

                                            <Switch
                                                checked={module.is_enabled}
                                                disabled={
                                                    isBusy ||
                                                    (!module.is_enabled &&
                                                        missingDeps)
                                                }
                                                onCheckedChange={(checked) =>
                                                    handleToggle(
                                                        module,
                                                        checked,
                                                    )
                                                }
                                                aria-label={`Toggle ${module.name}`}
                                                className="mt-0.5 shrink-0"
                                            />
                                        </div>
                                    </CardHeader>

                                    <CardContent className="space-y-3 border-t border-dashed border-border/80 bg-muted/15 px-4 py-3.5 text-xs sm:px-5">
                                        <p className="text-muted-foreground">
                                            {module.description}
                                        </p>
                                        <ul className="space-y-1 text-foreground/90">
                                            {module.highlights.map((item) => (
                                                <li
                                                    key={item}
                                                    className="flex items-start gap-2"
                                                >
                                                    <CheckCircle2
                                                        aria-hidden="true"
                                                        className="mt-0.5 size-3.5 shrink-0 text-primary"
                                                    />
                                                    <span>{item}</span>
                                                </li>
                                            ))}
                                        </ul>
                                        <div>
                                            <Badge variant="tag">
                                                {module.industry_hint}
                                            </Badge>
                                        </div>
                                    </CardContent>
                                </Card>
                            );
                        })}
                    </div>
                </section>

                {/* Pro Add-Ons */}
                <section className="space-y-3">
                    <div className="space-y-0.5">
                        <h2 className="text-sm font-semibold tracking-tight text-foreground">
                            Pro Add-Ons &amp; Upgrades
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Expand your workspace with inventory, counter
                            checkout, and offline desktop tools when you need
                            them.
                        </p>
                    </div>

                    <div className="space-y-3">
                        {addonModules.map((module) => {
                            const isBusy = togglingKey === module.key;
                            const isLocked = !module.is_entitled;
                            const missingDeps =
                                module.missing_requirements.length > 0;

                            return (
                                <Card
                                    key={module.key}
                                    className={cn(
                                        'gap-0 overflow-hidden py-0',
                                        isLocked && 'border-dashed bg-muted/10',
                                    )}
                                >
                                    <CardHeader className="p-4 sm:p-5">
                                        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                                            <div className="flex min-w-0 items-start gap-3">
                                                <div
                                                    className={cn(
                                                        'flex size-10 shrink-0 items-center justify-center rounded-xl border',
                                                        module.is_active
                                                            ? 'border-primary/25 bg-primary/10 text-primary'
                                                            : isLocked
                                                              ? 'border-border/80 bg-muted/40 text-muted-foreground'
                                                              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
                                                    )}
                                                >
                                                    {isLocked ? (
                                                        <Lock
                                                            aria-hidden="true"
                                                            className="size-4"
                                                        />
                                                    ) : (
                                                        renderModuleIcon(
                                                            module.icon,
                                                        )
                                                    )}
                                                </div>
                                                <div className="min-w-0 space-y-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <CardTitle className="text-sm font-semibold text-foreground sm:text-base">
                                                            {module.name}
                                                        </CardTitle>
                                                        <Badge variant="tagAccent">
                                                            {module.tier_badge}
                                                        </Badge>
                                                        {isLocked ? (
                                                            <Badge variant="secondary">
                                                                Locked
                                                            </Badge>
                                                        ) : module.availability ===
                                                          'coming_soon' ? (
                                                            <Badge variant="info">
                                                                Included ·
                                                                Coming Soon
                                                            </Badge>
                                                        ) : (
                                                            <Badge
                                                                variant={
                                                                    module.is_active
                                                                        ? 'success'
                                                                        : 'secondary'
                                                                }
                                                            >
                                                                {module.is_active
                                                                    ? 'Active'
                                                                    : 'Unlocked'}
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <CardDescription className="text-xs">
                                                        {module.tagline}
                                                    </CardDescription>
                                                </div>
                                            </div>

                                            <div className="flex shrink-0 items-center gap-2 sm:mt-0.5">
                                                {isLocked ? (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() =>
                                                            setRequestTarget(
                                                                module,
                                                            )
                                                        }
                                                    >
                                                        <Lock
                                                            aria-hidden="true"
                                                            className="size-3.5"
                                                        />
                                                        <span>
                                                            Request Access
                                                        </span>
                                                    </Button>
                                                ) : (
                                                    <Switch
                                                        checked={
                                                            module.is_enabled
                                                        }
                                                        disabled={
                                                            isBusy ||
                                                            (!module.is_enabled &&
                                                                missingDeps)
                                                        }
                                                        onCheckedChange={(
                                                            checked,
                                                        ) =>
                                                            handleToggle(
                                                                module,
                                                                checked,
                                                            )
                                                        }
                                                        aria-label={`Toggle ${module.name}`}
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    </CardHeader>

                                    <CardContent className="space-y-3 border-t border-dashed border-border/80 bg-muted/15 px-4 py-3.5 text-xs sm:px-5">
                                        <p className="text-muted-foreground">
                                            {module.description}
                                        </p>

                                        <ul className="space-y-1 text-foreground/90">
                                            {module.highlights.map((item) => (
                                                <li
                                                    key={item}
                                                    className="flex items-start gap-2"
                                                >
                                                    <CheckCircle2
                                                        aria-hidden="true"
                                                        className={cn(
                                                            'mt-0.5 size-3.5 shrink-0',
                                                            isLocked
                                                                ? 'text-muted-foreground/70'
                                                                : 'text-primary',
                                                        )}
                                                    />
                                                    <span>{item}</span>
                                                </li>
                                            ))}
                                        </ul>

                                        {!isLocked &&
                                            !module.is_enabled &&
                                            missingDeps && (
                                                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                                                    Requires{' '}
                                                    <strong>
                                                        {module.missing_requirements
                                                            .map((r) => r.name)
                                                            .join(', ')}
                                                    </strong>{' '}
                                                    to be enabled first.
                                                </p>
                                            )}

                                        <div className="flex flex-wrap items-center gap-2">
                                            <Badge variant="tag">
                                                {module.industry_hint}
                                            </Badge>
                                            {module.requires.length > 0 && (
                                                <Badge variant="outline">
                                                    Requires:{' '}
                                                    {module.requires
                                                        .map(
                                                            (reqKey) =>
                                                                modules.find(
                                                                    (m) =>
                                                                        m.key ===
                                                                        reqKey,
                                                                )?.name ??
                                                                reqKey,
                                                        )
                                                        .join(', ')}
                                                </Badge>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>
                            );
                        })}
                    </div>
                </section>
            </div>

            {/* Request Access / Upgrade Dialog */}
            <Dialog
                open={requestTarget !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setRequestTarget(null);
                        setCopiedInquiry(false);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Request Access: {requestTarget?.name}
                        </DialogTitle>
                        <DialogDescription>
                            This Pro Add-On is unlocked per workspace. Send a
                            quick request to our team and we will activate it
                            for <strong>{organizationName}</strong>.
                        </DialogDescription>
                    </DialogHeader>

                    {requestTarget && (
                        <div className="space-y-3 text-xs">
                            <div className="rounded-lg border bg-muted/30 p-3">
                                <p className="font-medium text-foreground">
                                    What&apos;s included
                                </p>
                                <ul className="mt-1.5 space-y-1 text-muted-foreground">
                                    {requestTarget.highlights.map((item) => (
                                        <li
                                            key={item}
                                            className="flex items-start gap-2"
                                        >
                                            <CheckCircle2
                                                aria-hidden="true"
                                                className="mt-0.5 size-3.5 shrink-0 text-primary"
                                            />
                                            <span>{item}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2">
                                <div className="min-w-0">
                                    <p className="text-[11px] text-muted-foreground">
                                        Folix Support
                                    </p>
                                    <p className="truncate font-medium text-foreground">
                                        {supportEmail}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => void handleCopyInquiry()}
                                >
                                    {copiedInquiry ? (
                                        <Check aria-hidden="true" />
                                    ) : (
                                        <Copy aria-hidden="true" />
                                    )}
                                    <span>
                                        {copiedInquiry ? 'Copied' : 'Copy'}
                                    </span>
                                </Button>
                            </div>
                        </div>
                    )}

                    <DialogFooter className="flex-col gap-2 sm:flex-row">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setRequestTarget(null)}
                            className="w-full sm:w-auto"
                        >
                            Close
                        </Button>
                        <Button asChild className="w-full sm:w-auto">
                            <a href={mailtoHref}>
                                <Mail aria-hidden="true" />
                                <span>Email Request</span>
                            </a>
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
