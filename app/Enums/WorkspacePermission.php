<?php

namespace App\Enums;

enum WorkspacePermission: string
{
    case OrganizationManage = 'organization.manage';
    case TeamManage = 'team.manage';
    case IntakeFormsManage = 'intake-forms.manage';
    case ClientsManage = 'clients.manage';
    case ServiceRecordsManage = 'service-records.manage';
    case PaymentsCreate = 'payments.create';
    case PaymentsConfirm = 'payments.confirm';
    case PaymentsVoid = 'payments.void';
    case AttachmentsDelete = 'attachments.delete';
    case ActivityLogView = 'activity-log.view';
    case ReportsView = 'reports.view';
    case ServiceCatalogManage = 'service-catalog.manage';
    case AppointmentsManage = 'appointments.manage';

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_map(
            static fn (self $permission): string => $permission->value,
            self::cases(),
        );
    }
}
