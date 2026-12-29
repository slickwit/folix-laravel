export type MetadataScalar = string | number | boolean | null;
export type MetadataLeaf = MetadataScalar | MetadataScalar[];
export type MetadataNested = Record<string, MetadataLeaf>;
export type MetadataSection = Record<string, MetadataLeaf | MetadataNested>;
export type MetadataMap = Record<
    string,
    MetadataLeaf | MetadataNested | MetadataSection
>;

export type WorkspaceLabels = {
    organization: string;
    client: string;
    clients: string;
    serviceRecord: string;
    serviceRecords: string;
    intakeForm: string;
    intakeSubmission: string;
    receivables: string;
    provider?: string;
};

export type OrganizationRoleValue = 'owner' | 'staff';

export type WorkspacePermissions = {
    manageClients: boolean;
    manageServiceRecords: boolean;
    managePayments: boolean;
    createPayments: boolean;
    confirmPayments: boolean;
    manageOrganization: boolean;
    manageTeam: boolean;
    manageIntakeForms: boolean;
    voidOrReplacePayments: boolean;
    deleteAttachments: boolean;
    viewActivityLog: boolean;
    viewReports: boolean;
    manageServiceCatalog: boolean;
    manageAppointments: boolean;
};

export type ServiceCatalogItem = {
    id: string;
    name: string;
    category: string | null;
    description: string | null;
    defaultPriceMinor: number;
    defaultPriceFormatted: string;
    defaultDurationMinutes: number | null;
    defaultSummary?: string | null;
    defaultDetailedNotes?: string | null;
    defaultFollowUpDays?: number | null;
    defaultFollowUpNote?: string | null;
    isActive: boolean;
};

export type WorkspaceSidebarCounts = {
    unlinkedCheckIns: number;
    dueFollowUps: number;
    todayAppointments: number;
    pendingReceivables: number;
    pendingBookings?: number;
};

export type WorkspaceSubscription = {
    status: 'pending_trial' | 'trialing' | 'active' | 'expired' | 'suspended';
    planTier: 'free_trial' | 'standard' | 'pilot' | string;
    trialDaysRemaining: number | null;
    endsAt: string | null;
};

export type OrganizationDisplaySettings = {
    show_slogan_on_intake: boolean;
    show_slogan_on_qr: boolean;
    show_slogan_on_prints: boolean;
    show_slogan_in_sidebar: boolean;
};

export type WorkspaceOrganizationProp = {
    id: string;
    name: string;
    slogan?: string | null;
    contactEmail?: string | null;
    address?: string | null;
    phone?: string | null;
    acceptsThirdPartyPayers?: boolean;
    isVatRegistered?: boolean;
    enabledModules?: string[];
    entitledModules?: string[];
    displaySettings?: OrganizationDisplaySettings;
    logoUrl?: string | null;
    logoThumbUrl?: string | null;
    logoHeaderUrl?: string | null;
    slug: string;
    timezone: string;
    defaultCurrency: string | null;
    presetKey: string | null;
    currentRole: OrganizationRoleValue | null;
    permissions: WorkspacePermissions;
    sidebarCounts?: WorkspaceSidebarCounts;
    subscription?: WorkspaceSubscription;
    labels: WorkspaceLabels;
    paymentMethods: Record<string, string>;
    verticalConfig: Record<string, unknown> | null;
};

export type DirectoryClient = {
    id: string;
    displayName: string;
    phone: string | null;
    email: string | null;
    importantAlerts?: string | null;
    metadata: MetadataMap | null;
    isArchived: boolean;
    archivedAt: string | null;
    serviceRecordsCount: number;
    balanceDueMinor?: number;
    lastServiceAt: string | null;
};

export type PaginatedClients = {
    data: DirectoryClient[];
    currentPage: number;
    lastPage: number;
    perPage: number;
    total: number;
    from: number | null;
    to: number | null;
    prevPageUrl: string | null;
    nextPageUrl: string | null;
};

export type ClientAttachmentItem = {
    id: number;
    name: string;
    fileName: string;
    mimeType: string;
    size: number;
    isImage: boolean;
    uploadedByName: string | null;
    createdAt: string | null;
    viewUrl: string;
    downloadUrl: string;
};

export type ClientDetail = {
    id: string;
    displayName: string;
    phone: string | null;
    email: string | null;
    importantAlerts?: string | null;
    metadata: MetadataMap | null;
    isArchived: boolean;
    archivedAt: string | null;
    createdAt: string | null;
};

export type ServiceRecordRevisionItem = {
    id: string;
    previousValues: {
        client_id?: string;
        title?: string;
        summary?: string | null;
        notes?: string | null;
        occurred_at?: string;
        next_follow_up_at?: string | null;
        follow_up_note?: string | null;
        billed_amount_minor?: number | null;
        metadata?: Record<string, unknown> | null;
    };
    changedByName: string;
    changedAt: string;
};

export type ProviderOption = {
    id: string;
    name: string;
};

export type ServiceRecordAttachmentItem = {
    id: number;
    name: string;
    fileName: string;
    caption: string | null;
    mimeType: string;
    size: number;
    isImage: boolean;
    uploadedByName: string | null;
    createdAt: string | null;
    viewUrl: string;
    thumbUrl: string;
    downloadUrl: string;
};

export type ServiceRecordItem = {
    id: string;
    serviceCatalogItemId: string | null;
    defaultPriceFormatted: string | null;
    billedAmountMinor?: number | null;
    billedAmountFormatted?: string | null;
    grossAmountMinor?: number | null;
    grossAmountFormatted?: string | null;
    discountType?:
        'none' | 'fixed' | 'percentage' | 'senior_citizen' | 'pwd' | string;
    discountValue?: number | null;
    vatExemptAmountMinor?: number;
    discountAmountMinor?: number;
    isVatExemptApplied?: boolean;
    discountIdNumber?: string | null;
    discountReason?: string | null;
    confirmedPaidMinor?: number;
    pendingAmountMinor?: number;
    balanceDueMinor?: number;
    billingStatus?: 'no_charge' | 'paid' | 'partial' | 'unpaid';
    suggestedPaymentFormatted?: string | null;
    title: string;
    summary: string | null;
    notes: string | null;
    occurredAt: string;
    occurredAtLocal: string;
    nextFollowUpAt: string | null;
    followUpNote: string | null;
    followUpCompletedAt: string | null;
    metadata: MetadataMap | null;
    recordedByName: string | null;
    assignedUserId?: string | null;
    assignedUserName?: string | null;
    summarySentAt?: string | null;
    summarySentCount?: number;
    summaryLastChannel?: string | null;
    summaryLastRecipient?: string | null;
    isFullyPaid?: boolean;
    attachments?: ServiceRecordAttachmentItem[];
    revisions: ServiceRecordRevisionItem[];
};

export type SuggestedClientData = {
    displayName: string;
    phone: string;
    email: string;
    metadata: MetadataMap | null;
};

export type IntakeAnswerSection = {
    key: string;
    title: string;
    items: Array<{
        key: string;
        label: string;
        displayValue: string;
    }>;
};

export type IntakeSubmissionLinkHistoryItem = {
    id: string;
    previousClientId: string | null;
    previousClientName: string | null;
    clientId: string;
    clientName: string | null;
    changedByName: string;
    changedAt: string;
};

export type IntakeSubmissionItem = {
    id: string;
    formName: string;
    versionNumber: number | null;
    submittedAt: string;
    consentedAt: string | null;
    signerName: string | null;
    signerRelationship: string | null;
    hasSignatureRecord: boolean;
    hasSignatureImage: boolean;
    suggestedClient: SuggestedClientData;
    linkedClient: {
        id: string;
        displayName: string;
        isArchived: boolean;
    } | null;
    consentSnapshot: {
        title?: string | null;
        text: string;
        required: boolean;
        signatureRequired: boolean;
    } | null;
    sections: IntakeAnswerSection[];
    linkHistory: IntakeSubmissionLinkHistoryItem[];
};

export type LinkableClient = {
    id: string;
    displayName: string;
    phone: string | null;
};

export type PaymentServiceRecordOption = {
    id: string;
    title: string;
    occurredAt: string;
    defaultPriceFormatted?: string | null;
    suggestedAmountFormatted?: string | null;
    billedAmountMinor?: number;
    confirmedPaidMinor?: number;
    pendingAmountMinor?: number;
    balanceDueMinor?: number;
};

export type PaymentClientOption = {
    id: string;
    displayName: string;
    phone: string | null;
    isArchived: boolean;
    serviceRecords: PaymentServiceRecordOption[];
};

export type PaymentItem = {
    id: string;
    clientId: string;
    clientName: string | null;
    clientEmail?: string | null;
    clientPhone?: string | null;
    serviceRecordId: string | null;
    serviceRecordTitle: string | null;
    serviceRecordBilledMinor?: number | null;
    serviceRecordConfirmedPaidMinor?: number | null;
    counterSaleId?: string | null;
    counterSaleSlipNumber?: string | null;
    amountMinor: number;
    amountFormatted: string;
    currency: string;
    method: string;
    methodLabel: string;
    payerType: 'client' | 'third_party' | null;
    payerName: string | null;
    status: 'pending' | 'confirmed' | 'failed' | 'voided';
    providerReference: string | null;
    paidAt: string | null;
    paidAtLocal: string | null;
    lastReceiptSentAt?: string | null;
    createdAt: string | null;
    replacesPaymentId: string | null;
    voidedAt: string | null;
    voidedByName: string | null;
    voidReason: string | null;
};

export type DashboardRange = '7d' | '30d' | 'month';

export type DashboardMethodTotal = {
    key: string;
    label: string;
    totalMinor: number;
    count: number;
    sharePercent: number;
};

export type DashboardTrendPoint = {
    date: string;
    label: string;
    revenueMinor: number;
    revenueMajor: number;
    visitsCount: number;
};

export type DashboardAttentionCheckIn = {
    id: string;
    displayName: string;
    phone: string | null;
    formName: string;
    submittedAt: string;
};

export type DashboardAttentionFollowUp = {
    id: string;
    clientId: string;
    clientName: string;
    clientPhone: string | null;
    title: string;
    nextFollowUpAt: string;
    followUpNote: string | null;
    bucket: 'overdue' | 'due_today';
};

export type DashboardAttentionPayment = {
    id: string;
    clientId: string;
    clientName: string;
    serviceRecordTitle: string | null;
    amountMinor: number;
    currency: string;
    methodLabel: string;
    payerName: string | null;
    createdAt: string | null;
};

export type FollowUpBucket = 'overdue' | 'due_today' | 'upcoming';

export type FollowUpItem = {
    id: string;
    clientId: string;
    clientName: string;
    clientPhone: string | null;
    title: string;
    occurredAtLocal: string;
    nextFollowUpAt: string;
    followUpNote: string | null;
    bucket: FollowUpBucket;
};

export type FinancialReportMethodRow = {
    key: string;
    label: string;
    confirmedCount: number;
    confirmedTotalMinor: number;
    pendingCount: number;
    pendingTotalMinor: number;
    sharePercent: number;
};

export type FinancialReportPayerRow = {
    payerName: string;
    confirmedCount: number;
    confirmedTotalMinor: number;
    pendingCount: number;
    pendingTotalMinor: number;
    totalMinor: number;
};

export type FinancialReportDailyRow = {
    date: string;
    label: string;
    visitsCount: number;
    confirmedCount: number;
    confirmedTotalMinor: number;
    pendingTotalMinor: number;
    voidedCount: number;
};

export type FinancialReportTopProduct = {
    productId: string;
    name: string;
    sku: string | null;
    unitsSold: number;
    revenueCentavos: number;
    cogsCentavos: number | null;
    grossProfitCentavos: number | null;
    marginPercent: number | null;
};

export type InventoryAlertCounts = {
    lowStockCount: number;
    outOfStockCount: number;
};

export type FinancialReportRetailSummary = {
    showSection: boolean;
    canViewCost: boolean;
    completedSlipsCount: number;
    voidedSlipsCount: number;
    retailGrossCentavos: number;
    retailVatExemptCentavos: number;
    retailDiscountsCentavos: number;
    retailRevenueCentavos: number;
    retailCogsCentavos: number | null;
    retailGrossProfitCentavos: number | null;
    retailMarginPercent: number | null;
    topProducts: FinancialReportTopProduct[];
    inventoryAlerts: InventoryAlertCounts | null;
};

export type FinancialReportData = {
    filters: {
        preset: 'today' | 'this_week' | 'this_month' | 'last_month' | 'custom';
        date_from: string;
        date_to: string;
    };
    periodLabel: string;
    currency: string;
    timezone: string;
    generatedAtFormatted: string;
    summary: {
        confirmedTotalMinor: number;
        confirmedCount: number;
        serviceRevenueCentavos?: number;
        retailRevenueCentavos?: number;
        totalCollectedCentavos?: number;
        pendingTotalMinor: number;
        pendingCount: number;
        voidedTotalMinor: number;
        voidedCount: number;
        serviceRecordsCount: number;
        submissionsCount: number;
    };
    retail?: FinancialReportRetailSummary;
    methodBreakdown: FinancialReportMethodRow[];
    payerBreakdown: FinancialReportPayerRow[];
    dailyBreakdown: FinancialReportDailyRow[];
};

export type DashboardSummary = {
    range: DashboardRange;
    rangeLabel: string;
    comparisonLabel: string;
    todayLabel: string;
    todayDateLocal: string;
    timezone: string;
    currency: string;
    defaultPaidAtLocal: string;
    confirmedTotalMinor: number;
    confirmedCount: number;
    serviceRevenueCentavos?: number;
    retailRevenueCentavos?: number;
    showRetailBreakdown?: boolean;
    inventoryAlerts?: InventoryAlertCounts | null;
    previousConfirmedTotalMinor: number;
    revenueDeltaPercent: number | null;
    pendingTotalMinor: number;
    pendingCount: number;
    serviceRecordsCount: number;
    previousServiceRecordsCount: number;
    submissionsCount: number;
    previousSubmissionsCount: number;
    unlinkedIntakeCount: number;
    trend: DashboardTrendPoint[];
    byMethod: DashboardMethodTotal[];
    needsAttention: {
        unlinkedCheckIns: {
            count: number;
            items: DashboardAttentionCheckIn[];
        };
        dueFollowUps: {
            count: number;
            overdueCount: number;
            dueTodayCount: number;
            items: DashboardAttentionFollowUp[];
        };
        pendingPayments: {
            count: number;
            totalMinor: number;
            items: DashboardAttentionPayment[];
        };
    };
    publicIntakeUrl: string | null;
    publicIntakeQrSvg: string | null;
    publicIntakeFormName: string | null;
    showOnboarding?: boolean;
    onboarding?: {
        hasCatalogItems: boolean;
        hasPublishedForm: boolean;
        hasAppointmentOrClient: boolean;
    } | null;
};

export type OnboardingChecklist = {
    has_intake_submission: boolean;
    has_client: boolean;
    has_appointment: boolean;
    has_service_record: boolean;
    has_payment: boolean;
};

export type IntakeFieldType =
    | 'text'
    | 'tel'
    | 'email'
    | 'date'
    | 'textarea'
    | 'select'
    | 'checkbox'
    | 'checkbox_group'
    | 'yes_no';

export type IntakeFieldOption = {
    value: string;
    label: string;
};

export type IntakeFieldDefinition = {
    key: string;
    type: IntakeFieldType;
    label: string;
    required: boolean;
    placeholder?: string;
    help_text?: string;
    maps_to?: string;
    options?: IntakeFieldOption[];
};

export type IntakeSectionDefinition = {
    key: string;
    title: string;
    description?: string;
    fields: IntakeFieldDefinition[];
};

export type IntakeFormDefinition = {
    sections: IntakeSectionDefinition[];
};

export type IntakeConsentConfig = {
    title: string;
    text: string;
    required: boolean;
    signatureRequired: boolean;
};

export type IntakeFormStatus = 'draft' | 'published' | 'closed';

export type IntakeFormVersionItem = {
    id: string;
    versionNumber: number;
    name: string;
    publishedAt: string | null;
    submissionsCount: number;
    fieldCount: number;
    definition: IntakeFormDefinition;
    consentConfig: IntakeConsentConfig | null;
};

export type IntakeFormListItem = {
    id: string;
    name: string;
    status: IntakeFormStatus;
    currentVersionNumber: number | null;
    totalSubmissionsCount: number;
    isAcceptingSubmissions: boolean;
};

export type IntakeFormDetail = {
    id: string;
    name: string;
    status: IntakeFormStatus;
    publicToken: string;
    publicIntakeUrl: string;
    publicIntakeQrSvg: string;
    isAcceptingSubmissions: boolean;
    isExpired: boolean;
    publishedAt: string | null;
    expiresAt: string | null;
    currentVersionNumber: number | null;
    totalSubmissionsCount: number;
    definition: IntakeFormDefinition;
    consentConfig: IntakeConsentConfig | null;
    versions: IntakeFormVersionItem[];
};

export type OrganizationSettingsDetail = {
    id: string;
    name: string;
    slogan?: string | null;
    contactEmail?: string | null;
    address?: string | null;
    acceptsThirdPartyPayers?: boolean;
    isVatRegistered?: boolean;
    enabledModules?: string[];
    entitledModules?: string[];
    displaySettings?: OrganizationDisplaySettings;
    logoUrl?: string | null;
    logoThumbUrl?: string | null;
    logoHeaderUrl?: string | null;
    slug: string;
    timezone: string;
    defaultCurrency: string;
    presetKey: string | null;
    presetLabel: string;
    labels: WorkspaceLabels;
};

export type TimezoneOption = {
    value: string;
    label: string;
};

export type RoleOption = {
    value: OrganizationRoleValue;
    label: string;
};

export type TeamMemberItem = {
    id: number;
    name: string;
    email: string;
    role: OrganizationRoleValue;
    joinedAt: string | null;
    isCurrentUser: boolean;
    isLastOwner: boolean;
};

export type TeamInvitationItem = {
    id: string;
    email: string;
    role: OrganizationRoleValue;
    url: string;
    expiresAt: string;
    createdAt: string | null;
    invitedByName: string | null;
};
