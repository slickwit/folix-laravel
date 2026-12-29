import { usePage } from '@inertiajs/react';
import type {
    WorkspaceLabels,
    WorkspaceOrganizationProp,
    WorkspacePermissions,
    WorkspaceSidebarCounts,
} from '@/types';

const DEFAULT_LABELS: WorkspaceLabels = {
    organization: 'Organization',
    client: 'Client',
    clients: 'Clients',
    serviceRecord: 'Service Record',
    serviceRecords: 'Service Records',
    intakeForm: 'Intake Form',
    intakeSubmission: 'Intake Submission',
    receivables: 'Payer Receivables',
};

const DEFAULT_PAYMENT_METHODS: Record<string, string> = {
    cash: 'Cash',
    gcash: 'GCash',
    bank_transfer: 'Bank transfer',
    card: 'Card',
    other: 'Other',
};

const DEFAULT_PERMISSIONS: WorkspacePermissions = {
    manageClients: false,
    manageServiceRecords: false,
    managePayments: false,
    createPayments: false,
    confirmPayments: false,
    manageOrganization: false,
    manageTeam: false,
    manageIntakeForms: false,
    voidOrReplacePayments: false,
    deleteAttachments: false,
    viewActivityLog: false,
    viewReports: false,
    manageServiceCatalog: false,
    manageAppointments: false,
};

const DEFAULT_SIDEBAR_COUNTS: WorkspaceSidebarCounts = {
    unlinkedCheckIns: 0,
    dueFollowUps: 0,
    todayAppointments: 0,
    pendingReceivables: 0,
    pendingBookings: 0,
};

export function useWorkspaceOrganization(): {
    organization: WorkspaceOrganizationProp | null;
    labels: WorkspaceLabels;
    paymentMethods: Record<string, string>;
    permissions: WorkspacePermissions;
    sidebarCounts: WorkspaceSidebarCounts;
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
        sidebarCounts: organization?.sidebarCounts ?? DEFAULT_SIDEBAR_COUNTS,
        isOwner: organization?.currentRole === 'owner',
    };
}
