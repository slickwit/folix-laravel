import type { PropsWithChildren } from 'react';

type WorkspaceLayoutProps = PropsWithChildren<{
    title?: string;
}>;

const navigation = [
    ['Overview', '/dashboard'],
    ['Clients', '/workspace/clients'],
    ['Records', '/workspace/records'],
    ['Billing', '/workspace/billing'],
    ['Settings', '/workspace/settings'],
] as const;

export default function WorkspaceLayout({ children, title = 'Workspace' }: WorkspaceLayoutProps) {
    return (
        <div className="min-h-screen bg-muted/30 text-foreground">
            <header className="border-b bg-background">
                <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
                    <a className="text-lg font-semibold tracking-tight" href="/dashboard">Folix</a>
                    <span className="text-sm text-muted-foreground">{title}</span>
                </div>
            </header>
            <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 md:grid-cols-[12rem_1fr]">
                <nav aria-label="Workspace" className="flex gap-2 overflow-x-auto md:flex-col">
                    {navigation.map(([label, href]) => (
                        <a className="shrink-0 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground" href={href} key={label}>
                            {label}
                        </a>
                    ))}
                </nav>
                <main className="min-w-0">{children}</main>
            </div>
        </div>
    );
}
