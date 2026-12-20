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
};

export type WorkspaceOrganizationProp = {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    defaultCurrency: string | null;
    presetKey: string | null;
    labels: WorkspaceLabels;
    verticalConfig: Record<string, unknown> | null;
};

export type DirectoryClient = {
    id: string;
    displayName: string;
    phone: string | null;
    email: string | null;
    metadata: MetadataMap | null;
    isArchived: boolean;
    archivedAt: string | null;
    serviceRecordsCount: number;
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

export type ClientDetail = {
    id: string;
    displayName: string;
    phone: string | null;
    email: string | null;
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
        metadata?: Record<string, unknown> | null;
    };
    changedByName: string;
    changedAt: string;
};

export type ServiceRecordItem = {
    id: string;
    title: string;
    summary: string | null;
    notes: string | null;
    occurredAt: string;
    occurredAtLocal: string;
    metadata: MetadataMap | null;
    recordedByName: string | null;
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
