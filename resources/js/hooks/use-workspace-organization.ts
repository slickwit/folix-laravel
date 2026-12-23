import { usePage } from '@inertiajs/react';
import type {
    WorkspaceLabels,
    WorkspaceOrganizationProp,
    WorkspacePermissions,
} from '@/types';

const DEFAULT_LABELS: WorkspaceLabels = {
    organization: 'Organization',
    client: 'Client',
    clients: 'Clients',
    serviceRecord: 'Service Record',
    serviceRecords: 'Service Records',
    intakeForm: 'Intake Form',
    intakeSubmission: 'Intake Submission',
};

const DEFAULT_PAYMENT_METHODS: Record<string, string> = {
    cash: 'Cash',
    gcash: 'GCash',
    bank_transfer: 'Bank transfer',
    card: 'Card',
    other: 'Other',
};

const DEFAULT_PERMISSIONS: WorkspacePermissions = {
    manageOrganization: false,
    manageTeam: false,
    manageIntakeForms: false,
    voidOrReplacePayments: false,
    deleteAttachments: false,
    viewActivityLog: false,
};

export function useWorkspaceOrganization(): {
    organization: WorkspaceOrganizationProp | null;
    labels: WorkspaceLabels;
    paymentMethods: Record<string, string>;
    permissions: WorkspacePermissions;
    isOwner: boolean;
} {
    const page = usePage<{
        workspaceOrganization?: WorkspaceOrganizationProp | null;
    }>();
    const organization = page.props.workspaceOrganization ?? null;

    return {
        organization,
        labels: organization?.labels ?? DEFAULT_LABELS,
        paymentMethods: organization?.paymentMethods ?? DEFAULT_PAYMENT_METHODS,
        permissions: organization?.permissions ?? DEFAULT_PERMISSIONS,
        isOwner: organization?.currentRole === 'owner',
    };
}
