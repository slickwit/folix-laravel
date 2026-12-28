import { Head, setLayoutProps } from '@inertiajs/react';
import { useEffect } from 'react';
import { index as adminEmailTemplatesIndex } from '@/actions/App/Http/Controllers/Admin/AdminEmailTemplateController';
import { index as adminIndex } from '@/actions/App/Http/Controllers/Admin/AdminOrganizationController';
import { index as adminSentMailIndex } from '@/actions/App/Http/Controllers/Admin/AdminSentMailController';
import {
    SentMailViewer,
    type SentMailCounts,
    type SentMailDetail,
    type SentMailOrganizationOption,
    type SentMailPaginated,
} from '@/components/communication/sent-mail-viewer';

type AdminSentMailPageProps = {
    messages: SentMailPaginated;
    counts: SentMailCounts;
    filters: {
        scope: string;
        status: string;
        category: string;
        search: string;
    };
    initialSelected: SentMailDetail | null;
    organizations: SentMailOrganizationOption[];
    categories: string[];
    timezone: string;
};

export default function AdminSentMailPage({
    messages,
    counts,
    filters,
    initialSelected,
    organizations,
    categories,
    timezone,
}: AdminSentMailPageProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Super Admin',
                    href: adminIndex(),
                },
                {
                    title: 'Sent Mail',
                    href: adminSentMailIndex(),
                },
            ],
        });
    }, []);

    return (
        <>
            <Head title="Sent Mail — Super Admin" />
            <SentMailViewer
                mode="admin"
                title="Sent Mail & Messages"
                description="Inspect platform-wide and per-organization outgoing emails, delivery failures, and safe resends."
                baseUrl="/admin/sent-mail"
                messages={messages}
                counts={counts}
                filters={filters}
                initialSelected={initialSelected}
                organizations={organizations}
                categories={categories}
                timezone={timezone}
                templatesUrl={adminEmailTemplatesIndex.url()}
            />
        </>
    );
}
