import type { PropsWithChildren } from 'react';
import AppLogoIcon from '@/components/app-logo-icon';

export type IntakeOrganizationSummary = {
    name: string;
    slogan?: string | null;
    contactEmail?: string | null;
    displaySettings?: {
        show_slogan_on_intake: boolean;
        show_slogan_on_qr: boolean;
        show_slogan_on_prints: boolean;
        show_slogan_in_sidebar: boolean;
    };
    logoUrl?: string | null;
    logoThumbUrl?: string | null;
    logoHeaderUrl?: string | null;
    address: string | null;
    phone: string | null;
    labels: {
        organization: string;
        client: string;
    };
};

type IntakeLayoutProps = PropsWithChildren<{
    organization?: IntakeOrganizationSummary;
    subtitle?: string;
}>;

function getMonogram(name: string): string {
    const words = name
        .trim()
        .split(/\s+/)
        .filter((word) => /^[A-Za-z0-9]/.test(word));

    if (words.length === 0) {
        return 'FX';
    }

    if (words.length === 1) {
        return words[0].slice(0, 2).toUpperCase();
    }

    return (words[0][0] + words[1][0]).toUpperCase();
}

export default function IntakeLayout({
    children,
    organization,
    subtitle,
}: IntakeLayoutProps) {
    const orgName = organization?.name ?? 'Folix';
    const monogram = getMonogram(orgName);

    return (
        <div className="min-h-dvh overflow-x-hidden bg-background px-3 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-foreground sm:px-6 sm:pt-8">
            <a
                href="#intake-main"
                className="sr-only rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
            >
                Skip to intake form
            </a>

            <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 sm:gap-5">
                <header className="flex items-center gap-3.5 px-1 sm:px-0">
                    {organization ? (
                        organization.logoHeaderUrl || organization.logoUrl ? (
                            <div className="flex h-12 max-w-28 min-w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-white px-1.5 py-1 shadow-xs">
                                <img
                                    src={
                                        (organization.logoHeaderUrl ??
                                            organization.logoUrl) as string
                                    }
                                    alt={`${orgName} logo`}
                                    className="max-h-full max-w-full object-contain"
                                />
                            </div>
                        ) : (
                            <div
                                aria-hidden="true"
                                translate="no"
                                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-semibold tracking-tight text-primary-foreground shadow-xs"
                            >
                                {monogram}
                            </div>
                        )
                    ) : (
                        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 shadow-xs dark:bg-slate-800">
                            <AppLogoIcon
                                className="size-6"
                                aria-hidden="true"
                            />
                        </div>
                    )}

                    <div className="min-w-0 flex-1">
                        <p
                            translate="no"
                            className="truncate text-base font-semibold tracking-tight text-foreground sm:text-lg"
                        >
                            {orgName}
                        </p>

                        {organization?.slogan &&
                            (organization.displaySettings
                                ?.show_slogan_on_intake ??
                                true) && (
                                <p className="mt-0.5 line-clamp-2 text-xs font-medium text-muted-foreground sm:text-sm">
                                    {organization.slogan}
                                </p>
                            )}

                        {(organization?.address ||
                            organization?.phone ||
                            organization?.contactEmail ||
                            subtitle) && (
                            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                {[
                                    organization?.address ?? subtitle,
                                    organization?.phone,
                                    organization?.contactEmail,
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </p>
                        )}
                    </div>
                </header>

                <main
                    id="intake-main"
                    className="overflow-hidden rounded-2xl border border-border/70 border-t-[3px] border-t-primary bg-card shadow-[var(--shadow-card)]"
                >
                    {children}
                </main>

                <footer className="flex items-center justify-between gap-3 px-2 text-xs text-muted-foreground">
                    <span>Encrypted digital intake</span>
                    <span
                        translate="no"
                        className="inline-flex items-center gap-1.5 font-medium text-foreground"
                    >
                        <AppLogoIcon className="size-4" aria-hidden="true" />
                        <span>Folix</span>
                    </span>
                </footer>
            </div>
        </div>
    );
}
