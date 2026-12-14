import WorkspaceLayout from '@/Layouts/WorkspaceLayout';

export default function Dashboard() {
    return (
        <WorkspaceLayout title="Overview">
            <div className="rounded-xl border bg-background p-6 sm:p-8">
                <h1 className="text-2xl font-semibold">Your workspace</h1>
                <p className="mt-2 text-muted-foreground">A clear view of your clients, service history, and follow-ups will appear here.</p>
            </div>
        </WorkspaceLayout>
    );
}
