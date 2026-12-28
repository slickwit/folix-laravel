import { Head, Link, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    Building2,
    CheckCircle2,
    Clock,
    ExternalLink,
    Loader2,
    Mail,
    User,
} from 'lucide-react';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { login } from '@/routes';

type ActivateTrialProps = {
    status:
        'pending' | 'activated' | 'expired' | 'invalid' | 'already_registered';
    submitUrl: string;
    marketingUrl: string;
    trialDurationDays: number;
    trial: {
        businessName: string;
        ownerName: string;
        email: string;
        expiresAt: string;
    } | null;
};

export default function ActivateTrial({
    status,
    submitUrl,
    marketingUrl,
    trialDurationDays,
    trial,
}: ActivateTrialProps) {
    const { data, setData, post, processing, errors } = useForm({
        password: '',
        password_confirmation: '',
    });

    const tokenError = (errors as Record<string, string | undefined>).token;

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        post(submitUrl, {
            preserveScroll: true,
        });
    };

    const isAlreadyActive =
        status === 'activated' || status === 'already_registered';

    return (
        <>
            <Head title="Activate your workspace" />

            {status !== 'pending' || !trial ? (
                <div className="flex flex-col gap-5">
                    {isAlreadyActive ? (
                        <Alert className="border-primary/30 bg-primary/10 text-foreground">
                            <CheckCircle2
                                aria-hidden="true"
                                className="text-primary"
                            />
                            <AlertTitle>
                                {status === 'activated'
                                    ? 'Workspace already activated'
                                    : 'Account already exists'}
                            </AlertTitle>
                            <AlertDescription className="text-muted-foreground">
                                {status === 'activated'
                                    ? 'This activation link has already been used. Sign in with your email and password to open your workspace.'
                                    : 'An account with this email address is already registered. Sign in to access your workspace.'}
                            </AlertDescription>
                        </Alert>
                    ) : (
                        <Alert
                            variant="destructive"
                            className="border-destructive/30 bg-status-danger text-status-danger-foreground"
                        >
                            {status === 'expired' ? (
                                <Clock aria-hidden="true" />
                            ) : (
                                <AlertCircle aria-hidden="true" />
                            )}
                            <AlertTitle>
                                {status === 'expired'
                                    ? 'Activation link expired'
                                    : 'Invalid activation link'}
                            </AlertTitle>
                            <AlertDescription>
                                {status === 'expired'
                                    ? 'For security, trial activation links expire after 24 hours. Request a fresh link to get started.'
                                    : 'We could not find a trial request matching this link. Check the URL in your email or request a fresh link.'}
                            </AlertDescription>
                        </Alert>
                    )}

                    {isAlreadyActive ? (
                        <Button asChild className="w-full cursor-pointer">
                            <Link href={login()}>Sign In</Link>
                        </Button>
                    ) : (
                        <div className="flex flex-col gap-2.5">
                            <Button asChild className="w-full cursor-pointer">
                                <a
                                    href={marketingUrl}
                                    rel="noopener noreferrer"
                                >
                                    <span>Request a Fresh Trial Link</span>
                                    <ExternalLink aria-hidden="true" />
                                </a>
                            </Button>
                            <Button
                                asChild
                                variant="outline"
                                className="w-full cursor-pointer"
                            >
                                <Link href={login()}>Sign In</Link>
                            </Button>
                        </div>
                    )}
                </div>
            ) : (
                <div className="flex flex-col gap-5">
                    <div className="rounded-xl border border-border/80 bg-muted/40 p-4 text-sm">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                    <Building2
                                        aria-hidden="true"
                                        className="size-3.5 shrink-0"
                                    />
                                    <span>Business</span>
                                </p>
                                <p className="mt-0.5 truncate text-base font-semibold text-foreground">
                                    {trial.businessName}
                                </p>
                            </div>
                            <Badge variant="info" className="shrink-0">
                                {trialDurationDays}-day free trial
                            </Badge>
                        </div>

                        <div className="mt-3 grid gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground sm:grid-cols-2">
                            <div className="min-w-0">
                                <p className="flex items-center gap-1.5">
                                    <User
                                        aria-hidden="true"
                                        className="size-3.5 shrink-0"
                                    />
                                    <span>Owner</span>
                                </p>
                                <p className="mt-0.5 truncate font-medium text-foreground">
                                    {trial.ownerName}
                                </p>
                            </div>
                            <div className="min-w-0">
                                <p className="flex items-center gap-1.5">
                                    <Mail
                                        aria-hidden="true"
                                        className="size-3.5 shrink-0"
                                    />
                                    <span>Email</span>
                                </p>
                                <p className="mt-0.5 truncate font-medium text-foreground">
                                    {trial.email}
                                </p>
                            </div>
                        </div>
                    </div>

                    {tokenError && (
                        <Alert
                            variant="destructive"
                            className="border-destructive/30 bg-status-danger text-status-danger-foreground"
                        >
                            <AlertCircle aria-hidden="true" />
                            <AlertDescription>{tokenError}</AlertDescription>
                        </Alert>
                    )}

                    <form
                        onSubmit={handleSubmit}
                        className="flex flex-col gap-4"
                    >
                        <div className="grid gap-2">
                            <Label htmlFor="activate-password">Password</Label>
                            <PasswordInput
                                id="activate-password"
                                name="password"
                                value={data.password}
                                onChange={(event) =>
                                    setData('password', event.target.value)
                                }
                                required
                                autoFocus
                                autoComplete="new-password"
                                placeholder="Create a strong password"
                            />
                            <InputError message={errors.password} />
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="activate-password-confirmation">
                                Confirm password
                            </Label>
                            <PasswordInput
                                id="activate-password-confirmation"
                                name="password_confirmation"
                                value={data.password_confirmation}
                                onChange={(event) =>
                                    setData(
                                        'password_confirmation',
                                        event.target.value,
                                    )
                                }
                                required
                                autoComplete="new-password"
                                placeholder="Confirm your password"
                            />
                            <InputError
                                message={errors.password_confirmation}
                            />
                        </div>

                        <Button
                            type="submit"
                            className="mt-2 w-full cursor-pointer"
                            disabled={processing}
                        >
                            {processing && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>Set Password &amp; Launch Workspace</span>
                        </Button>
                    </form>

                    <p className="text-center text-xs text-muted-foreground">
                        Already have an account?{' '}
                        <Link
                            href={login()}
                            className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-primary"
                        >
                            Sign in
                        </Link>
                    </p>
                </div>
            )}
        </>
    );
}

ActivateTrial.layout = {
    title: 'Activate your workspace',
    description: 'Set your password to launch your free trial',
};
