import { Head, Link, setLayoutProps } from '@inertiajs/react';
import {
    BookOpen,
    CheckCircle2,
    Compass,
    Download,
    FileText,
    Search,
    ShieldCheck,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
    index as helpIndex,
    ownerPdf,
    staffPdf,
} from '@/actions/App/Http/Controllers/Workspace/HelpController';
import { index as workflowsIndex } from '@/actions/App/Http/Controllers/Workspace/WorkflowController';
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';

type WorkflowStep = {
    step: number;
    title: string;
    page: string;
    audience: string;
    summary: string;
    actions: string[];
};

type StatusItem = {
    label: string;
    variant:
        'success' | 'warning' | 'danger' | 'info' | 'secondary' | 'outline';
    meaning: string;
    next_action: string;
};

type StatusGroup = {
    module: string;
    items: StatusItem[];
};

type PageGuide = {
    name: string;
    path: string;
    access: string;
    summary: string;
    highlights: string[];
};

type PermissionRow = {
    capability: string;
    owner: string;
    staff: string;
};

type FaqItem = {
    question: string;
    answer: string;
    audience: string;
};

type OnlineBookingWorkflowSection = {
    key: string;
    title: string;
    audience: string;
    summary: string;
    steps: string[];
};

type DocumentationPayload = {
    docs_version: string;
    last_updated: string;
    organization_name: string;
    timezone: string;
    accepts_third_party_payers: boolean;
    retail_inventory_active?: boolean;
    counter_checkout_active?: boolean;
    eopt_notice?: string;
    eopt_summary?: string;
    labels: Record<string, string>;
    workflow: WorkflowStep[];
    online_booking_workflow?: OnlineBookingWorkflowSection[];
    status_groups: StatusGroup[];
    pages: PageGuide[];
    permissions_matrix: PermissionRow[];
    faqs: FaqItem[];
    owner_checklist: string[];
    staff_checklist: string[];
};

type HelpIndexProps = {
    docs: DocumentationPayload;
    docs_version: string;
    last_updated: string;
    can_download_owner_guide: boolean;
};

export default function HelpIndex({
    docs,
    docs_version,
    last_updated,
    can_download_owner_guide,
}: HelpIndexProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Help & Documentation',
                    href: helpIndex(),
                },
            ],
        });
    }, []);

    const startTour = useWorkflowTourStore((state) => state.startTour);
    const [searchQuery, setSearchQuery] = useState('');

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const isSearching = normalizedQuery !== '';

    const searchResults = useMemo(() => {
        if (!isSearching) {
            return null;
        }

        const matches = (value: string) =>
            value.toLowerCase().includes(normalizedQuery);

        const workflow = docs.workflow.filter(
            (step) =>
                matches(step.title) ||
                matches(step.summary) ||
                matches(step.page) ||
                step.actions.some(matches),
        );

        const onlineBookingWorkflow = (
            docs.online_booking_workflow ?? []
        ).filter(
            (section) =>
                matches(section.title) ||
                matches(section.summary) ||
                section.steps.some(matches),
        );

        const statuses = docs.status_groups.flatMap((group) =>
            group.items
                .filter(
                    (item) =>
                        matches(group.module) ||
                        matches(item.label) ||
                        matches(item.meaning) ||
                        matches(item.next_action),
                )
                .map((item) => ({ ...item, module: group.module })),
        );

        const pages = docs.pages.filter(
            (page) =>
                matches(page.name) ||
                matches(page.path) ||
                matches(page.summary) ||
                page.highlights.some(matches),
        );

        const permissions = docs.permissions_matrix.filter(
            (row) =>
                matches(row.capability) ||
                matches(row.owner) ||
                matches(row.staff),
        );

        const faqs = docs.faqs.filter(
            (faq) => matches(faq.question) || matches(faq.answer),
        );

        const total =
            workflow.length +
            onlineBookingWorkflow.length +
            statuses.length +
            pages.length +
            permissions.length +
            faqs.length;

        return {
            workflow,
            onlineBookingWorkflow,
            statuses,
            pages,
            permissions,
            faqs,
            total,
        };
    }, [docs, isSearching, normalizedQuery]);

    return (
        <>
            <Head title="Help & Documentation" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
                {/* Header */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                                Help &amp; Documentation
                            </h1>
                            <Badge variant="outline" className="tabular-nums">
                                {docs_version}
                            </Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Complete workspace manual for{' '}
                            <strong className="font-medium text-foreground">
                                {docs.organization_name}
                            </strong>{' '}
                            · Last updated {last_updated}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => startTour('receive-client')}
                            className="shrink-0"
                        >
                            <Compass aria-hidden="true" className="size-4" />
                            <span>Start Client Walkthrough</span>
                        </Button>
                        <Button
                            asChild
                            variant="secondary"
                            size="sm"
                            className="shrink-0"
                        >
                            <Link href={workflowsIndex()}>All Workflows</Link>
                        </Button>
                    </div>
                </div>

                {/* Downloadable PDF Guidelines */}
                <div
                    className={
                        can_download_owner_guide
                            ? 'grid grid-cols-1 gap-4 md:grid-cols-2'
                            : 'grid grid-cols-1 gap-4'
                    }
                >
                    <Card className="py-4">
                        <CardHeader className="pb-3">
                            <div className="flex items-start justify-between gap-3">
                                <div className="space-y-1">
                                    <CardTitle className="flex items-center gap-2 text-base">
                                        <FileText
                                            aria-hidden="true"
                                            className="size-4 text-primary"
                                        />
                                        <span>Staff Guidelines (PDF)</span>
                                    </CardTitle>
                                    <CardDescription className="text-xs">
                                        Front-desk quick reference: daily
                                        workflow, Quick-View Drawers, status
                                        glossary, BIR EOPT slip notice, active
                                        modules, and troubleshooting FAQ.
                                    </CardDescription>
                                </div>
                                <Button
                                    asChild
                                    size="sm"
                                    variant="outline"
                                    className="shrink-0"
                                >
                                    <a href={staffPdf.url()}>
                                        <Download
                                            aria-hidden="true"
                                            className="size-3.5"
                                        />
                                        <span>Download</span>
                                    </a>
                                </Button>
                            </div>
                        </CardHeader>
                    </Card>

                    {can_download_owner_guide && (
                        <Card className="py-4">
                            <CardHeader className="pb-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="space-y-1">
                                        <CardTitle className="flex items-center gap-2 text-base">
                                            <ShieldCheck
                                                aria-hidden="true"
                                                className="size-4 text-primary"
                                            />
                                            <span>Owner Guidelines (PDF)</span>
                                        </CardTitle>
                                        <CardDescription className="text-xs">
                                            Complete manual including Owner
                                            Playbook, Modules &amp; Add-Ons,
                                            permissions matrix, reports, BIR
                                            EOPT guidance, and full FAQ.
                                        </CardDescription>
                                    </div>
                                    <Button
                                        asChild
                                        size="sm"
                                        className="shrink-0"
                                    >
                                        <a href={ownerPdf.url()}>
                                            <Download
                                                aria-hidden="true"
                                                className="size-3.5"
                                            />
                                            <span>Download</span>
                                        </a>
                                    </Button>
                                </div>
                            </CardHeader>
                        </Card>
                    )}
                </div>

                {/* Search */}
                <div className="relative">
                    <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                        type="search"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder="Search any workflow, status, setting, or question…"
                        className="h-10 pr-10 pl-9"
                    />
                    {isSearching && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            aria-label="Clear search"
                            className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                            <X className="size-4" />
                        </button>
                    )}
                </div>

                {/* Search Results Mode */}
                {searchResults ? (
                    <div className="space-y-5">
                        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                            <span className="tabular-nums">
                                {searchResults.total}{' '}
                                {searchResults.total === 1
                                    ? 'result'
                                    : 'results'}{' '}
                                for &ldquo;{searchQuery.trim()}&rdquo;
                            </span>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setSearchQuery('')}
                            >
                                Clear search
                            </Button>
                        </div>

                        {searchResults.total === 0 ? (
                            <Card>
                                <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
                                    <BookOpen
                                        aria-hidden="true"
                                        className="size-7 text-muted-foreground/60"
                                    />
                                    <p className="text-sm font-medium text-foreground">
                                        No matching documentation found
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        Try searching for &ldquo;payment&rdquo;,
                                        &ldquo;QR&rdquo;, &ldquo;walk-in&rdquo;,
                                        or &ldquo;revert&rdquo;.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="mt-1"
                                        onClick={() => setSearchQuery('')}
                                    >
                                        Clear search
                                    </Button>
                                </CardContent>
                            </Card>
                        ) : (
                            <div className="space-y-5">
                                {searchResults.workflow.length > 0 && (
                                    <section className="space-y-2.5">
                                        <h2 className="text-sm font-semibold text-foreground">
                                            Daily Workflow (
                                            {searchResults.workflow.length})
                                        </h2>
                                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                            {searchResults.workflow.map(
                                                (step) => (
                                                    <Card
                                                        key={step.step}
                                                        className="py-4"
                                                    >
                                                        <CardHeader className="pb-2">
                                                            <CardTitle className="text-sm">
                                                                Step {step.step}
                                                                : {step.title}
                                                            </CardTitle>
                                                            <CardDescription className="text-xs">
                                                                {step.page}
                                                            </CardDescription>
                                                        </CardHeader>
                                                        <CardContent className="text-xs text-muted-foreground">
                                                            {step.summary}
                                                        </CardContent>
                                                    </Card>
                                                ),
                                            )}
                                        </div>
                                    </section>
                                )}

                                {searchResults.onlineBookingWorkflow.length >
                                    0 && (
                                    <section className="space-y-2.5">
                                        <h2 className="text-sm font-semibold text-foreground">
                                            Online Booking Workflow (
                                            {
                                                searchResults
                                                    .onlineBookingWorkflow
                                                    .length
                                            }
                                            )
                                        </h2>
                                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                                            {searchResults.onlineBookingWorkflow.map(
                                                (section) => (
                                                    <Card
                                                        key={section.key}
                                                        className="py-4"
                                                    >
                                                        <CardHeader className="pb-2">
                                                            <CardTitle className="text-sm">
                                                                {section.title}
                                                            </CardTitle>
                                                            <CardDescription className="text-xs">
                                                                {
                                                                    section.audience
                                                                }
                                                            </CardDescription>
                                                        </CardHeader>
                                                        <CardContent className="text-xs text-muted-foreground">
                                                            {section.summary}
                                                        </CardContent>
                                                    </Card>
                                                ),
                                            )}
                                        </div>
                                    </section>
                                )}

                                {searchResults.statuses.length > 0 && (
                                    <section className="space-y-2.5">
                                        <h2 className="text-sm font-semibold text-foreground">
                                            Status Glossary (
                                            {searchResults.statuses.length})
                                        </h2>
                                        <Card className="overflow-hidden py-0">
                                            <div className="overflow-x-auto">
                                                <table className="w-full text-left text-xs">
                                                    <thead className="border-b bg-muted/40 text-muted-foreground">
                                                        <tr>
                                                            <th className="px-4 py-2.5 font-medium">
                                                                Status
                                                            </th>
                                                            <th className="px-4 py-2.5 font-medium">
                                                                Module
                                                            </th>
                                                            <th className="px-4 py-2.5 font-medium">
                                                                Meaning &amp;
                                                                Next Action
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y">
                                                        {searchResults.statuses.map(
                                                            (item) => (
                                                                <tr
                                                                    key={`${item.module}-${item.label}`}
                                                                >
                                                                    <td className="px-4 py-2.5 whitespace-nowrap">
                                                                        <Badge
                                                                            variant={
                                                                                item.variant
                                                                            }
                                                                        >
                                                                            {
                                                                                item.label
                                                                            }
                                                                        </Badge>
                                                                    </td>
                                                                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                                                                        {
                                                                            item.module
                                                                        }
                                                                    </td>
                                                                    <td className="px-4 py-2.5">
                                                                        <p className="text-foreground">
                                                                            {
                                                                                item.meaning
                                                                            }
                                                                        </p>
                                                                        <p className="mt-0.5 text-muted-foreground">
                                                                            {
                                                                                item.next_action
                                                                            }
                                                                        </p>
                                                                    </td>
                                                                </tr>
                                                            ),
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </Card>
                                    </section>
                                )}

                                {searchResults.pages.length > 0 && (
                                    <section className="space-y-2.5">
                                        <h2 className="text-sm font-semibold text-foreground">
                                            Features &amp; Settings (
                                            {searchResults.pages.length})
                                        </h2>
                                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                            {searchResults.pages.map(
                                                (page, index) => (
                                                    <Card
                                                        key={page.name}
                                                        className={
                                                            searchResults.pages
                                                                .length %
                                                                2 ===
                                                                1 &&
                                                            index ===
                                                                searchResults
                                                                    .pages
                                                                    .length -
                                                                    1
                                                                ? 'py-4 md:col-span-2'
                                                                : 'py-4'
                                                        }
                                                    >
                                                        <CardHeader className="pb-2">
                                                            <CardTitle className="text-sm">
                                                                {page.name}
                                                            </CardTitle>
                                                            <CardDescription className="text-xs">
                                                                {page.path} ·{' '}
                                                                {page.access}
                                                            </CardDescription>
                                                        </CardHeader>
                                                        <CardContent className="text-xs text-muted-foreground">
                                                            {page.summary}
                                                        </CardContent>
                                                    </Card>
                                                ),
                                            )}
                                        </div>
                                    </section>
                                )}

                                {searchResults.permissions.length > 0 && (
                                    <section className="space-y-2.5">
                                        <h2 className="text-sm font-semibold text-foreground">
                                            Roles &amp; Permissions (
                                            {searchResults.permissions.length})
                                        </h2>
                                        <Card className="overflow-hidden py-0">
                                            <div className="overflow-x-auto">
                                                <table className="w-full text-left text-xs">
                                                    <thead className="border-b bg-muted/40 text-muted-foreground">
                                                        <tr>
                                                            <th className="px-4 py-2.5 font-medium">
                                                                Capability
                                                            </th>
                                                            <th className="px-4 py-2.5 font-medium">
                                                                Owner
                                                            </th>
                                                            <th className="px-4 py-2.5 font-medium">
                                                                Staff
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y">
                                                        {searchResults.permissions.map(
                                                            (row) => (
                                                                <tr
                                                                    key={
                                                                        row.capability
                                                                    }
                                                                >
                                                                    <td className="px-4 py-2.5 text-foreground">
                                                                        {
                                                                            row.capability
                                                                        }
                                                                    </td>
                                                                    <td className="px-4 py-2.5 whitespace-nowrap">
                                                                        {
                                                                            row.owner
                                                                        }
                                                                    </td>
                                                                    <td className="px-4 py-2.5 whitespace-nowrap">
                                                                        {
                                                                            row.staff
                                                                        }
                                                                    </td>
                                                                </tr>
                                                            ),
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </Card>
                                    </section>
                                )}

                                {searchResults.faqs.length > 0 && (
                                    <section className="space-y-2.5">
                                        <h2 className="text-sm font-semibold text-foreground">
                                            FAQ &amp; Troubleshooting (
                                            {searchResults.faqs.length})
                                        </h2>
                                        <Card className="px-4 py-1">
                                            <Accordion
                                                type="multiple"
                                                className="w-full"
                                            >
                                                {searchResults.faqs.map(
                                                    (faq, idx) => (
                                                        <AccordionItem
                                                            key={faq.question}
                                                            value={`s-faq-${idx}`}
                                                        >
                                                            <AccordionTrigger>
                                                                {faq.question}
                                                            </AccordionTrigger>
                                                            <AccordionContent className="text-muted-foreground">
                                                                {faq.answer}
                                                            </AccordionContent>
                                                        </AccordionItem>
                                                    ),
                                                )}
                                            </Accordion>
                                        </Card>
                                    </section>
                                )}
                            </div>
                        )}
                    </div>
                ) : (
                    /* Tabbed Documentation */
                    <Tabs defaultValue="workflow" className="space-y-4">
                        <TabsList className="h-auto w-full flex-nowrap justify-start gap-1 overflow-x-auto">
                            <TabsTrigger value="workflow" className="shrink-0">
                                Daily Workflow
                            </TabsTrigger>
                            <TabsTrigger value="glossary" className="shrink-0">
                                Status Glossary
                            </TabsTrigger>
                            <TabsTrigger value="features" className="shrink-0">
                                Features &amp; Settings
                            </TabsTrigger>
                            <TabsTrigger
                                value="permissions"
                                className="shrink-0"
                            >
                                Roles &amp; Permissions
                            </TabsTrigger>
                            <TabsTrigger value="faq" className="shrink-0">
                                FAQ &amp; Troubleshooting
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="workflow" className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                {docs.workflow.map((step) => (
                                    <Card key={step.step} className="py-4">
                                        <CardHeader className="pb-2">
                                            <div className="flex items-start justify-between gap-2">
                                                <CardTitle className="text-base">
                                                    Step {step.step}:{' '}
                                                    {step.title}
                                                </CardTitle>
                                                <Badge
                                                    variant="secondary"
                                                    className="shrink-0 text-[10px]"
                                                >
                                                    {step.audience}
                                                </Badge>
                                            </div>
                                            <CardDescription className="text-xs">
                                                {step.page}
                                            </CardDescription>
                                        </CardHeader>
                                        <CardContent className="space-y-2.5 text-sm">
                                            <p className="text-muted-foreground">
                                                {step.summary}
                                            </p>
                                            <ul className="space-y-1.5 text-xs text-foreground/90">
                                                {step.actions.map((action) => (
                                                    <li
                                                        key={action}
                                                        className="flex items-start gap-2"
                                                    >
                                                        <CheckCircle2
                                                            aria-hidden="true"
                                                            className="mt-0.5 size-3.5 shrink-0 text-primary"
                                                        />
                                                        <span>{action}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>

                            {(docs.online_booking_workflow ?? []).length >
                                0 && (
                                <section className="space-y-3 pt-2">
                                    <div className="space-y-0.5">
                                        <h2 className="text-base font-semibold tracking-tight text-foreground">
                                            Online Booking Setup &amp; Daily
                                            Workflow
                                        </h2>
                                        <p className="text-xs text-muted-foreground">
                                            One-time Settings steps (1–6), daily
                                            request handling, and expired or
                                            past-due recovery.
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                                        {(
                                            docs.online_booking_workflow ?? []
                                        ).map((section) => (
                                            <Card
                                                key={section.key}
                                                className="py-4"
                                            >
                                                <CardHeader className="pb-2">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <CardTitle className="text-sm">
                                                            {section.title}
                                                        </CardTitle>
                                                        <Badge
                                                            variant="secondary"
                                                            className="shrink-0 text-[10px]"
                                                        >
                                                            {section.audience}
                                                        </Badge>
                                                    </div>
                                                    <CardDescription className="text-xs">
                                                        {section.summary}
                                                    </CardDescription>
                                                </CardHeader>
                                                <CardContent className="space-y-1.5 text-xs text-foreground/90">
                                                    <ul className="space-y-1.5">
                                                        {section.steps.map(
                                                            (step) => (
                                                                <li
                                                                    key={step}
                                                                    className="flex items-start gap-2"
                                                                >
                                                                    <CheckCircle2
                                                                        aria-hidden="true"
                                                                        className="mt-0.5 size-3.5 shrink-0 text-primary"
                                                                    />
                                                                    <span>
                                                                        {step}
                                                                    </span>
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                </CardContent>
                                            </Card>
                                        ))}
                                    </div>
                                </section>
                            )}

                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <Card className="py-4">
                                    <CardHeader className="pb-2">
                                        <CardTitle className="text-sm">
                                            Staff Quick Reference Checklist
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent>
                                        <ol className="list-decimal space-y-1.5 pl-4 text-xs text-muted-foreground">
                                            {docs.staff_checklist.map(
                                                (item) => (
                                                    <li key={item}>{item}</li>
                                                ),
                                            )}
                                        </ol>
                                    </CardContent>
                                </Card>

                                {can_download_owner_guide && (
                                    <Card className="py-4">
                                        <CardHeader className="pb-2">
                                            <CardTitle className="text-sm">
                                                Owner Playbook Checklist
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent>
                                            <ol className="list-decimal space-y-1.5 pl-4 text-xs text-muted-foreground">
                                                {docs.owner_checklist.map(
                                                    (item) => (
                                                        <li key={item}>
                                                            {item}
                                                        </li>
                                                    ),
                                                )}
                                            </ol>
                                        </CardContent>
                                    </Card>
                                )}
                            </div>
                        </TabsContent>

                        <TabsContent value="glossary" className="space-y-4">
                            {docs.status_groups.map((group) => (
                                <Card
                                    key={group.module}
                                    className="overflow-hidden py-0"
                                >
                                    <CardHeader className="border-b bg-muted/30 px-4 py-3">
                                        <CardTitle className="text-sm">
                                            {group.module}
                                        </CardTitle>
                                    </CardHeader>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs">
                                            <thead className="border-b text-muted-foreground">
                                                <tr>
                                                    <th className="w-44 px-4 py-2 font-medium">
                                                        Status / Badge
                                                    </th>
                                                    <th className="px-4 py-2 font-medium">
                                                        What It Means
                                                    </th>
                                                    <th className="px-4 py-2 font-medium">
                                                        What To Do Next
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y">
                                                {group.items.map((item) => (
                                                    <tr key={item.label}>
                                                        <td className="px-4 py-2.5 align-top whitespace-nowrap">
                                                            <Badge
                                                                variant={
                                                                    item.variant
                                                                }
                                                            >
                                                                {item.label}
                                                            </Badge>
                                                        </td>
                                                        <td className="px-4 py-2.5 align-top text-foreground">
                                                            {item.meaning}
                                                        </td>
                                                        <td className="px-4 py-2.5 align-top text-muted-foreground">
                                                            {item.next_action}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </Card>
                            ))}
                        </TabsContent>

                        <TabsContent value="features">
                            {(docs.online_booking_workflow ?? []).length >
                                0 && (
                                <section className="space-y-3 pt-2">
                                    <div className="space-y-0.5">
                                        <h2 className="text-base font-semibold tracking-tight text-foreground">
                                            Online Booking Setup &amp; Daily
                                            Workflow
                                        </h2>
                                        <p className="text-xs text-muted-foreground">
                                            One-time Settings steps (1–6), daily
                                            request handling, and expired or
                                            past-due recovery.
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                                        {(
                                            docs.online_booking_workflow ?? []
                                        ).map((section) => (
                                            <Card
                                                key={section.key}
                                                className="py-4"
                                            >
                                                <CardHeader className="pb-2">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <CardTitle className="text-sm">
                                                            {section.title}
                                                        </CardTitle>
                                                        <Badge
                                                            variant="secondary"
                                                            className="shrink-0 text-[10px]"
                                                        >
                                                            {section.audience}
                                                        </Badge>
                                                    </div>
                                                    <CardDescription className="text-xs">
                                                        {section.summary}
                                                    </CardDescription>
                                                </CardHeader>
                                                <CardContent className="space-y-1.5 text-xs text-foreground/90">
                                                    <ul className="space-y-1.5">
                                                        {section.steps.map(
                                                            (step) => (
                                                                <li
                                                                    key={step}
                                                                    className="flex items-start gap-2"
                                                                >
                                                                    <CheckCircle2
                                                                        aria-hidden="true"
                                                                        className="mt-0.5 size-3.5 shrink-0 text-primary"
                                                                    />
                                                                    <span>
                                                                        {step}
                                                                    </span>
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                </CardContent>
                                            </Card>
                                        ))}
                                    </div>
                                </section>
                            )}

                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                {docs.pages.map((page, index) => (
                                    <Card
                                        key={page.name}
                                        className={
                                            docs.pages.length % 2 === 1 &&
                                            index === docs.pages.length - 1
                                                ? 'py-4 md:col-span-2'
                                                : 'py-4'
                                        }
                                    >
                                        <CardHeader className="pb-2">
                                            <CardTitle className="text-base">
                                                {page.name}
                                            </CardTitle>
                                            <CardDescription className="text-xs">
                                                {page.path} · {page.access}
                                            </CardDescription>
                                        </CardHeader>
                                        <CardContent className="space-y-2 text-xs">
                                            <p className="text-sm text-muted-foreground">
                                                {page.summary}
                                            </p>
                                            <ul className="list-disc space-y-1 pl-4 text-foreground/90">
                                                {page.highlights.map(
                                                    (highlight) => (
                                                        <li key={highlight}>
                                                            {highlight}
                                                        </li>
                                                    ),
                                                )}
                                            </ul>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        </TabsContent>

                        <TabsContent value="permissions">
                            <Card className="overflow-hidden py-0">
                                <CardHeader className="border-b bg-muted/30 px-4 py-3">
                                    <CardTitle className="text-sm">
                                        Owner vs. Staff Access Matrix
                                    </CardTitle>
                                    <CardDescription className="text-xs">
                                        Exact permissions enforced across every
                                        page and endpoint.
                                    </CardDescription>
                                </CardHeader>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                        <thead className="border-b text-muted-foreground">
                                            <tr>
                                                <th className="px-4 py-2.5 font-medium">
                                                    Capability
                                                </th>
                                                <th className="w-40 px-4 py-2.5 font-medium">
                                                    Owner
                                                </th>
                                                <th className="w-44 px-4 py-2.5 font-medium">
                                                    Staff
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {docs.permissions_matrix.map(
                                                (row) => (
                                                    <tr key={row.capability}>
                                                        <td className="px-4 py-2.5 text-foreground">
                                                            {row.capability}
                                                        </td>
                                                        <td className="px-4 py-2.5 whitespace-nowrap">
                                                            <Badge variant="success">
                                                                {row.owner}
                                                            </Badge>
                                                        </td>
                                                        <td className="px-4 py-2.5 whitespace-nowrap">
                                                            <Badge
                                                                variant={
                                                                    row.staff ===
                                                                    'Owner Only'
                                                                        ? 'warning'
                                                                        : row.staff.startsWith(
                                                                                'Hidden',
                                                                            )
                                                                          ? 'outline'
                                                                          : 'secondary'
                                                                }
                                                            >
                                                                {row.staff}
                                                            </Badge>
                                                        </td>
                                                    </tr>
                                                ),
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </Card>
                        </TabsContent>

                        <TabsContent value="faq">
                            <Card className="px-4 py-1">
                                <Accordion type="multiple" className="w-full">
                                    {docs.faqs.map((faq, index) => (
                                        <AccordionItem
                                            key={faq.question}
                                            value={`faq-${index}`}
                                        >
                                            <AccordionTrigger>
                                                <span>{faq.question}</span>
                                            </AccordionTrigger>
                                            <AccordionContent className="leading-relaxed text-muted-foreground">
                                                {faq.answer}
                                            </AccordionContent>
                                        </AccordionItem>
                                    ))}
                                </Accordion>
                            </Card>
                        </TabsContent>
                    </Tabs>
                )}
            </div>
        </>
    );
}
