import { Head, setLayoutProps } from '@inertiajs/react';
import { useEffect } from 'react';
import { index as sentMailIndex } from '@/actions/App/Http/Controllers/Workspace/SentMailController';
import {
    SentMailViewer,
    type SentMailCounts,
    type SentMailDetail,
    type SentMailPaginated,
} from '@/components/communication/sent-mail-viewer';

type WorkspaceSentMailPageProps = {
    messages: SentMailPaginated;
    counts: SentMailCounts;
    filters: {
        status: string;
        category: string;
        search: string;
    };
    initialSelected: SentMailDetail | null;
    categories: string[];
    timezone: string;
};

export default function WorkspaceSentMailPage({
    messages,
    counts,
    filters,
    initialSelected,
    categories,
    timezone,
}: WorkspaceSentMailPageProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Sent Mail',
                    href: sentMailIndex(),
                },
            ],
        });
    }, []);

    return (
        <>
            <Head title="Sent Mail & Messages" />
            <SentMailViewer
                mode="workspace"
                title="Sent Mail & Messages"
                description="Searchable outbox of reminders, visit summaries, receipts, and delivery failures for your workspace."
                baseUrl="/workspace/sent-mail"
                messages={messages}
                counts={counts}
                filters={filters}
                initialSelected={initialSelected}
                categories={categories}
                timezone={timezone}
            />
        </>
    );
}
