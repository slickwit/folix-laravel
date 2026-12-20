import type { PropsWithChildren } from 'react';

export type IntakeOrganizationSummary = {
    name: string;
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
        <div className="min-h-dvh overflow-x-hidden bg-[#F6F8F7] px-3 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-[#10201E] sm:px-6 sm:pt-8 dark:bg-[#0E1514] dark:text-[#ECF3F2]">
            <a
                href="#intake-main"
                className="sr-only rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:outline-none"
            >
                Skip to intake form
            </a>

            <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 sm:gap-5">
                <header className="flex items-start gap-3.5 px-1 sm:px-0">
                    <div
                        aria-hidden="true"
                        translate="no"
                        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#0F766E] text-sm font-semibold tracking-tight text-white shadow-xs dark:bg-teal-600"
                    >
                        {monogram}
                    </div>

                    <div className="min-w-0 flex-1">
                        <p
                            translate="no"
                            className="truncate text-base font-semibold tracking-tight text-[#10201E] sm:text-lg dark:text-[#ECF3F2]"
                        >
                            {orgName}
                        </p>

                        {(organization?.address || subtitle) && (
                            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#4E6360] sm:text-sm dark:text-[#97ACA8]">
                                {organization?.address ?? subtitle}
                            </p>
                        )}
                    </div>
                </header>

                <main
                    id="intake-main"
                    className="overflow-hidden rounded-2xl border border-[#DCE4E2] border-t-[3px] border-t-[#0F766E] bg-white shadow-xs dark:border-[#243331] dark:border-t-teal-500 dark:bg-[#141E1D]"
                >
                    {children}
                </main>

                <footer className="flex items-center justify-between gap-3 px-2 text-xs text-[#4E6360] dark:text-[#97ACA8]">
                    <span>Encrypted digital intake</span>
                    <span translate="no" className="font-medium">
                        Folix
                    </span>
                </footer>
            </div>
        </div>
    );
}
