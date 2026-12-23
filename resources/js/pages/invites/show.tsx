import { Head, Link, router, useForm } from '@inertiajs/react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { accept as acceptInvite } from '@/actions/App/Http/Controllers/OrganizationInvitationController';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { login, logout } from '@/routes';

type InviteShowProps = {
    status: 'invalid' | 'accepted' | 'revoked' | 'expired' | 'pending';
    token: string;
    invitation: {
        organizationName: string;
        email: string;
        role: string;
        roleLabel: string;
        expiresAt: string;
    } | null;
    accountMode: 'new' | 'existing_signed_in' | 'existing_needs_login';
    signedInEmail: string | null;
};

export default function InviteShow({
    status,
    token,
    invitation,
    accountMode,
    signedInEmail,
}: InviteShowProps) {
    const { data, setData, post, processing, errors } = useForm({
        name: '',
        password: '',
        password_confirmation: '',
    });

    const handleAcceptNew = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        post(acceptInvite.url(token));
    };

    const handleAcceptExisting = () => {
        post(acceptInvite.url(token));
    };

    const inviteError = (errors as Record<string, string | undefined>).invite;

    return (
        <>
            <Head title="Team invitation" />

            {status !== 'pending' || !invitation ? (
                <div className="flex flex-col gap-5">
                    <Alert
                        variant="destructive"
                        className="border-destructive/30 bg-status-danger text-status-danger-foreground"
                    >
                        <AlertCircle aria-hidden="true" />
                        <AlertTitle>
                            {status === 'accepted' &&
                                'Invitation already accepted'}
                            {status === 'revoked' && 'Invitation revoked'}
                            {status === 'expired' && 'Invitation expired'}
                            {status === 'invalid' && 'Invalid invitation link'}
                        </AlertTitle>
                        <AlertDescription>
                            {status === 'accepted' &&
                                'This single-use link has already been used. Sign in to access your workspace.'}
                            {status === 'revoked' &&
                                'An organization owner revoked this invitation. Ask them to send a new link if you still need access.'}
                            {status === 'expired' &&
                                'This invitation link has expired. Ask an organization owner to generate a fresh link.'}
                            {status === 'invalid' &&
                                'We could not find an invitation matching this link. Check the URL or ask an owner for a new link.'}
                        </AlertDescription>
                    </Alert>

                    <Button asChild className="w-full">
                        <Link href={login()}>Go to Sign In</Link>
                    </Button>
                </div>
            ) : (
                <div className="flex flex-col gap-5">
                    <div className="rounded-xl border bg-muted/40 p-4 text-sm">
                        <p className="text-muted-foreground">
                            You have been invited to join
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="text-base font-semibold text-foreground">
                                {invitation.organizationName}
                            </span>
                            <Badge variant="info">
                                {invitation.roleLabel}
                            </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                            Invited email:{' '}
                            <span className="font-medium text-foreground">
                                {invitation.email}
                            </span>
                        </p>
                    </div>

                    {inviteError && (
                        <Alert
                            variant="destructive"
                            className="border-destructive/30 bg-status-danger text-status-danger-foreground"
                        >
                            <AlertCircle aria-hidden="true" />
                            <AlertDescription>{inviteError}</AlertDescription>
                        </Alert>
                    )}

                    {accountMode === 'new' && (
                        <form
                            onSubmit={handleAcceptNew}
                            className="flex flex-col gap-4"
                        >
                            <div className="grid gap-2">
                                <Label htmlFor="invite-name">Full name</Label>
                                <Input
                                    id="invite-name"
                                    name="name"
                                    value={data.name}
                                    onChange={(event) =>
                                        setData('name', event.target.value)
                                    }
                                    required
                                    autoFocus
                                    autoComplete="name"
                                    placeholder="Your full name"
                                />
                                <InputError message={errors.name} />
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="invite-password">
                                    Create password
                                </Label>
                                <PasswordInput
                                    id="invite-password"
                                    name="password"
                                    value={data.password}
                                    onChange={(event) =>
                                        setData('password', event.target.value)
                                    }
                                    required
                                    autoComplete="new-password"
                                    placeholder="Create a password"
                                />
                                <InputError message={errors.password} />
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="invite-password-confirmation">
                                    Confirm password
                                </Label>
                                <PasswordInput
                                    id="invite-password-confirmation"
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
                                    placeholder="Confirm password"
                                />
                                <InputError
                                    message={errors.password_confirmation}
                                />
                            </div>

                            <Button
                                type="submit"
                                className="mt-2 w-full"
                                disabled={processing}
                            >
                                {processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>Join {invitation.organizationName}</span>
                            </Button>
                        </form>
                    )}

                    {accountMode === 'existing_signed_in' && (
                        <div className="flex flex-col gap-4">
                            <p className="flex items-center gap-2 text-sm text-muted-foreground">
                                <CheckCircle2
                                    aria-hidden="true"
                                    className="size-4 text-primary"
                                />
                                <span>
                                    Signed in as{' '}
                                    <strong className="font-medium text-foreground">
                                        {signedInEmail}
                                    </strong>
                                    .
                                </span>
                            </p>

                            <Button
                                type="button"
                                className="w-full"
                                disabled={processing}
                                onClick={handleAcceptExisting}
                            >
                                {processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>
                                    Accept &amp; Join{' '}
                                    {invitation.organizationName}
                                </span>
                            </Button>
                        </div>
                    )}

                    {accountMode === 'existing_needs_login' && (
                        <div className="flex flex-col gap-3">
                            <p className="text-sm text-muted-foreground">
                                An account already exists for{' '}
                                <strong className="font-medium text-foreground">
                                    {invitation.email}
                                </strong>
                                . Sign in with that account to accept this
                                invitation.
                            </p>

                            <Button asChild className="w-full">
                                <Link href={login()}>Sign In to Accept</Link>
                            </Button>

                            {signedInEmail && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="w-full"
                                    onClick={() => router.post(logout.url())}
                                >
                                    Sign out of {signedInEmail}
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </>
    );
}

InviteShow.layout = {
    title: 'Team invitation',
    description: 'Accept your invitation to access the workspace',
};
