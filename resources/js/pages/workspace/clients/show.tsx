import {
    Head,
    Link,
    router,
    setLayoutProps,
    useForm,
    usePage,
} from '@inertiajs/react';
import {
    AlertTriangle,
    Archive,
    ArchiveRestore,
    ArrowLeft,
    CalendarClock,
    Check,
    ChevronDown,
    ChevronUp,
    FileCheck2,
    History,
    Link2,
    Loader2,
    Mail,
    Pencil,
    Phone,
    Plus,
    Printer,
    QrCode,
    ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    destroy as restoreClient,
    store as archiveClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientArchiveController';
import {
    payments as printClientPayments,
    profile as printClientProfile,
} from '@/actions/App/Http/Controllers/Workspace/ClientPrintController';
import {
    index as clientsIndex,
    show as showClient,
    updateAlerts as updateClientAlerts,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import {
    store as storeServiceRecord,
    update as updateServiceRecord,
} from '@/actions/App/Http/Controllers/Workspace/ClientServiceRecordController';
import { update as linkSubmissionClient } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionClientLinkController';
import { show as printIntakeSubmission } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionPrintController';
import { show as showSignature } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionSignatureController';
import { show as printServiceRecord } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordPrintController';
import { complete as completeFollowUp } from '@/routes/workspace/service-records/follow-up';
import { ClientAlertBanner } from '@/components/client-alert-banner';
import { DentalClientSummary } from '@/components/modules/dental/dental-client-summary';
import { DentalServiceRecordBadge } from '@/components/modules/dental/dental-service-record-badge';
import { DentalServiceRecordFields } from '@/components/modules/dental/dental-service-record-fields';
import { parseDentalConfig } from '@/components/modules/dental/types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    SendServiceRecordDialog,
    type SendSummaryTarget,
} from '@/components/send-service-record-dialog';
import { ServiceRecordAttachments } from '@/components/service-record-attachments';
import { ClientAttachmentsCard } from '@/components/workspace/client-attachments-card';
import { ClientFormDialog } from '@/components/workspace/client-form-dialog';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { IntakeQrDialog } from '@/components/workspace/intake-qr-dialog';
import { IntakeSubmissionDrawer } from '@/components/workspace/intake-submission-drawer';
import { PaymentFormDialog } from '@/components/workspace/payment-form-dialog';
import { PaymentLedgerList } from '@/components/workspace/payment-ledger-list';
import {
    ConfirmPaymentDialog,
    ReplacePaymentDialog,
    VoidPaymentDialog,
} from '@/components/workspace/payment-lifecycle-dialogs';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import {
    calculateDiscount,
    DISCOUNT_OPTIONS,
    formatDiscountBadgeLabel,
    getDiscountValidationError,
    parseMajorToMinorHalfUp,
    type DiscountType,
} from '@/lib/discount-calculator';
import type {
    ClientAttachmentItem,
    ClientDetail,
    IntakeSubmissionItem,
    MetadataMap,
    PaymentItem,
    PaymentServiceRecordOption,
    ProviderOption,
    ServiceCatalogItem,
    ServiceRecordItem,
} from '@/types';

type ClientShowProps = {
    client: ClientDetail & { hasSignedIntake?: boolean };
    publicIntakeUrl?: string | null;
    publicIntakeQrSvg?: string | null;
    publicIntakeFormName?: string | null;
    serviceRecords: ServiceRecordItem[];
    serviceCatalogItems: ServiceCatalogItem[];
    providers: ProviderOption[];
    balanceSummary?: {
        totalBilledMinor: number;
        totalConfirmedPaidMinor: number;
        totalPendingMinor: number;
        balanceDueMinor: number;
    };
    payments: PaymentItem[];
    attachments: ClientAttachmentItem[];
    currency: string;
    intakeSubmissions: IntakeSubmissionItem[];
    unlinkedSubmissions: IntakeSubmissionItem[];
    defaultOccurredAtLocal: string;
    defaultPaidAtLocal: string;
    prefillAppointment?: PrefillAppointment | null;
    initialAction?: 'log_service' | null;
    is_tour_preview?: boolean;
};

type PrefillAppointment = {
    id: string;
    serviceCatalogItemId: string | null;
    assignedUserId?: string | null;
    title: string;
};

type ServiceRecordFormValues = {
    appointment_id: string;
    service_catalog_item_id: string;
    assigned_user_id: string;
    billed_amount: string;
    discount_type: DiscountType;
    discount_value: string;
    discount_id_number: string;
    discount_reason: string;
    title: string;
    occurred_at: string;
    summary: string;
    notes: string;
    next_follow_up_at: string;
    follow_up_note: string;
    metadata: MetadataMap | null;
};

function ServiceRecordComposer({
    clientId,
    defaultOccurredAtLocal,
    existingRecord,
    prefillAppointment,
    serviceCatalogItems,
    providers,
    providerLabel,
    defaultProviderId,
    currency,
    isDental,
    verticalConfig,
    serviceRecordLabel,
    inDialog = false,
    onClose,
}: {
    clientId: string;
    defaultOccurredAtLocal: string;
    existingRecord?: ServiceRecordItem;
    prefillAppointment?: PrefillAppointment | null;
    serviceCatalogItems: ServiceCatalogItem[];
    providers: ProviderOption[];
    providerLabel: string;
    defaultProviderId: string;
    currency: string;
    isDental: boolean;
    verticalConfig: Record<string, unknown> | null;
    serviceRecordLabel: string;
    inDialog?: boolean;
    onClose: () => void;
}) {
    const isRevising = existingRecord !== undefined;
    const autoFilledFieldsRef = useRef<Set<string>>(new Set());

    const addDaysToLocalDate = (
        dateTimeLocal: string,
        days: number,
    ): string => {
        const datePart = dateTimeLocal.split('T')[0];
        if (!datePart) {
            return '';
        }
        const [year, month, day] = datePart.split('-').map(Number);
        if (!year || !month || !day) {
            return '';
        }
        const utcDate = new Date(Date.UTC(year, month - 1, day + days));
        const y = utcDate.getUTCFullYear();
        const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
        const d = String(utcDate.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    };

    const handleSelectOnFocus = (
        fieldName: string,
        element: HTMLInputElement | HTMLTextAreaElement,
        singleShot = false,
    ) => {
        if (
            !autoFilledFieldsRef.current.has(fieldName) ||
            element.value.trim() === ''
        ) {
            return;
        }
        window.requestAnimationFrame(() => {
            element.select();
        });
        if (singleShot) {
            autoFilledFieldsRef.current.delete(fieldName);
        }
    };
    const dentalConfig = isDental ? parseDentalConfig(verticalConfig) : null;
    const defaultProcedureKey = dentalConfig
        ? (Object.keys(dentalConfig.procedures)[0] ?? 'consultation')
        : '';
    const defaultDentalTitle = dentalConfig
        ? (dentalConfig.procedures[defaultProcedureKey] ?? '')
        : '';

    const [titleCustomized, setTitleCustomized] = useState(
        Boolean(existingRecord || prefillAppointment),
    );
    const prefillCatalogItem = prefillAppointment?.serviceCatalogItemId
        ? serviceCatalogItems.find(
              (item) => item.id === prefillAppointment.serviceCatalogItemId,
          )
        : undefined;

    const { organization } = useWorkspaceOrganization();
    const { data, setData, post, patch, processing, errors } =
        useForm<ServiceRecordFormValues>({
            appointment_id: prefillAppointment?.id ?? '',
            service_catalog_item_id:
                existingRecord?.serviceCatalogItemId ??
                prefillAppointment?.serviceCatalogItemId ??
                '',
            assigned_user_id:
                existingRecord !== undefined
                    ? (existingRecord.assignedUserId ?? '')
                    : (prefillAppointment?.assignedUserId ?? defaultProviderId),
            billed_amount:
                existingRecord?.grossAmountFormatted ??
                existingRecord?.billedAmountFormatted ??
                (prefillCatalogItem
                    ? (prefillCatalogItem.defaultPriceMinor / 100).toFixed(2)
                    : ''),
            discount_type:
                (existingRecord?.discountType as DiscountType) ?? 'none',
            discount_value:
                existingRecord?.discountValue !== null &&
                existingRecord?.discountValue !== undefined
                    ? String(existingRecord.discountValue)
                    : '',
            discount_id_number: existingRecord?.discountIdNumber ?? '',
            discount_reason: existingRecord?.discountReason ?? '',
            title:
                existingRecord?.title ??
                prefillAppointment?.title ??
                (isDental ? defaultDentalTitle : ''),
            occurred_at:
                existingRecord?.occurredAtLocal ?? defaultOccurredAtLocal,
            summary: existingRecord?.summary ?? '',
            notes: existingRecord?.notes ?? '',
            next_follow_up_at: existingRecord?.nextFollowUpAt ?? '',
            follow_up_note: existingRecord?.followUpNote ?? '',
            metadata:
                existingRecord?.metadata ??
                (isDental
                    ? {
                          dental: {
                              procedure: defaultProcedureKey,
                              teeth: [],
                              surfaces: [],
                              findings: null,
                          },
                      }
                    : null),
        });

    const discountGrossMinor = parseMajorToMinorHalfUp(data.billed_amount);
    const discountValidationError = getDiscountValidationError({
        grossAmountMinor: discountGrossMinor,
        discountType: data.discount_type,
        rawDiscountValue: data.discount_value,
    });

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (discountValidationError !== null) {
            return;
        }

        if (isRevising && existingRecord) {
            patch(
                updateServiceRecord.url({
                    client: clientId,
                    serviceRecord: existingRecord.id,
                }),
                {
                    preserveScroll: true,
                    onSuccess: () => onClose(),
                },
            );
            return;
        }

        post(storeServiceRecord.url(clientId), {
            preserveScroll: true,
            onSuccess: () => onClose(),
        });
    };

    const clientError = (errors as Record<string, string | undefined>).client;

    const handleCatalogChange = (value: string) => {
        const nextId = value === 'custom' ? '' : value;
        const chosen = serviceCatalogItems.find((item) => item.id === nextId);

        if (chosen) {
            setTitleCustomized(true);
        }

        const matchedProcedureEntry =
            chosen && isDental && dentalConfig
                ? Object.entries(dentalConfig.procedures).find(
                      ([, label]) =>
                          label.trim().toLowerCase() ===
                          chosen.name.trim().toLowerCase(),
                  )
                : undefined;

        const autoFilled = autoFilledFieldsRef.current;

        setData((previous) => {
            const nextMetadata =
                matchedProcedureEntry &&
                previous.metadata &&
                typeof previous.metadata.dental === 'object' &&
                previous.metadata.dental !== null &&
                !Array.isArray(previous.metadata.dental)
                    ? {
                          ...previous.metadata,
                          dental: {
                              ...previous.metadata.dental,
                              procedure: matchedProcedureEntry[0],
                          },
                      }
                    : previous.metadata;

            if (!chosen) {
                return {
                    ...previous,
                    service_catalog_item_id: nextId,
                    metadata: nextMetadata,
                };
            }

            const canOverwrite = (field: string, currentValue: string) =>
                autoFilled.has(field) || currentValue.trim() === '';

            const nextTitle = canOverwrite('title', previous.title)
                ? chosen.name
                : previous.title;
            if (nextTitle === chosen.name) {
                autoFilled.add('title');
            }

            const formattedPrice = (chosen.defaultPriceMinor / 100).toFixed(2);
            const nextBilled = canOverwrite(
                'billed_amount',
                previous.billed_amount,
            )
                ? formattedPrice
                : previous.billed_amount;
            if (nextBilled === formattedPrice) {
                autoFilled.add('billed_amount');
            }

            const defaultSummary = chosen.defaultSummary?.trim() ?? '';
            const nextSummary =
                defaultSummary !== '' &&
                canOverwrite('summary', previous.summary)
                    ? defaultSummary
                    : previous.summary;
            if (defaultSummary !== '' && nextSummary === defaultSummary) {
                autoFilled.add('summary');
            }

            const defaultNotes = chosen.defaultDetailedNotes?.trim() ?? '';
            const nextNotes =
                defaultNotes !== '' && canOverwrite('notes', previous.notes)
                    ? defaultNotes
                    : previous.notes;
            if (defaultNotes !== '' && nextNotes === defaultNotes) {
                autoFilled.add('notes');
            }

            const defaultFollowUpNote =
                chosen.defaultFollowUpNote?.trim() ?? '';
            const nextFollowUpNote =
                defaultFollowUpNote !== '' &&
                canOverwrite('follow_up_note', previous.follow_up_note)
                    ? defaultFollowUpNote
                    : previous.follow_up_note;
            if (
                defaultFollowUpNote !== '' &&
                nextFollowUpNote === defaultFollowUpNote
            ) {
                autoFilled.add('follow_up_note');
            }

            const suggestedFollowUpDate =
                chosen.defaultFollowUpDays && chosen.defaultFollowUpDays > 0
                    ? addDaysToLocalDate(
                          previous.occurred_at,
                          chosen.defaultFollowUpDays,
                      )
                    : '';
            const nextFollowUpDate =
                suggestedFollowUpDate !== '' &&
                canOverwrite('next_follow_up_at', previous.next_follow_up_at)
                    ? suggestedFollowUpDate
                    : previous.next_follow_up_at;
            if (
                suggestedFollowUpDate !== '' &&
                nextFollowUpDate === suggestedFollowUpDate
            ) {
                autoFilled.add('next_follow_up_at');
            }

            return {
                ...previous,
                service_catalog_item_id: nextId,
                title: nextTitle,
                billed_amount: nextBilled,
                summary: nextSummary,
                notes: nextNotes,
                follow_up_note: nextFollowUpNote,
                next_follow_up_at: nextFollowUpDate,
                metadata: nextMetadata,
            };
        });
    };

    const formContent = (
        <form
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-col gap-4"
        >
            {!inDialog && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-foreground">
                        {isRevising
                            ? `Revise ${serviceRecordLabel}`
                            : `Log ${serviceRecordLabel}`}
                    </h3>
                    {isRevising && (
                        <span className="text-xs text-muted-foreground">
                            Previous values are retained in revision history
                        </span>
                    )}
                </div>
            )}

            {clientError && (
                <p role="alert" className="text-sm text-destructive">
                    {clientError}
                </p>
            )}

            <div
                className={
                    serviceCatalogItems.length > 0
                        ? 'grid grid-cols-1 gap-4 sm:grid-cols-2'
                        : 'flex flex-col gap-1.5'
                }
            >
                {serviceCatalogItems.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                        <Label
                            htmlFor={`sr-catalog-${existingRecord?.id ?? 'new'}`}
                        >
                            Catalog Service (optional)
                        </Label>
                        <Select
                            value={data.service_catalog_item_id || 'custom'}
                            onValueChange={handleCatalogChange}
                        >
                            <SelectTrigger
                                id={`sr-catalog-${existingRecord?.id ?? 'new'}`}
                                className="h-10 w-full"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="custom">
                                    None / Custom
                                </SelectItem>
                                {serviceCatalogItems.map((item) => (
                                    <SelectItem key={item.id} value={item.id}>
                                        {item.name} (
                                        {formatMinorAmount(
                                            item.defaultPriceMinor,
                                            currency,
                                        )}
                                        )
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {errors.service_catalog_item_id && (
                            <p className="text-xs text-destructive">
                                {errors.service_catalog_item_id}
                            </p>
                        )}
                    </div>
                )}

                <div className="flex flex-col gap-1.5">
                    <Label
                        htmlFor={`sr-provider-${existingRecord?.id ?? 'new'}`}
                    >
                        Assigned {providerLabel} (optional)
                    </Label>
                    <Select
                        value={data.assigned_user_id || 'unassigned'}
                        onValueChange={(value) =>
                            setData(
                                'assigned_user_id',
                                value === 'unassigned' ? '' : value,
                            )
                        }
                    >
                        <SelectTrigger
                            id={`sr-provider-${existingRecord?.id ?? 'new'}`}
                            className="h-10 w-full"
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="unassigned">
                                Unassigned
                            </SelectItem>
                            {providers.map((member) => (
                                <SelectItem key={member.id} value={member.id}>
                                    {member.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {errors.assigned_user_id && (
                        <p className="text-xs text-destructive">
                            {errors.assigned_user_id}
                        </p>
                    )}
                </div>
            </div>

            {isDental && (
                <DentalServiceRecordFields
                    metadata={data.metadata}
                    verticalConfig={verticalConfig}
                    errors={errors as Record<string, string | undefined>}
                    onChange={(nextMetadata, suggestedTitle) => {
                        setData((previous) => ({
                            ...previous,
                            metadata: nextMetadata,
                            title:
                                suggestedTitle && !titleCustomized
                                    ? suggestedTitle
                                    : previous.title,
                        }));
                    }}
                />
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`sr-title-${existingRecord?.id ?? 'new'}`}>
                        Title
                        <span aria-hidden="true" className="text-destructive">
                            *
                        </span>
                    </Label>
                    <Input
                        id={`sr-title-${existingRecord?.id ?? 'new'}`}
                        name="title"
                        type="text"
                        required
                        autoComplete="off"
                        autoCapitalize="words"
                        placeholder={`${serviceRecordLabel} title…`}
                        value={data.title}
                        onChange={(event) => {
                            autoFilledFieldsRef.current.delete('title');
                            setTitleCustomized(true);
                            setData('title', event.target.value);
                        }}
                        onFocus={(event) =>
                            handleSelectOnFocus('title', event.currentTarget)
                        }
                        className="h-10"
                    />
                    {errors.title && (
                        <p className="text-xs text-destructive">
                            {errors.title}
                        </p>
                    )}
                </div>

                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label
                        htmlFor={`sr-occurred-${existingRecord?.id ?? 'new'}`}
                    >
                        Date &amp; Time Occurred
                        <span aria-hidden="true" className="text-destructive">
                            *
                        </span>
                    </Label>
                    <Input
                        id={`sr-occurred-${existingRecord?.id ?? 'new'}`}
                        name="occurred_at"
                        type="datetime-local"
                        required
                        value={data.occurred_at}
                        onChange={(event) =>
                            setData('occurred_at', event.target.value)
                        }
                        className="h-10"
                    />
                    {errors.occurred_at && (
                        <p className="text-xs text-destructive">
                            {errors.occurred_at}
                        </p>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`sr-billed-${existingRecord?.id ?? 'new'}`}>
                        Gross Fee ({currency}) (optional)
                    </Label>
                    <Input
                        id={`sr-billed-${existingRecord?.id ?? 'new'}`}
                        name="billed_amount"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        placeholder="0.00 (unbilled / free)"
                        value={data.billed_amount}
                        onChange={(event) => {
                            autoFilledFieldsRef.current.delete('billed_amount');
                            setData('billed_amount', event.target.value);
                        }}
                        onFocus={(event) =>
                            handleSelectOnFocus(
                                'billed_amount',
                                event.currentTarget,
                            )
                        }
                        className="h-10 tabular-nums"
                    />
                    {errors.billed_amount && (
                        <p className="text-xs text-destructive">
                            {errors.billed_amount}
                        </p>
                    )}
                </div>

                <div className="flex flex-col gap-1.5">
                    <Label
                        htmlFor={`sr-discount-type-${existingRecord?.id ?? 'new'}`}
                    >
                        Discount
                    </Label>
                    <Select
                        value={data.discount_type}
                        onValueChange={(value) => {
                            const nextType = value as DiscountType;
                            setData((prev) => ({
                                ...prev,
                                discount_type: nextType,
                                discount_value:
                                    nextType === 'senior_citizen' ||
                                    nextType === 'pwd'
                                        ? '20'
                                        : nextType === 'none'
                                          ? ''
                                          : prev.discount_value,
                                discount_id_number:
                                    nextType === 'senior_citizen' ||
                                    nextType === 'pwd'
                                        ? prev.discount_id_number
                                        : '',
                                discount_reason:
                                    nextType === 'fixed' ||
                                    nextType === 'percentage'
                                        ? prev.discount_reason
                                        : '',
                            }));
                        }}
                    >
                        <SelectTrigger
                            id={`sr-discount-type-${existingRecord?.id ?? 'new'}`}
                            className="h-10 w-full"
                        >
                            <SelectValue placeholder="None" />
                        </SelectTrigger>
                        <SelectContent>
                            {DISCOUNT_OPTIONS.map((option) => (
                                <SelectItem
                                    key={option.value}
                                    value={option.value}
                                >
                                    {option.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {errors.discount_type && (
                        <p className="text-xs text-destructive">
                            {errors.discount_type}
                        </p>
                    )}
                </div>
            </div>

            {(data.discount_type === 'fixed' ||
                data.discount_type === 'percentage') && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                        <Label
                            htmlFor={`sr-discount-value-${existingRecord?.id ?? 'new'}`}
                        >
                            {data.discount_type === 'fixed'
                                ? `Discount Amount (${currency})`
                                : 'Discount Rate (%)'}
                        </Label>
                        <Input
                            id={`sr-discount-value-${existingRecord?.id ?? 'new'}`}
                            name="discount_value"
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            min="0"
                            max={
                                data.discount_type === 'percentage'
                                    ? '100'
                                    : undefined
                            }
                            placeholder={
                                data.discount_type === 'fixed' ? '0.00' : '10'
                            }
                            value={data.discount_value}
                            onChange={(event) =>
                                setData('discount_value', event.target.value)
                            }
                            className="h-10 tabular-nums"
                        />
                        {(discountValidationError || errors.discount_value) && (
                            <p className="text-xs text-destructive">
                                {discountValidationError ??
                                    errors.discount_value}
                            </p>
                        )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <Label
                            htmlFor={`sr-discount-reason-${existingRecord?.id ?? 'new'}`}
                        >
                            Reason / Promo Note (optional)
                        </Label>
                        <Input
                            id={`sr-discount-reason-${existingRecord?.id ?? 'new'}`}
                            name="discount_reason"
                            maxLength={120}
                            placeholder="e.g., Holiday promo"
                            value={data.discount_reason}
                            onChange={(event) =>
                                setData('discount_reason', event.target.value)
                            }
                            className="h-10"
                        />
                        {errors.discount_reason && (
                            <p className="text-xs text-destructive">
                                {errors.discount_reason}
                            </p>
                        )}
                    </div>
                </div>
            )}

            {(data.discount_type === 'senior_citizen' ||
                data.discount_type === 'pwd') && (
                <div className="flex flex-col gap-1.5">
                    <Label
                        htmlFor={`sr-discount-id-${existingRecord?.id ?? 'new'}`}
                    >
                        {data.discount_type === 'senior_citizen'
                            ? 'OSCA ID # (optional)'
                            : 'PWD ID # (optional)'}
                    </Label>
                    <Input
                        id={`sr-discount-id-${existingRecord?.id ?? 'new'}`}
                        name="discount_id_number"
                        maxLength={64}
                        placeholder="Enter ID number for reference"
                        value={data.discount_id_number}
                        onChange={(event) =>
                            setData('discount_id_number', event.target.value)
                        }
                        className="h-10 sm:max-w-xs"
                    />
                    {errors.discount_id_number && (
                        <p className="text-xs text-destructive">
                            {errors.discount_id_number}
                        </p>
                    )}
                </div>
            )}

            {(() => {
                if (discountValidationError !== null) {
                    return null;
                }
                const grossMinor = discountGrossMinor;
                if (data.discount_type === 'none' || grossMinor <= 0) {
                    return null;
                }
                const isStatutory =
                    data.discount_type === 'senior_citizen' ||
                    data.discount_type === 'pwd';
                const effectiveVatRegistered =
                    existingRecord &&
                    isStatutory &&
                    existingRecord.discountType === data.discount_type &&
                    existingRecord.grossAmountMinor === grossMinor
                        ? Boolean(existingRecord.isVatExemptApplied)
                        : Boolean(organization?.isVatRegistered);
                const parsedVal =
                    data.discount_value.trim() !== ''
                        ? Number.parseFloat(data.discount_value)
                        : null;
                const preview = calculateDiscount({
                    grossAmountMinor: grossMinor,
                    discountType: data.discount_type,
                    discountValue:
                        parsedVal !== null && Number.isFinite(parsedVal)
                            ? parsedVal
                            : 0,
                    isVatRegistered: effectiveVatRegistered,
                });

                return (
                    <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3 text-xs tabular-nums">
                        <div className="flex items-center justify-between gap-2 text-muted-foreground">
                            <span>Gross Fee</span>
                            <span>
                                {formatMinorAmount(
                                    preview.grossAmountMinor,
                                    currency,
                                )}
                            </span>
                        </div>
                        {preview.isVatExemptApplied &&
                            preview.vatExemptAmountMinor > 0 && (
                                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                                    <span>Less 12% VAT Exempt</span>
                                    <span>
                                        -
                                        {formatMinorAmount(
                                            preview.vatExemptAmountMinor,
                                            currency,
                                        )}
                                    </span>
                                </div>
                            )}
                        <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-400">
                            <span>
                                Less Discount (
                                {formatDiscountBadgeLabel(
                                    preview.discountType,
                                    preview.discountValue,
                                    preview.discountAmountMinor,
                                    currency,
                                ) ?? 'Discount'}
                                )
                            </span>
                            <span>
                                -
                                {formatMinorAmount(
                                    preview.discountAmountMinor,
                                    currency,
                                )}
                            </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t pt-1.5 text-sm font-semibold text-foreground">
                            <span>Net Payable</span>
                            <span>
                                {formatMinorAmount(
                                    preview.netAmountMinor,
                                    currency,
                                )}
                            </span>
                        </div>
                    </div>
                );
            })()}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label
                        htmlFor={`sr-followup-date-${existingRecord?.id ?? 'new'}`}
                    >
                        Next follow-up (optional)
                    </Label>
                    <Input
                        id={`sr-followup-date-${existingRecord?.id ?? 'new'}`}
                        name="next_follow_up_at"
                        type="date"
                        value={data.next_follow_up_at}
                        onChange={(event) => {
                            autoFilledFieldsRef.current.delete(
                                'next_follow_up_at',
                            );
                            setData('next_follow_up_at', event.target.value);
                        }}
                        className="h-10"
                    />
                    {errors.next_follow_up_at && (
                        <p className="text-xs text-destructive">
                            {errors.next_follow_up_at}
                        </p>
                    )}
                </div>
            </div>

            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`sr-summary-${existingRecord?.id ?? 'new'}`}>
                    Summary
                </Label>
                <Input
                    id={`sr-summary-${existingRecord?.id ?? 'new'}`}
                    name="summary"
                    type="text"
                    autoComplete="off"
                    autoCapitalize="sentences"
                    placeholder="Concise outcome or visit summary…"
                    value={data.summary}
                    onChange={(event) => {
                        autoFilledFieldsRef.current.delete('summary');
                        setData('summary', event.target.value);
                    }}
                    onFocus={(event) =>
                        handleSelectOnFocus('summary', event.currentTarget)
                    }
                    className="h-10"
                />
                {errors.summary && (
                    <p className="text-xs text-destructive">{errors.summary}</p>
                )}
            </div>

            <div className="flex flex-col gap-1.5">
                <Label
                    htmlFor={`sr-followup-note-${existingRecord?.id ?? 'new'}`}
                >
                    Follow-up note (optional)
                </Label>
                <Input
                    id={`sr-followup-note-${existingRecord?.id ?? 'new'}`}
                    name="follow_up_note"
                    type="text"
                    autoCapitalize="sentences"
                    maxLength={500}
                    placeholder="e.g. Check suture healing or crown fitting"
                    value={data.follow_up_note}
                    onChange={(event) => {
                        autoFilledFieldsRef.current.delete('follow_up_note');
                        setData('follow_up_note', event.target.value);
                    }}
                    onFocus={(event) =>
                        handleSelectOnFocus(
                            'follow_up_note',
                            event.currentTarget,
                        )
                    }
                    className="h-10"
                />
                {errors.follow_up_note && (
                    <p className="text-xs text-destructive">
                        {errors.follow_up_note}
                    </p>
                )}
            </div>

            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`sr-notes-${existingRecord?.id ?? 'new'}`}>
                    Detailed Notes
                </Label>
                <Textarea
                    id={`sr-notes-${existingRecord?.id ?? 'new'}`}
                    name="notes"
                    rows={3}
                    autoComplete="off"
                    placeholder="Additional service or follow-up notes…"
                    value={data.notes}
                    onChange={(event) => {
                        autoFilledFieldsRef.current.delete('notes');
                        setData('notes', event.target.value);
                    }}
                    onFocus={(event) =>
                        handleSelectOnFocus('notes', event.currentTarget, true)
                    }
                />
                {errors.notes && (
                    <p className="text-xs text-destructive">{errors.notes}</p>
                )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                    type="button"
                    variant="outline"
                    onClick={onClose}
                    disabled={processing}
                >
                    Cancel
                </Button>

                <Button
                    type="submit"
                    disabled={processing || discountValidationError !== null}
                >
                    {processing && (
                        <Loader2 aria-hidden="true" className="animate-spin" />
                    )}
                    <span>
                        {processing
                            ? 'Saving…'
                            : isRevising
                              ? 'Save Revision'
                              : `Save ${serviceRecordLabel}`}
                    </span>
                </Button>
            </div>
        </form>
    );

    if (inDialog) {
        return formContent;
    }

    return (
        <Card>
            <CardContent>{formContent}</CardContent>
        </Card>
    );
}

function ServiceRecordCard({
    clientId,
    record,
    isClientArchived,
    serviceCatalogItems,
    providers,
    providerLabel,
    defaultProviderId,
    currency,
    isDental,
    verticalConfig,
    serviceRecordLabel,
    defaultOccurredAtLocal,
    canCreatePayments,
    isTourPreview = false,
    onRecordPayment,
    onSendSummary,
}: {
    clientId: string;
    record: ServiceRecordItem;
    isClientArchived: boolean;
    serviceCatalogItems: ServiceCatalogItem[];
    providers: ProviderOption[];
    providerLabel: string;
    defaultProviderId: string;
    currency: string;
    isDental: boolean;
    verticalConfig: Record<string, unknown> | null;
    serviceRecordLabel: string;
    defaultOccurredAtLocal: string;
    canCreatePayments: boolean;
    isTourPreview?: boolean;
    onRecordPayment: (serviceRecordId: string) => void;
    onSendSummary: (record: ServiceRecordItem) => void;
}) {
    const [editing, setEditing] = useState(false);
    const [showRevisions, setShowRevisions] = useState(false);
    const [confirmingFollowUpDone, setConfirmingFollowUpDone] = useState(false);
    const [completingFollowUp, setCompletingFollowUp] = useState(false);

    if (editing) {
        return (
            <ServiceRecordComposer
                clientId={clientId}
                defaultOccurredAtLocal={defaultOccurredAtLocal}
                existingRecord={record}
                serviceCatalogItems={serviceCatalogItems}
                providers={providers}
                providerLabel={providerLabel}
                defaultProviderId={defaultProviderId}
                currency={currency}
                isDental={isDental}
                verticalConfig={verticalConfig}
                serviceRecordLabel={serviceRecordLabel}
                onClose={() => setEditing(false)}
            />
        );
    }

    return (
        <Card className="py-4">
            <CardContent className="flex flex-col gap-3 px-5">
                <div className="flex flex-col gap-2.5">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-foreground">
                                {record.title}
                            </h3>
                            {record.billingStatus &&
                                record.billingStatus !== 'no_charge' && (
                                    <Badge
                                        variant={
                                            record.billingStatus === 'paid'
                                                ? 'success'
                                                : record.billingStatus ===
                                                    'partial'
                                                  ? 'warning'
                                                  : 'danger'
                                        }
                                    >
                                        {record.billingStatus === 'paid'
                                            ? 'Paid'
                                            : record.billingStatus === 'partial'
                                              ? 'Partial'
                                              : 'Unpaid'}
                                    </Badge>
                                )}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            <FormattedTimestamp
                                iso={record.occurredAt}
                                className="font-medium tabular-nums"
                            />
                            {record.assignedUserName
                                ? ` — ${providerLabel}: ${record.assignedUserName}`
                                : ''}
                            {record.recordedByName
                                ? ` — Recorded by ${record.recordedByName}`
                                : ''}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        {!isClientArchived && canCreatePayments && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => onRecordPayment(record.id)}
                            >
                                <Plus aria-hidden="true" />
                                <span>Record Payment</span>
                            </Button>
                        )}

                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-tour={
                                isTourPreview
                                    ? 'sample-record-send-summary-btn'
                                    : undefined
                            }
                            onClick={() => onSendSummary(record)}
                        >
                            <Mail aria-hidden="true" />
                            <span>Send Summary</span>
                            {(record.summarySentCount ?? 0) > 0 && (
                                <Badge
                                    variant="secondary"
                                    className="ml-0.5 px-1.5 py-0 text-[10px]"
                                >
                                    Sent
                                </Badge>
                            )}
                        </Button>

                        {isTourPreview ? (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                    toast.info(
                                        'Sample preview mode — click Next in the walkthrough to continue.',
                                    )
                                }
                            >
                                <Printer aria-hidden="true" />
                                <span>Print Summary</span>
                            </Button>
                        ) : (
                            <Button asChild variant="outline" size="sm">
                                <Link href={printServiceRecord.url(record.id)}>
                                    <Printer aria-hidden="true" />
                                    <span>Print Summary</span>
                                </Link>
                            </Button>
                        )}

                        {!isClientArchived && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setEditing(true)}
                            >
                                <Pencil aria-hidden="true" />
                                <span>Revise</span>
                            </Button>
                        )}
                    </div>
                </div>

                {((record.billedAmountMinor ?? 0) > 0 ||
                    (record.confirmedPaidMinor ?? 0) > 0 ||
                    (record.pendingAmountMinor ?? 0) > 0) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-dashed bg-muted/30 px-3 py-1.5 text-xs tabular-nums">
                        {(record.billedAmountMinor ?? 0) > 0 && (
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                                Billed:{' '}
                                {record.discountType &&
                                    record.discountType !== 'none' &&
                                    (record.grossAmountMinor ?? 0) >
                                        (record.billedAmountMinor ?? 0) && (
                                        <span className="text-muted-foreground line-through">
                                            {formatMinorAmount(
                                                record.grossAmountMinor ?? 0,
                                                currency,
                                            )}
                                        </span>
                                    )}
                                <strong className="font-semibold text-foreground">
                                    {formatMinorAmount(
                                        record.billedAmountMinor ?? 0,
                                        currency,
                                    )}
                                </strong>
                                {record.discountType &&
                                    record.discountType !== 'none' && (
                                        <Badge
                                            variant="secondary"
                                            className="px-1.5 py-0 text-[10px]"
                                        >
                                            {formatDiscountBadgeLabel(
                                                record.discountType,
                                                record.discountValue,
                                                record.discountAmountMinor ?? 0,
                                                currency,
                                            )}
                                        </Badge>
                                    )}
                            </span>
                        )}
                        <span>
                            Paid:{' '}
                            <strong className="font-semibold text-emerald-600 dark:text-emerald-400">
                                {formatMinorAmount(
                                    record.confirmedPaidMinor ?? 0,
                                    currency,
                                )}
                            </strong>
                        </span>
                        {(record.pendingAmountMinor ?? 0) > 0 && (
                            <span className="text-amber-700 dark:text-amber-400">
                                Pending:{' '}
                                {formatMinorAmount(
                                    record.pendingAmountMinor ?? 0,
                                    currency,
                                )}
                            </span>
                        )}
                        {(record.billedAmountMinor ?? 0) > 0 && (
                            <span>
                                Balance Due:{' '}
                                <strong className="font-semibold text-foreground">
                                    {formatMinorAmount(
                                        record.balanceDueMinor ?? 0,
                                        currency,
                                    )}
                                </strong>
                            </span>
                        )}
                    </div>
                )}

                {isDental && (
                    <DentalServiceRecordBadge
                        metadata={record.metadata}
                        verticalConfig={verticalConfig}
                        hideFindingsIfMatchesSummary={record.summary}
                    />
                )}

                {record.summary && (
                    <p className="text-sm leading-relaxed text-foreground/90">
                        {record.summary}
                    </p>
                )}

                {record.notes && (
                    <p className="rounded-md border bg-muted/40 p-3 text-sm leading-relaxed whitespace-pre-line text-foreground/90">
                        {record.notes}
                    </p>
                )}

                {record.nextFollowUpAt && (
                    <div className="flex flex-col gap-2.5 rounded-md border bg-muted/30 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                            <CalendarClock
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-muted-foreground"
                            />
                            <span className="font-medium text-foreground tabular-nums">
                                Follow-up: {record.nextFollowUpAt}
                            </span>
                            {record.followUpCompletedAt ? (
                                <Badge variant="success">Done</Badge>
                            ) : (
                                <Badge variant="info">Scheduled</Badge>
                            )}
                            {record.followUpNote && (
                                <span className="text-muted-foreground">
                                    — {record.followUpNote}
                                </span>
                            )}
                        </div>

                        {!record.followUpCompletedAt && !isClientArchived && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 shrink-0 self-end px-2 text-xs sm:self-center"
                                onClick={() => setConfirmingFollowUpDone(true)}
                            >
                                <Check aria-hidden="true" className="size-3" />
                                <span>Mark Done</span>
                            </Button>
                        )}
                    </div>
                )}

                <div className="border-t border-dashed pt-2.5">
                    <ServiceRecordAttachments
                        serviceRecordId={record.id}
                        attachments={record.attachments ?? []}
                    />
                </div>

                <Dialog
                    open={confirmingFollowUpDone}
                    onOpenChange={(open) => {
                        if (!open && !completingFollowUp) {
                            setConfirmingFollowUpDone(false);
                        }
                    }}
                >
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle>Mark Follow-Up Done</DialogTitle>
                            <DialogDescription>
                                Mark the follow-up for {record.title} (due{' '}
                                {record.nextFollowUpAt}) as completed?
                            </DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setConfirmingFollowUpDone(false)}
                                disabled={completingFollowUp}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                disabled={completingFollowUp}
                                onClick={() => {
                                    setCompletingFollowUp(true);
                                    router.post(
                                        completeFollowUp.url(record.id),
                                        {},
                                        {
                                            preserveScroll: true,
                                            onSuccess: () =>
                                                setConfirmingFollowUpDone(
                                                    false,
                                                ),
                                            onFinish: () =>
                                                setCompletingFollowUp(false),
                                        },
                                    );
                                }}
                            >
                                {completingFollowUp && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>Confirm Done</span>
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {record.revisions.length > 0 && (
                    <div className="border-t pt-2.5">
                        <button
                            type="button"
                            aria-expanded={showRevisions}
                            onClick={() =>
                                setShowRevisions((previous) => !previous)
                            }
                            className="inline-flex min-h-8 touch-manipulation items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                            <History aria-hidden="true" className="size-3.5" />
                            <span>
                                {record.revisions.length}{' '}
                                {record.revisions.length === 1
                                    ? 'revision'
                                    : 'revisions'}
                            </span>
                            {showRevisions ? (
                                <ChevronUp
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                            ) : (
                                <ChevronDown
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                            )}
                        </button>

                        {showRevisions && (
                            <ol className="mt-2.5 flex flex-col gap-2.5">
                                {record.revisions.map((revision) => (
                                    <li
                                        key={revision.id}
                                        className="rounded-md border bg-muted/40 p-3 text-xs"
                                    >
                                        <p className="font-medium text-muted-foreground">
                                            Revised by{' '}
                                            <strong className="text-foreground">
                                                {revision.changedByName}
                                            </strong>{' '}
                                            on{' '}
                                            <FormattedTimestamp
                                                iso={revision.changedAt}
                                                className="tabular-nums"
                                            />
                                        </p>

                                        <div className="mt-1.5 flex flex-col gap-1 text-foreground/90">
                                            {revision.previousValues.title && (
                                                <p>
                                                    Previous title:{' '}
                                                    <span className="font-medium">
                                                        {
                                                            revision
                                                                .previousValues
                                                                .title
                                                        }
                                                    </span>
                                                </p>
                                            )}
                                            {revision.previousValues
                                                .summary && (
                                                <p>
                                                    Previous summary:{' '}
                                                    {
                                                        revision.previousValues
                                                            .summary
                                                    }
                                                </p>
                                            )}
                                            {revision.previousValues
                                                .next_follow_up_at && (
                                                <p className="tabular-nums">
                                                    Previous follow-up:{' '}
                                                    {revision.previousValues.next_follow_up_at.slice(
                                                        0,
                                                        10,
                                                    )}
                                                    {revision.previousValues
                                                        .follow_up_note
                                                        ? ` (${revision.previousValues.follow_up_note})`
                                                        : ''}
                                                </p>
                                            )}
                                            {revision.previousValues.notes && (
                                                <p>
                                                    Previous notes:{' '}
                                                    {
                                                        revision.previousValues
                                                            .notes
                                                    }
                                                </p>
                                            )}
                                            {isDental &&
                                                revision.previousValues
                                                    .metadata && (
                                                    <div className="mt-1">
                                                        <DentalServiceRecordBadge
                                                            metadata={
                                                                revision
                                                                    .previousValues
                                                                    .metadata
                                                            }
                                                            verticalConfig={
                                                                verticalConfig
                                                            }
                                                        />
                                                    </div>
                                                )}
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

export default function ClientShow({
    client,
    serviceRecords,
    serviceCatalogItems,
    providers,
    balanceSummary,
    payments,
    attachments,
    currency,
    intakeSubmissions,
    unlinkedSubmissions,
    defaultOccurredAtLocal,
    defaultPaidAtLocal,
    prefillAppointment = null,
    initialAction = null,
    publicIntakeUrl = null,
    publicIntakeQrSvg = null,
    publicIntakeFormName = null,
    is_tour_preview = false,
}: ClientShowProps) {
    const isTourPreview = Boolean(is_tour_preview);
    const notifyTourPreview = () => {
        toast.info(
            'Sample preview mode — click Next in the walkthrough to continue.',
        );
    };
    const { organization, permissions, labels } = useWorkspaceOrganization();
    const providerLabel = labels.provider ?? 'Provider';
    const { auth } = usePage<{ auth?: { user?: { id?: number | string } } }>()
        .props;
    const currentUserId =
        auth?.user?.id !== undefined ? String(auth.user.id) : '';
    const defaultProviderId = providers.some((p) => p.id === currentUserId)
        ? currentUserId
        : '';
    const isDental = organization?.enabledModules
        ? organization.enabledModules.includes('dental')
        : organization?.presetKey === 'dental';
    const [qrOpen, setQrOpen] = useState(false);
    const verticalConfig = organization?.verticalConfig ?? null;

    const [editOpen, setEditOpen] = useState(false);
    const [alertDialogOpen, setAlertDialogOpen] = useState(false);
    const [alertDraft, setAlertDraft] = useState('');
    const [savingAlert, setSavingAlert] = useState(false);

    const handleSaveAlert = (nextAlerts: string | null) => {
        setSavingAlert(true);
        router.patch(
            updateClientAlerts.url(client.id),
            { important_alerts: nextAlerts },
            {
                preserveScroll: true,
                onSuccess: () => setAlertDialogOpen(false),
                onFinish: () => setSavingAlert(false),
            },
        );
    };
    const [loggingNewRecord, setLoggingNewRecord] = useState(
        Boolean(prefillAppointment) ||
            (initialAction === 'log_service' &&
                !isTourPreview &&
                !client.isArchived),
    );

    useEffect(() => {
        if (initialAction === 'log_service' && typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (url.searchParams.has('action')) {
                url.searchParams.delete('action');
                window.history.replaceState(
                    window.history.state,
                    '',
                    url.toString(),
                );
            }
        }
    }, [initialAction]);
    const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
    const [isArchiving, setIsArchiving] = useState(false);
    const [activeSubmission, setActiveSubmission] =
        useState<IntakeSubmissionItem | null>(null);
    const [selectedUnlinkedId, setSelectedUnlinkedId] = useState('');
    const [linkingWalkIn, setLinkingWalkIn] = useState(false);
    const [failedSignatures, setFailedSignatures] = useState<
        Record<string, boolean>
    >({});

    const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
    const [sendSummaryTarget, setSendSummaryTarget] =
        useState<SendSummaryTarget | null>(null);
    const [initialPaymentServiceRecordId, setInitialPaymentServiceRecordId] =
        useState('');
    const [confirmingPayment, setConfirmingPayment] =
        useState<PaymentItem | null>(null);
    const [editingPayment, setEditingPayment] = useState<PaymentItem | null>(
        null,
    );
    const [replacingPayment, setReplacingPayment] =
        useState<PaymentItem | null>(null);
    const [voidingPayment, setVoidingPayment] = useState<PaymentItem | null>(
        null,
    );

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: labels.clients,
                    href: clientsIndex(),
                },
                {
                    title: client.displayName,
                    href: showClient(client.id),
                },
            ],
        });
    }, [labels.clients, client.id, client.displayName]);

    const paymentServiceRecordOptions = useMemo<PaymentServiceRecordOption[]>(
        () =>
            serviceRecords.map((record) => ({
                id: record.id,
                title: record.title,
                occurredAt: record.occurredAt,
                defaultPriceFormatted: record.defaultPriceFormatted ?? null,
                suggestedAmountFormatted:
                    record.suggestedPaymentFormatted ?? null,
                billedAmountMinor: record.billedAmountMinor ?? 0,
                confirmedPaidMinor: record.confirmedPaidMinor ?? 0,
                pendingAmountMinor: record.pendingAmountMinor ?? 0,
                balanceDueMinor: record.balanceDueMinor ?? 0,
            })),
        [serviceRecords],
    );

    const confirmArchive = () => {
        setIsArchiving(true);
        router.post(
            archiveClient.url(client.id),
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setIsArchiving(false);
                    setArchiveConfirmOpen(false);
                },
            },
        );
    };

    const handleRestore = () => {
        router.delete(restoreClient.url(client.id), {
            preserveScroll: true,
        });
    };

    const handleAttachWalkIn = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (selectedUnlinkedId === '') {
            return;
        }

        setLinkingWalkIn(true);
        router.patch(
            linkSubmissionClient.url(selectedUnlinkedId),
            { client_id: client.id },
            {
                preserveScroll: true,
                onSuccess: () => setSelectedUnlinkedId(''),
                onFinish: () => setLinkingWalkIn(false),
            },
        );
    };

    return (
        <>
            <Head title={`${client.displayName} — ${labels.clients}`} />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                        href={
                            isTourPreview
                                ? '/workspace/workflows'
                                : clientsIndex.url()
                        }
                        prefetch
                        className="inline-flex min-h-8 items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                        <ArrowLeft aria-hidden="true" className="size-4" />
                        <span>
                            {isTourPreview
                                ? 'Back to Workflows'
                                : `All ${labels.clients}`}
                        </span>
                    </Link>
                </div>

                {isTourPreview && (
                    <Alert className="border-primary/30 bg-primary/5">
                        <ShieldCheck aria-hidden="true" className="size-4" />
                        <AlertTitle>Sample Client Preview</AlertTitle>
                        <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <span>
                                Viewing temporary walkthrough data. No real
                                records will be changed.
                            </span>
                            <Button
                                asChild
                                size="sm"
                                variant="outline"
                                className="shrink-0 bg-background"
                            >
                                <Link href="/workspace/workflows">
                                    Back to Workflows
                                </Link>
                            </Button>
                        </AlertDescription>
                    </Alert>
                )}

                {client.isArchived && (
                    <div
                        role="status"
                        className="flex flex-col justify-between gap-3 rounded-lg border bg-muted/50 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
                    >
                        <p className="text-sm text-foreground">
                            <strong className="font-semibold">
                                Archived {labels.client}.
                            </strong>{' '}
                            New services and intake links are paused until
                            restored. Payments for existing services can still
                            be recorded.
                        </p>

                        <Button type="button" size="sm" onClick={handleRestore}>
                            <ArchiveRestore aria-hidden="true" />
                            <span>Restore {labels.client}</span>
                        </Button>
                    </div>
                )}

                <Card data-tour="client-profile-header">
                    <CardContent className="flex flex-col gap-4">
                        {client.importantAlerts && (
                            <ClientAlertBanner
                                alerts={client.importantAlerts}
                                onEdit={
                                    !client.isArchived && !isTourPreview
                                        ? () => {
                                              setAlertDraft(
                                                  client.importantAlerts ?? '',
                                              );
                                              setAlertDialogOpen(true);
                                          }
                                        : undefined
                                }
                            />
                        )}
                        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <h1 className="text-2xl font-semibold tracking-tight text-balance text-foreground sm:text-3xl">
                                        {client.displayName}
                                    </h1>

                                    <Badge
                                        variant={
                                            client.isArchived
                                                ? 'warning'
                                                : 'success'
                                        }
                                    >
                                        {client.isArchived
                                            ? 'Archived'
                                            : 'Active'}
                                    </Badge>
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
                                    {client.phone && (
                                        <a
                                            href={`tel:${client.phone.replace(/\s+/g, '')}`}
                                            className="inline-flex items-center gap-1.5 font-medium text-foreground tabular-nums hover:underline"
                                        >
                                            <Phone
                                                aria-hidden="true"
                                                className="size-3.5 text-muted-foreground"
                                            />
                                            <span>
                                                {formatPhPhoneDisplay(
                                                    client.phone,
                                                )}
                                            </span>
                                        </a>
                                    )}

                                    {client.email && (
                                        <a
                                            href={`mailto:${client.email}`}
                                            className="inline-flex items-center gap-1.5 hover:text-foreground hover:underline"
                                        >
                                            <Mail
                                                aria-hidden="true"
                                                className="size-3.5 text-muted-foreground"
                                            />
                                            <span>{client.email}</span>
                                        </a>
                                    )}

                                    {!client.phone && !client.email && (
                                        <span>
                                            No phone or email recorded yet
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                {!client.isArchived &&
                                    !client.importantAlerts && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                if (isTourPreview) {
                                                    notifyTourPreview();
                                                    return;
                                                }
                                                setAlertDraft('');
                                                setAlertDialogOpen(true);
                                            }}
                                        >
                                            <AlertTriangle aria-hidden="true" />
                                            <span>Add Alert</span>
                                        </Button>
                                    )}
                                {!client.isArchived && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        data-tour="client-log-service-btn"
                                        onClick={() =>
                                            isTourPreview
                                                ? notifyTourPreview()
                                                : setLoggingNewRecord(true)
                                        }
                                    >
                                        <Plus aria-hidden="true" />
                                        <span>Log {labels.serviceRecord}</span>
                                    </Button>
                                )}

                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            data-tour="client-print-dropdown"
                                        >
                                            <Printer aria-hidden="true" />
                                            <span>Print</span>
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                        align="end"
                                        className="w-56"
                                    >
                                        {isTourPreview ? (
                                            <>
                                                <DropdownMenuItem
                                                    onSelect={(e) => {
                                                        e.preventDefault();
                                                        notifyTourPreview();
                                                    }}
                                                >
                                                    <FileCheck2
                                                        aria-hidden="true"
                                                        className="mr-2 size-4"
                                                    />
                                                    Full {labels.client} Profile
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    onSelect={(e) => {
                                                        e.preventDefault();
                                                        notifyTourPreview();
                                                    }}
                                                >
                                                    <Printer
                                                        aria-hidden="true"
                                                        className="mr-2 size-4"
                                                    />
                                                    Payment Statement (All)
                                                </DropdownMenuItem>
                                            </>
                                        ) : (
                                            <>
                                                <DropdownMenuItem asChild>
                                                    <Link
                                                        href={printClientProfile.url(
                                                            client.id,
                                                        )}
                                                    >
                                                        <FileCheck2
                                                            aria-hidden="true"
                                                            className="mr-2 size-4"
                                                        />
                                                        Full {labels.client}{' '}
                                                        Profile
                                                    </Link>
                                                </DropdownMenuItem>
                                                <DropdownMenuItem asChild>
                                                    <Link
                                                        href={printClientPayments.url(
                                                            client.id,
                                                        )}
                                                    >
                                                        <Printer
                                                            aria-hidden="true"
                                                            className="mr-2 size-4"
                                                        />
                                                        Payment Statement (All)
                                                    </Link>
                                                </DropdownMenuItem>
                                            </>
                                        )}
                                    </DropdownMenuContent>
                                </DropdownMenu>

                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        isTourPreview
                                            ? notifyTourPreview()
                                            : setEditOpen(true)
                                    }
                                >
                                    <Pencil aria-hidden="true" />
                                    <span>Edit {labels.client}</span>
                                </Button>

                                {!client.isArchived && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() =>
                                            isTourPreview
                                                ? notifyTourPreview()
                                                : setArchiveConfirmOpen(true)
                                        }
                                    >
                                        <Archive aria-hidden="true" />
                                        <span>Archive</span>
                                    </Button>
                                )}
                            </div>
                        </div>

                        {isDental && (
                            <DentalClientSummary
                                metadata={client.metadata}
                                variant="full"
                            />
                        )}
                    </CardContent>
                </Card>

                {client.hasSignedIntake === false && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-status-warning px-4 py-3 text-sm text-status-warning-foreground">
                        <div className="flex items-center gap-2.5">
                            <AlertTriangle
                                aria-hidden="true"
                                className="size-4 shrink-0"
                            />
                            <span className="font-medium">
                                No signed intake / consent form on file.
                            </span>
                        </div>

                        {publicIntakeUrl && publicIntakeQrSvg && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setQrOpen(true)}
                                className="bg-background text-foreground"
                            >
                                <QrCode aria-hidden="true" />
                                <span>Show Intake QR</span>
                            </Button>
                        )}
                    </div>
                )}

                {balanceSummary && (
                    <div
                        data-tour="client-balance-summary"
                        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                    >
                        <Card className="py-3.5">
                            <CardContent className="px-4">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Total Billed
                                </p>
                                <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                                    {formatMinorAmount(
                                        balanceSummary.totalBilledMinor,
                                        currency,
                                    )}
                                </p>
                            </CardContent>
                        </Card>
                        <Card className="py-3.5">
                            <CardContent className="px-4">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Confirmed Paid
                                </p>
                                <p className="mt-1 text-lg font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                                    {formatMinorAmount(
                                        balanceSummary.totalConfirmedPaidMinor,
                                        currency,
                                    )}
                                </p>
                            </CardContent>
                        </Card>
                        <Card className="py-3.5">
                            <CardContent className="px-4">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Pending
                                </p>
                                <p className="mt-1 text-lg font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                                    {formatMinorAmount(
                                        balanceSummary.totalPendingMinor,
                                        currency,
                                    )}
                                </p>
                            </CardContent>
                        </Card>
                        <Card className="py-3.5">
                            <CardContent className="px-4">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Remaining Balance
                                </p>
                                <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                                    {formatMinorAmount(
                                        balanceSummary.balanceDueMinor,
                                        currency,
                                    )}
                                </p>
                            </CardContent>
                        </Card>
                    </div>
                )}

                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
                    <div className="flex flex-col gap-6 lg:col-span-2">
                        <section
                            aria-labelledby="service-records-heading"
                            className="flex flex-col gap-4"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <h2
                                    id="service-records-heading"
                                    className="text-lg font-semibold tracking-tight text-foreground"
                                >
                                    {labels.serviceRecords} (
                                    {serviceRecords.length})
                                </h2>

                                {!client.isArchived &&
                                    serviceRecords.length > 0 && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() =>
                                                setLoggingNewRecord(true)
                                            }
                                        >
                                            <Plus aria-hidden="true" />
                                            <span>
                                                Log {labels.serviceRecord}
                                            </span>
                                        </Button>
                                    )}
                            </div>

                            {serviceRecords.length === 0 ? (
                                <Card>
                                    <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
                                        <div>
                                            <p className="text-sm font-medium text-foreground">
                                                No{' '}
                                                {labels.serviceRecords.toLowerCase()}{' '}
                                                logged yet
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">
                                                {client.isArchived
                                                    ? `Restore this ${labels.client.toLowerCase()} to record a new visit.`
                                                    : `Record a completed visit to track billing and follow-ups.`}
                                            </p>
                                        </div>
                                        {!client.isArchived && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={() =>
                                                    setLoggingNewRecord(true)
                                                }
                                            >
                                                <Plus aria-hidden="true" />
                                                <span>
                                                    Log {labels.serviceRecord}
                                                </span>
                                            </Button>
                                        )}
                                    </CardContent>
                                </Card>
                            ) : (
                                <div className="flex flex-col gap-3">
                                    {serviceRecords.map((record) => (
                                        <ServiceRecordCard
                                            key={record.id}
                                            clientId={client.id}
                                            record={record}
                                            isClientArchived={client.isArchived}
                                            serviceCatalogItems={
                                                serviceCatalogItems
                                            }
                                            providers={providers}
                                            providerLabel={providerLabel}
                                            defaultProviderId={
                                                defaultProviderId
                                            }
                                            currency={currency}
                                            isDental={isDental}
                                            verticalConfig={verticalConfig}
                                            serviceRecordLabel={
                                                labels.serviceRecord
                                            }
                                            defaultOccurredAtLocal={
                                                defaultOccurredAtLocal
                                            }
                                            canCreatePayments={
                                                permissions.createPayments
                                            }
                                            isTourPreview={isTourPreview}
                                            onRecordPayment={(
                                                serviceRecordId,
                                            ) => {
                                                if (isTourPreview) {
                                                    notifyTourPreview();
                                                    return;
                                                }
                                                setInitialPaymentServiceRecordId(
                                                    serviceRecordId,
                                                );
                                                setRecordPaymentOpen(true);
                                            }}
                                            onSendSummary={(targetRecord) => {
                                                if (isTourPreview) {
                                                    notifyTourPreview();
                                                    return;
                                                }
                                                setSendSummaryTarget({
                                                    id: targetRecord.id,
                                                    title: targetRecord.title,
                                                    occurredAtLabel:
                                                        targetRecord.occurredAtLocal.replace(
                                                            'T',
                                                            ' ',
                                                        ),
                                                    providerName:
                                                        targetRecord.assignedUserName ??
                                                        null,
                                                    summary:
                                                        targetRecord.summary,
                                                    notes: targetRecord.notes,
                                                    nextFollowUpAt:
                                                        targetRecord.nextFollowUpAt,
                                                    followUpNote:
                                                        targetRecord.followUpNote,
                                                    clientName:
                                                        client.displayName,
                                                    clientEmail: client.email,
                                                    clientPhone: client.phone,
                                                    billedAmountMinor:
                                                        targetRecord.billedAmountMinor ??
                                                        null,
                                                    grossAmountMinor:
                                                        targetRecord.grossAmountMinor ??
                                                        null,
                                                    discountType:
                                                        targetRecord.discountType ??
                                                        null,
                                                    discountValue:
                                                        targetRecord.discountValue ??
                                                        null,
                                                    vatExemptAmountMinor:
                                                        targetRecord.vatExemptAmountMinor ??
                                                        0,
                                                    discountAmountMinor:
                                                        targetRecord.discountAmountMinor ??
                                                        0,
                                                    isVatExemptApplied:
                                                        targetRecord.isVatExemptApplied ??
                                                        false,
                                                    discountIdNumber:
                                                        targetRecord.discountIdNumber ??
                                                        null,
                                                    confirmedPaidMinor:
                                                        targetRecord.confirmedPaidMinor ??
                                                        0,
                                                    pendingPaidMinor:
                                                        targetRecord.pendingAmountMinor ??
                                                        0,
                                                    remainingBalanceMinor:
                                                        targetRecord.balanceDueMinor ??
                                                        0,
                                                    isFullyPaid:
                                                        targetRecord.isFullyPaid ??
                                                        true,
                                                    currency,
                                                    summarySentAt:
                                                        targetRecord.summarySentAt ??
                                                        null,
                                                    summarySentCount:
                                                        targetRecord.summarySentCount ??
                                                        0,
                                                    summaryLastChannel:
                                                        targetRecord.summaryLastChannel ??
                                                        null,
                                                    summaryLastRecipient:
                                                        targetRecord.summaryLastRecipient ??
                                                        null,
                                                });
                                            }}
                                        />
                                    ))}
                                </div>
                            )}
                        </section>

                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between gap-3">
                                <CardTitle className="text-lg">
                                    Payments ({payments.length})
                                </CardTitle>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    data-tour="client-record-payment-btn"
                                    onClick={() =>
                                        isTourPreview
                                            ? notifyTourPreview()
                                            : setRecordPaymentOpen(true)
                                    }
                                >
                                    <Plus aria-hidden="true" />
                                    <span>Record Payment</span>
                                </Button>
                            </CardHeader>
                            <CardContent>
                                <PaymentLedgerList
                                    payments={payments}
                                    emptyMessage={`No payments recorded for this ${labels.client.toLowerCase()} yet.`}
                                    onConfirm={(p) =>
                                        isTourPreview
                                            ? notifyTourPreview()
                                            : setConfirmingPayment(p)
                                    }
                                    onEdit={(p) =>
                                        isTourPreview
                                            ? notifyTourPreview()
                                            : setEditingPayment(p)
                                    }
                                    onReplace={(p) =>
                                        isTourPreview
                                            ? notifyTourPreview()
                                            : setReplacingPayment(p)
                                    }
                                    onVoid={(p) =>
                                        isTourPreview
                                            ? notifyTourPreview()
                                            : setVoidingPayment(p)
                                    }
                                />
                            </CardContent>
                        </Card>
                    </div>

                    <aside
                        aria-labelledby="signed-intakes-heading"
                        className="flex flex-col gap-6 lg:col-span-1"
                    >
                        <div className="flex flex-col gap-4">
                            <h2
                                id="signed-intakes-heading"
                                className="text-lg font-semibold tracking-tight text-foreground"
                            >
                                Signed Intakes ({intakeSubmissions.length})
                            </h2>

                            {!client.isArchived &&
                                unlinkedSubmissions.length > 0 && (
                                    <Card className="py-4">
                                        <CardContent className="px-4">
                                            <form
                                                onSubmit={handleAttachWalkIn}
                                                className="flex flex-col gap-2.5"
                                            >
                                                <Label
                                                    htmlFor="attach-walkin-select"
                                                    className="flex items-center gap-1.5 text-xs"
                                                >
                                                    <Link2
                                                        aria-hidden="true"
                                                        className="size-3.5"
                                                    />
                                                    <span>
                                                        Attach Waiting Walk-In
                                                        Intake
                                                    </span>
                                                </Label>

                                                <select
                                                    id="attach-walkin-select"
                                                    value={selectedUnlinkedId}
                                                    onChange={(event) =>
                                                        setSelectedUnlinkedId(
                                                            event.target.value,
                                                        )
                                                    }
                                                    className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground shadow-2xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
                                                >
                                                    <option value="">
                                                        Select unlinked
                                                        response…
                                                    </option>
                                                    {unlinkedSubmissions.map(
                                                        (item) => (
                                                            <option
                                                                key={item.id}
                                                                value={item.id}
                                                            >
                                                                {item
                                                                    .suggestedClient
                                                                    .displayName ||
                                                                    item.signerName ||
                                                                    'Walk-in'}
                                                                {item
                                                                    .suggestedClient
                                                                    .phone
                                                                    ? ` (${item.suggestedClient.phone})`
                                                                    : ''}
                                                            </option>
                                                        ),
                                                    )}
                                                </select>

                                                <Button
                                                    type="submit"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={
                                                        linkingWalkIn ||
                                                        selectedUnlinkedId ===
                                                            ''
                                                    }
                                                >
                                                    {linkingWalkIn
                                                        ? 'Linking…'
                                                        : `Link to ${client.displayName}`}
                                                </Button>
                                            </form>
                                        </CardContent>
                                    </Card>
                                )}

                            {intakeSubmissions.length === 0 ? (
                                <Card>
                                    <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
                                        <div>
                                            <p className="text-sm font-medium text-foreground">
                                                No linked intake forms
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">
                                                Responses linked to this{' '}
                                                {labels.client.toLowerCase()}{' '}
                                                appear here with their immutable
                                                consent snapshot.
                                            </p>
                                        </div>
                                        {publicIntakeUrl &&
                                            publicIntakeQrSvg && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() =>
                                                        setQrOpen(true)
                                                    }
                                                >
                                                    <QrCode aria-hidden="true" />
                                                    <span>Show Intake QR</span>
                                                </Button>
                                            )}
                                    </CardContent>
                                </Card>
                            ) : (
                                <div className="flex flex-col gap-3">
                                    {intakeSubmissions.map((submission) => (
                                        <Card
                                            key={submission.id}
                                            className="py-4"
                                        >
                                            <CardContent className="flex flex-col gap-3 px-4">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <h3 className="text-sm font-semibold text-foreground">
                                                                {
                                                                    submission.formName
                                                                }
                                                            </h3>
                                                            {submission.versionNumber && (
                                                                <Badge
                                                                    variant="info"
                                                                    className="tabular-nums"
                                                                >
                                                                    v
                                                                    {
                                                                        submission.versionNumber
                                                                    }
                                                                </Badge>
                                                            )}
                                                        </div>

                                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                                            Submitted{' '}
                                                            <FormattedTimestamp
                                                                iso={
                                                                    submission.submittedAt
                                                                }
                                                                className="tabular-nums"
                                                            />
                                                        </p>
                                                    </div>

                                                    <ShieldCheck
                                                        aria-hidden="true"
                                                        className="size-4 shrink-0 text-muted-foreground"
                                                    />
                                                </div>

                                                {submission.signerName && (
                                                    <p className="text-xs text-muted-foreground">
                                                        Signed by{' '}
                                                        <strong className="font-medium text-foreground">
                                                            {
                                                                submission.signerName
                                                            }
                                                        </strong>
                                                        {submission.signerRelationship
                                                            ? ` (${submission.signerRelationship})`
                                                            : ''}
                                                    </p>
                                                )}

                                                {submission.hasSignatureImage &&
                                                !failedSignatures[
                                                    submission.id
                                                ] ? (
                                                    <div className="overflow-hidden rounded-md border bg-white p-2.5">
                                                        <img
                                                            src={showSignature.url(
                                                                submission.id,
                                                            )}
                                                            alt={`Signature of ${submission.signerName ?? client.displayName}`}
                                                            width={320}
                                                            height={96}
                                                            loading="lazy"
                                                            onError={() =>
                                                                setFailedSignatures(
                                                                    (
                                                                        previous,
                                                                    ) => ({
                                                                        ...previous,
                                                                        [submission.id]: true,
                                                                    }),
                                                                )
                                                            }
                                                            className="max-h-20 w-auto object-contain"
                                                        />
                                                    </div>
                                                ) : submission.hasSignatureRecord ? (
                                                    <div className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs font-medium text-foreground">
                                                        <FileCheck2
                                                            aria-hidden="true"
                                                            className="size-3.5"
                                                        />
                                                        <span>
                                                            Signed waiver on
                                                            file
                                                        </span>
                                                    </div>
                                                ) : null}

                                                <div className="flex flex-col gap-2">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="w-full"
                                                        onClick={() =>
                                                            setActiveSubmission(
                                                                submission,
                                                            )
                                                        }
                                                    >
                                                        View Snapshot &amp;
                                                        Signature
                                                    </Button>

                                                    <Button
                                                        asChild
                                                        variant="ghost"
                                                        size="sm"
                                                        className="w-full"
                                                    >
                                                        <Link
                                                            href={printIntakeSubmission.url(
                                                                submission.id,
                                                            )}
                                                        >
                                                            <Printer aria-hidden="true" />
                                                            <span>
                                                                Print / Save PDF
                                                            </span>
                                                        </Link>
                                                    </Button>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    ))}
                                </div>
                            )}
                        </div>

                        <ClientAttachmentsCard
                            clientId={client.id}
                            attachments={attachments}
                        />

                        {(client.email || client.createdAt) && (
                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-base">
                                        {labels.client} Details
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="flex flex-col gap-3 text-sm">
                                    {client.email && (
                                        <div className="flex flex-col gap-0.5">
                                            <span className="text-xs text-muted-foreground">
                                                Email
                                            </span>
                                            <a
                                                href={`mailto:${client.email}`}
                                                className="truncate font-medium text-foreground hover:underline"
                                            >
                                                {client.email}
                                            </a>
                                        </div>
                                    )}
                                    {client.createdAt && (
                                        <div className="flex flex-col gap-0.5">
                                            <span className="text-xs text-muted-foreground">
                                                {labels.client} since
                                            </span>
                                            <span className="font-medium text-foreground tabular-nums">
                                                <FormattedTimestamp
                                                    iso={client.createdAt}
                                                />
                                            </span>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        )}
                    </aside>
                </div>
            </div>

            {!client.isArchived && (
                <Sheet
                    open={loggingNewRecord}
                    onOpenChange={setLoggingNewRecord}
                >
                    <SheetContent
                        side="right"
                        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-2xl md:max-w-3xl"
                    >
                        <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                            <SheetTitle>Log {labels.serviceRecord}</SheetTitle>
                            <SheetDescription>
                                Record a completed visit for{' '}
                                <span className="font-medium text-foreground">
                                    {client.displayName}
                                </span>
                                .
                            </SheetDescription>
                        </SheetHeader>
                        <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
                            {client.importantAlerts && (
                                <ClientAlertBanner
                                    alerts={client.importantAlerts}
                                    compact
                                />
                            )}
                            <ServiceRecordComposer
                                clientId={client.id}
                                defaultOccurredAtLocal={defaultOccurredAtLocal}
                                prefillAppointment={prefillAppointment}
                                serviceCatalogItems={serviceCatalogItems}
                                providers={providers}
                                providerLabel={providerLabel}
                                defaultProviderId={defaultProviderId}
                                currency={currency}
                                isDental={isDental}
                                verticalConfig={verticalConfig}
                                serviceRecordLabel={labels.serviceRecord}
                                inDialog
                                onClose={() => setLoggingNewRecord(false)}
                            />
                        </div>
                    </SheetContent>
                </Sheet>
            )}

            <ClientFormDialog
                open={editOpen}
                onOpenChange={setEditOpen}
                client={client}
            />

            <SendServiceRecordDialog
                open={sendSummaryTarget !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setSendSummaryTarget(null);
                    }
                }}
                target={sendSummaryTarget}
            />

            <IntakeSubmissionDrawer
                submission={activeSubmission}
                open={activeSubmission !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setActiveSubmission(null);
                    }
                }}
            />

            <PaymentFormDialog
                open={recordPaymentOpen || editingPayment !== null}
                onOpenChange={(nextOpen) => {
                    setRecordPaymentOpen(nextOpen);
                    if (!nextOpen) {
                        setInitialPaymentServiceRecordId('');
                        setEditingPayment(null);
                    }
                }}
                editingPayment={editingPayment}
                currency={currency}
                defaultPaidAtLocal={defaultPaidAtLocal}
                initialServiceRecordId={initialPaymentServiceRecordId}
                fixedClient={{
                    id: client.id,
                    displayName: client.displayName,
                    serviceRecords: paymentServiceRecordOptions,
                }}
            />

            <ConfirmPaymentDialog
                payment={confirmingPayment}
                serviceRecords={paymentServiceRecordOptions}
                defaultPaidAtLocal={defaultPaidAtLocal}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setConfirmingPayment(null);
                    }
                }}
            />

            <ReplacePaymentDialog
                payment={replacingPayment}
                serviceRecords={paymentServiceRecordOptions}
                defaultPaidAtLocal={defaultPaidAtLocal}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setReplacingPayment(null);
                    }
                }}
            />

            <VoidPaymentDialog
                payment={voidingPayment}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setVoidingPayment(null);
                    }
                }}
            />

            <Dialog
                open={archiveConfirmOpen}
                onOpenChange={setArchiveConfirmOpen}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Archive {client.displayName}?</DialogTitle>
                        <DialogDescription>
                            Past {labels.serviceRecords.toLowerCase()} and
                            signed intake forms stay available, and you can
                            restore this {labels.client.toLowerCase()} anytime.
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter className="gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setArchiveConfirmOpen(false)}
                            disabled={isArchiving}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={confirmArchive}
                            disabled={isArchiving}
                        >
                            {isArchiving
                                ? 'Archiving…'
                                : `Archive ${labels.client}`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {publicIntakeUrl && publicIntakeQrSvg && (
                <IntakeQrDialog
                    open={qrOpen}
                    onOpenChange={setQrOpen}
                    url={publicIntakeUrl}
                    qrSvg={publicIntakeQrSvg}
                    formName={publicIntakeFormName}
                />
            )}

            <Dialog open={alertDialogOpen} onOpenChange={setAlertDialogOpen}>
                <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            {client.importantAlerts
                                ? `Edit ${labels.client} Alert`
                                : `Add ${labels.client} Alert`}
                        </DialogTitle>
                        <DialogDescription>
                            Pin allergies, medical precautions, or handling
                            notes so front desk and staff see them on the
                            profile, appointments, and new{' '}
                            {labels.serviceRecord.toLowerCase()} forms.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-2">
                        <Label htmlFor="client-quick-alert-input">
                            Important Alerts
                        </Label>
                        <Textarea
                            id="client-quick-alert-input"
                            rows={4}
                            maxLength={1000}
                            value={alertDraft}
                            onChange={(e) => setAlertDraft(e.target.value)}
                            placeholder="Allergies, medical precautions, handling notes, or skin sensitivities — e.g. Allergic to Lidocaine, sensitive scalp, muzzle needed for nail trim"
                        />
                        <p className="text-right text-xs text-muted-foreground tabular-nums">
                            {alertDraft.length} / 1,000
                        </p>
                    </div>

                    <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            {client.importantAlerts && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    disabled={savingAlert}
                                    onClick={() => handleSaveAlert(null)}
                                >
                                    Clear Alert
                                </Button>
                            )}
                        </div>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row">
                            <Button
                                type="button"
                                variant="outline"
                                disabled={savingAlert}
                                onClick={() => setAlertDialogOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                disabled={savingAlert}
                                onClick={() => handleSaveAlert(alertDraft)}
                            >
                                {savingAlert ? 'Saving…' : 'Save Alert'}
                            </Button>
                        </div>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
