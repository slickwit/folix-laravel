export type WorkspaceNotificationItem = {
    id: string;
    type_key: string;
    category: 'operations' | 'finance' | 'account' | 'system' | string;
    severity: 'info' | 'warning' | 'success' | string;
    title: string;
    body: string;
    action_url: string | null;
    action_label: string | null;
    read_at: string | null;
    created_at: string | null;
};

export type SharedNotificationsProp = {
    unread_count: number;
    recent: WorkspaceNotificationItem[];
};

export type NotificationPreferences = {
    email_monthly_report: boolean;
    email_trial_reminders: boolean;
    email_aged_receivables: boolean;
    in_app_intake_submissions: boolean;
    in_app_follow_up_digest: boolean;
    in_app_team_invites: boolean;
};
