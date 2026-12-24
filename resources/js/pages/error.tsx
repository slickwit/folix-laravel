import { Head, Link, usePage } from '@inertiajs/react';
import {
    ArrowLeft,
    ShieldAlert,
    SearchX,
    ServerCrash,
    Wrench,
} from 'lucide-react';
import AppLogoIcon from '@/components/app-logo-icon';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { dashboard } from '@/routes';

type ErrorPageProps = {
    status: number;
};

const ERROR_CONTENT: Record<
    number,
    {
        title: string;
        description: string;
        icon: typeof ShieldAlert;
    }
> = {
    403: {
        title: 'Access Denied',
        description:
            'You do not have permission to view this page or perform this action. Contact your organization owner if you need access.',
        icon: ShieldAlert,
    },
    404: {
        title: 'Page Not Found',
        description:
            'The page or record you are looking for could not be found, or may belong to another organization.',
        icon: SearchX,
    },
    500: {
        title: 'Something Went Wrong',
        description:
            'An unexpected error occurred on our end. Please try again in a moment.',
        icon: ServerCrash,
    },
    503: {
        title: 'Temporarily Unavailable',
        description:
            'Folix is undergoing brief maintenance or is temporarily busy. Please try again shortly.',
        icon: Wrench,
    },
};

export default function ErrorPage({ status }: ErrorPageProps) {
    const { auth } = usePage<{ auth?: { user?: unknown } }>().props;
    const isAuthenticated = Boolean(auth?.user);
    const content = ERROR_CONTENT[status] ?? {
        title: 'Unexpected Error',
        description: 'Something went wrong while loading this page.',
        icon: ServerCrash,
    };
    const Icon = content.icon;

    return (
        <>
            <Head title={`${status} — ${content.title}`} />

            <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12 text-foreground">
                <div className="mb-6 flex items-center gap-2.5">
                    <AppLogoIcon className="size-8" />
                    <span className="text-lg font-semibold tracking-tight">
                        Folix
                    </span>
                </div>

                <Card className="w-full max-w-md text-center">
                    <CardContent className="flex flex-col items-center gap-4 px-6 py-8">
                        <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                            <Icon aria-hidden="true" className="size-6" />
                        </div>

                        <div className="space-y-1.5">
                            <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase tabular-nums">
                                Error {status}
                            </p>
                            <h1 className="text-xl font-bold tracking-tight text-foreground">
                                {content.title}
                            </h1>
                            <p className="text-sm leading-relaxed text-muted-foreground">
                                {content.description}
                            </p>
                        </div>

                        <div className="pt-2">
                            <Button asChild>
                                <Link
                                    href={isAuthenticated ? dashboard() : '/'}
                                >
                                    <ArrowLeft aria-hidden="true" />
                                    <span>
                                        {isAuthenticated
                                            ? 'Back to Dashboard'
                                            : 'Back to Home'}
                                    </span>
                                </Link>
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
