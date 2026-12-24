import { router, usePage } from '@inertiajs/react';
import { Eye, Loader2, LogOut } from 'lucide-react';
import { useState } from 'react';
import { leave as leaveImpersonation } from '@/actions/App/Http/Controllers/ImpersonationController';
import { Button } from '@/components/ui/button';

export function ImpersonationBanner() {
    const { impersonation } = usePage().props;
    const [leaving, setLeaving] = useState(false);

    if (!impersonation?.active) {
        return null;
    }

    const handleExit = () => {
        if (leaving) {
            return;
        }

        setLeaving(true);
        router.post(
            leaveImpersonation.url(),
            {},
            {
                onFinish: () => setLeaving(false),
            },
        );
    };

    return (
        <div
            role="region"
            aria-label="Active View As support session"
            className="sticky top-0 z-40 border-b border-amber-400/40 bg-amber-950 px-4 py-2 text-xs text-amber-50 shadow-xs print:hidden"
        >
            <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5">
                <div className="flex min-w-0 items-start gap-2 sm:items-center">
                    <Eye
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-amber-300 sm:mt-0"
                    />
                    <p className="leading-snug">
                        Viewing as{' '}
                        <strong className="font-semibold text-white">
                            {impersonation.target_user_name}
                        </strong>{' '}
                        <span className="text-amber-200">
                            ({impersonation.target_role})
                        </span>{' '}
                        in{' '}
                        <strong className="font-semibold text-white">
                            {impersonation.organization_name}
                        </strong>{' '}
                        <span className="hidden text-amber-200/90 sm:inline">
                            — actions are logged with support attribution.
                        </span>
                    </p>
                </div>

                <Button
                    type="button"
                    size="sm"
                    onClick={handleExit}
                    disabled={leaving}
                    className="h-8 w-full shrink-0 bg-amber-400 px-3 text-xs font-semibold text-amber-950 hover:bg-amber-300 sm:h-7 sm:w-auto sm:px-2.5"
                >
                    {leaving ? (
                        <Loader2
                            aria-hidden="true"
                            className="size-3.5 animate-spin"
                        />
                    ) : (
                        <LogOut aria-hidden="true" className="size-3.5" />
                    )}
                    <span>Exit View As</span>
                </Button>
            </div>
        </div>
    );
}
