import { Head, router, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    Check,
    Copy,
    Loader2,
    MailPlus,
    Trash2,
    UserMinus,
} from 'lucide-react';
import { useState } from 'react';
import {
    removeMember,
    revokeInvite,
    storeInvite,
    updateRole,
} from '@/actions/App/Http/Controllers/Settings/TeamController';
import Heading from '@/components/heading';
import InputError from '@/components/input-error';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { cn } from '@/lib/utils';
import type {
    OrganizationRoleValue,
    RoleOption,
    TeamInvitationItem,
    TeamMemberItem,
} from '@/types';

type TeamPageProps = {
    members: TeamMemberItem[];
    invitations: TeamInvitationItem[];
    ownerCount: number;
    availableRoles: RoleOption[];
    highlightedMemberId?: number | null;
};

export default function TeamSettings({
    members,
    invitations,
    availableRoles,
    highlightedMemberId = null,
}: TeamPageProps) {
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [removeTarget, setRemoveTarget] = useState<TeamMemberItem | null>(
        null,
    );
    const [isMutating, setIsMutating] = useState(false);
    const [actionErrors, setActionErrors] = useState<Record<string, string>>(
        {},
    );

    const { data, setData, post, processing, errors, reset } = useForm<{
        email: string;
        role: OrganizationRoleValue;
    }>({
        email: '',
        role: 'staff',
    });

    const handleCreateInvite = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setActionErrors({});

        post(storeInvite.url(), {
            preserveScroll: true,
            onSuccess: () => {
                reset('email');
                setData('role', 'staff');
            },
        });
    };

    const handleCopyInvite = async (invitation: TeamInvitationItem) => {
        if (!navigator.clipboard) {
            return;
        }

        await navigator.clipboard.writeText(invitation.url);
        setCopiedId(invitation.id);
        window.setTimeout(() => setCopiedId(null), 2000);
    };

    const handleRevokeInvite = (invitation: TeamInvitationItem) => {
        setIsMutating(true);
        setActionErrors({});

        router.delete(revokeInvite.url(invitation.id), {
            preserveScroll: true,
            onError: (errs) => setActionErrors(errs),
            onFinish: () => setIsMutating(false),
        });
    };

    const handleRoleChange = (
        member: TeamMemberItem,
        nextRole: OrganizationRoleValue,
    ) => {
        if (member.role === nextRole) {
            return;
        }

        setIsMutating(true);
        setActionErrors({});

        router.patch(
            updateRole.url(member.id),
            { role: nextRole },
            {
                preserveScroll: true,
                onError: (errs) => setActionErrors(errs),
                onFinish: () => setIsMutating(false),
            },
        );
    };

    const confirmRemoveMember = () => {
        if (!removeTarget) {
            return;
        }

        setIsMutating(true);
        setActionErrors({});

        router.delete(removeMember.url(removeTarget.id), {
            preserveScroll: true,
            onError: (errs) => setActionErrors(errs),
            onFinish: () => {
                setIsMutating(false);
                setRemoveTarget(null);
            },
        });
    };

    const bannerError =
        actionErrors.role ?? actionErrors.member ?? actionErrors.invitation;

    return (
        <>
            <Head title="Team & staff settings" />

            <h1 className="sr-only">Team and staff settings</h1>

            <div className="space-y-6">
                <Heading
                    variant="small"
                    title="Team / Staff"
                    description="Invite team members by shareable link and manage owner or staff permissions"
                />

                {bannerError && (
                    <Alert
                        variant="destructive"
                        className="border-destructive/30 bg-status-danger text-status-danger-foreground"
                    >
                        <AlertCircle aria-hidden="true" />
                        <AlertTitle>Action blocked</AlertTitle>
                        <AlertDescription>{bannerError}</AlertDescription>
                    </Alert>
                )}

                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">
                            Invite a team member
                        </CardTitle>
                        <CardDescription>
                            Generates a secure, single-use link valid for 7
                            days. Works even without email/SMTP or public
                            registration enabled.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form
                            onSubmit={handleCreateInvite}
                            className="flex flex-col gap-4 sm:flex-row sm:items-end"
                        >
                            <div className="grid flex-1 gap-2">
                                <Label htmlFor="invite-email">
                                    Email address
                                </Label>
                                <Input
                                    id="invite-email"
                                    type="email"
                                    value={data.email}
                                    onChange={(event) =>
                                        setData('email', event.target.value)
                                    }
                                    placeholder="staff@example.com"
                                    required
                                />
                                <InputError message={errors.email} />
                            </div>

                            <div className="grid gap-2 sm:w-36">
                                <Label htmlFor="invite-role">Role</Label>
                                <select
                                    id="invite-role"
                                    value={data.role}
                                    onChange={(event) =>
                                        setData(
                                            'role',
                                            event.target
                                                .value as OrganizationRoleValue,
                                        )
                                    }
                                    className="flex h-9 w-full rounded-lg border border-input bg-card px-3 py-1 text-base text-foreground shadow-2xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
                                >
                                    {availableRoles.map((option) => (
                                        <option
                                            key={option.value}
                                            value={option.value}
                                        >
                                            {option.label}
                                        </option>
                                    ))}
                                </select>
                                <InputError message={errors.role} />
                            </div>

                            <Button
                                type="submit"
                                data-tour="settings-team-invite"
                                disabled={processing}
                            >
                                {processing ? (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                ) : (
                                    <MailPlus aria-hidden="true" />
                                )}
                                <span>Create Invite Link</span>
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">
                            Pending invitations ({invitations.length})
                        </CardTitle>
                        <CardDescription>
                            Copy and share an invite link directly with the
                            invited person.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {invitations.length === 0 ? (
                            <p className="py-4 text-center text-sm text-muted-foreground">
                                No pending invitations.
                            </p>
                        ) : (
                            <ul className="divide-y divide-dashed">
                                {invitations.map((invitation) => (
                                    <li
                                        key={invitation.id}
                                        className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="min-w-0 space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="truncate text-sm font-medium text-foreground">
                                                        {invitation.email}
                                                    </span>
                                                    <Badge
                                                        variant={
                                                            invitation.role ===
                                                            'owner'
                                                                ? 'tagAccent'
                                                                : 'tag'
                                                        }
                                                    >
                                                        {invitation.role ===
                                                        'owner'
                                                            ? 'Owner'
                                                            : 'Staff'}
                                                    </Badge>
                                                </div>
                                                <p className="text-xs text-muted-foreground tabular-nums">
                                                    Expires{' '}
                                                    <FormattedTimestamp
                                                        iso={
                                                            invitation.expiresAt
                                                        }
                                                    />
                                                    {invitation.invitedByName
                                                        ? ` · Invited by ${invitation.invitedByName}`
                                                        : ''}
                                                </p>
                                            </div>

                                            <div className="flex shrink-0 items-center gap-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() =>
                                                        handleCopyInvite(
                                                            invitation,
                                                        )
                                                    }
                                                >
                                                    {copiedId ===
                                                    invitation.id ? (
                                                        <Check aria-hidden="true" />
                                                    ) : (
                                                        <Copy aria-hidden="true" />
                                                    )}
                                                    <span>
                                                        {copiedId ===
                                                        invitation.id
                                                            ? 'Copied Link'
                                                            : 'Copy Invite Link'}
                                                    </span>
                                                </Button>

                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    disabled={isMutating}
                                                    onClick={() =>
                                                        handleRevokeInvite(
                                                            invitation,
                                                        )
                                                    }
                                                >
                                                    <Trash2 aria-hidden="true" />
                                                    <span>Revoke</span>
                                                </Button>
                                            </div>
                                        </div>

                                        <div className="rounded-md border border-dashed bg-muted/40 px-2.5 py-1.5 font-mono text-xs break-all text-muted-foreground">
                                            {invitation.url}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">
                            Members ({members.length})
                        </CardTitle>
                        <CardDescription>
                            Owners have full access to settings, intake forms,
                            and payment void/replace actions. Staff can manage
                            daily records and confirm payments.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <ul className="divide-y divide-dashed">
                            {members.map((member) => (
                                <li
                                    key={member.id}
                                    className={cn(
                                        'flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between',
                                        highlightedMemberId === member.id &&
                                            'rounded-lg border border-emerald-500/40 bg-emerald-500/[0.06] px-3 py-3 first:pt-3 last:pb-3',
                                    )}
                                >
                                    <div className="min-w-0 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="truncate text-sm font-medium text-foreground">
                                                {member.name}
                                            </span>
                                            {member.isCurrentUser && (
                                                <Badge variant="tag">You</Badge>
                                            )}
                                            <Badge
                                                variant={
                                                    member.role === 'owner'
                                                        ? 'tagAccent'
                                                        : 'tag'
                                                }
                                            >
                                                {member.role === 'owner'
                                                    ? 'Owner'
                                                    : 'Staff'}
                                            </Badge>
                                        </div>
                                        <p className="truncate text-xs text-muted-foreground">
                                            {member.email}
                                        </p>
                                        {member.isLastOwner && (
                                            <p className="text-xs text-muted-foreground">
                                                Last remaining owner — promote
                                                another member before changing
                                                or removing.
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex shrink-0 items-center gap-2">
                                        <select
                                            aria-label={`Role for ${member.name}`}
                                            value={member.role}
                                            disabled={
                                                isMutating || member.isLastOwner
                                            }
                                            onChange={(event) =>
                                                handleRoleChange(
                                                    member,
                                                    event.target
                                                        .value as OrganizationRoleValue,
                                                )
                                            }
                                            className="flex h-9 rounded-lg border border-input bg-card px-2.5 py-1 text-base text-foreground shadow-2xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 md:text-sm dark:bg-input/30"
                                        >
                                            {availableRoles.map((option) => (
                                                <option
                                                    key={option.value}
                                                    value={option.value}
                                                >
                                                    {option.label}
                                                </option>
                                            ))}
                                        </select>

                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            disabled={
                                                isMutating || member.isLastOwner
                                            }
                                            onClick={() =>
                                                setRemoveTarget(member)
                                            }
                                        >
                                            <UserMinus aria-hidden="true" />
                                            <span>Remove</span>
                                        </Button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </CardContent>
                </Card>
            </div>

            <Dialog
                open={removeTarget !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setRemoveTarget(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Remove {removeTarget?.name}?</DialogTitle>
                        <DialogDescription>
                            They will immediately lose access to this
                            organization’s workspace. Historical records they
                            created remain preserved.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setRemoveTarget(null)}
                            disabled={isMutating}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={confirmRemoveMember}
                            disabled={isMutating}
                        >
                            {isMutating ? 'Removing…' : 'Remove Member'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
