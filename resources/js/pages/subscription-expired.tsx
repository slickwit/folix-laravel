import { Head, Link } from '@inertiajs/react';
import { Clock, LogOut, ShieldCheck } from 'lucide-react';
import AppLogoIcon from '@/components/app-logo-icon';
import { ImpersonationBanner } from '@/components/impersonation-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { logout } from '@/routes';

type SubscriptionExpiredProps = {
    organizationName: string;
    status: string;
    endedAt: string | null;
};

export default function SubscriptionExpired({
    organizationName,
    status,
    endedAt,
}: SubscriptionExpiredProps) {
    const isSuspended = status === 'suspended';

    return (
        <>
            <Head
                title={
                    isSuspended
                        ? 'Workspace Suspended'
                        : 'Trial / Subscription Expired'
                }
            />

            <ImpersonationBanner />

            <div className="flex min-h-dvh flex-col bg-background px-4 py-8 sm:px-6 lg:px-8">
                <header className="mx-auto flex w-full max-w-xl items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
                            <AppLogoIcon className="size-5 fill-current" />
                        </div>
                        <span className="text-lg font-semibold tracking-tight text-foreground">
                            Folix
                        </span>
                    </div>
                </header>

                <main className="mx-auto my-auto w-full max-w-xl py-8">
                    <Card className="text-center">
                        <CardHeader className="items-center">
                            <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                <Clock className="size-6" />
                            </div>
                            <Badge variant="warning" className="mb-1">
                                {isSuspended
                                    ? 'Suspended'
                                    : status === 'pending_trial'
                                      ? 'Trial Not Started'
                                      : 'Expired'}
                            </Badge>
                            <CardTitle className="text-2xl">
                                {isSuspended
                                    ? `${organizationName} is suspended`
                                    : `${organizationName} trial has ended`}
                            </CardTitle>
                            <CardDescription className="max-w-md">
                                {isSuspended
                                    ? 'Access to this workspace is currently paused. Please contact your Folix administrator or support to restore access.'
                                    : endedAt
                                      ? `Access ended on ${endedAt}. Your records and signed intake history are safely preserved.`
                                      : 'Your trial or subscription period has ended. Your records and signed intake history are safely preserved.'}
                            </CardDescription>
                        </CardHeader>

                        <CardContent>
                            <div className="flex items-center justify-center gap-2 rounded-lg border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
                                <ShieldCheck
                                    aria-hidden="true"
                                    className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                                />
                                <span>
                                    All client profiles, service history, and
                                    signed forms remain intact. Contact the
                                    workspace owner or Folix support to renew.
                                </span>
                            </div>
                        </CardContent>

                        <CardFooter className="justify-center">
                            <Button asChild variant="outline">
                                <Link href={logout()} method="post" as="button">
                                    <LogOut aria-hidden="true" />
                                    <span>Log out</span>
                                </Link>
                            </Button>
                        </CardFooter>
                    </Card>
                </main>
            </div>
        </>
    );
}
