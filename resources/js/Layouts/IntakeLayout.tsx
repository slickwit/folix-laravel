import type { PropsWithChildren } from 'react';

type IntakeLayoutProps = PropsWithChildren<{
    organizationName?: string;
}>;

export default function IntakeLayout({ children, organizationName = 'Folix' }: IntakeLayoutProps) {
    return (
        <main className="min-h-dvh bg-muted/30 px-4 py-6 text-foreground sm:px-6 sm:py-10">
            <div className="mx-auto w-full max-w-xl">
                <header className="mb-6 text-center sm:mb-8">
                    <p className="text-sm font-medium text-muted-foreground">{organizationName}</p>
                </header>
                <section className="rounded-xl border bg-background p-5 shadow-sm sm:p-8">{children}</section>
            </div>
        </main>
    );
}
