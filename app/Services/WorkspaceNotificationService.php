<?php

namespace App\Services;

use App\Models\Organization;
use App\Models\User;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;

/**
 * Central service for org-scoped notification queries, channel resolution, and deduplication.
 */
final class WorkspaceNotificationService
{
    /**
     * Resolve delivery channels for a user based on their notification preferences.
     *
     * @return list<string>
     */
    public function resolveChannels(
        User $user,
        ?string $inAppPreferenceKey = null,
        ?string $emailPreferenceKey = null,
        bool $alwaysInApp = false,
    ): array {
        $preferences = $user->resolvedNotificationPreferences();
        $channels = [];

        if ($alwaysInApp || ($inAppPreferenceKey !== null && ($preferences[$inAppPreferenceKey] ?? true))) {
            $channels[] = 'database';
        }

        if ($emailPreferenceKey !== null && ($preferences[$emailPreferenceKey] ?? true)) {
            $channels[] = 'mail';
        }

        return array_values(array_unique($channels));
    }

    public function hasAlreadySent(User $user, Organization|string $organization, string $dedupeKey): bool
    {
        $organizationId = $organization instanceof Organization ? $organization->id : $organization;

        return $user->notifications()
            ->where('data->organization_id', $organizationId)
            ->where('data->dedupe_key', $dedupeKey)
            ->exists();
    }

    public function unreadCountForUser(User $user, Organization|string $organization): int
    {
        $organizationId = $organization instanceof Organization ? $organization->id : $organization;

        return $user->unreadNotifications()
            ->where('data->organization_id', $organizationId)
            ->count();
    }

    /**
     * @return list<array{
     *     id: string,
     *     type_key: string,
     *     category: string,
     *     severity: string,
     *     title: string,
     *     body: string,
     *     action_url: ?string,
     *     action_label: ?string,
     *     read_at: ?string,
     *     created_at: ?string
     * }>
     */
    public function recentForUser(User $user, Organization|string $organization, int $limit = 8): array
    {
        $organizationId = $organization instanceof Organization ? $organization->id : $organization;

        /** @var Collection<int, DatabaseNotification> $rows */
        $rows = $user->notifications()
            ->where('data->organization_id', $organizationId)
            ->latest('created_at')
            ->limit($limit)
            ->get();

        return array_values($rows
            ->map(fn (DatabaseNotification $notification): array => self::formatNotification($notification))
            ->all());
    }

    /**
     * @return LengthAwarePaginator<int, array{
     *     id: string,
     *     type_key: string,
     *     category: string,
     *     severity: string,
     *     title: string,
     *     body: string,
     *     action_url: ?string,
     *     action_label: ?string,
     *     read_at: ?string,
     *     created_at: ?string
     * }>
     */
    public function paginateForUser(
        User $user,
        Organization|string $organization,
        string $filter = 'all',
        int $perPage = 15,
    ): LengthAwarePaginator {
        $organizationId = $organization instanceof Organization ? $organization->id : $organization;
        $safePerPage = max(5, min(100, $perPage));

        $query = $user->notifications()
            ->where('data->organization_id', $organizationId)
            ->latest('created_at');

        if ($filter === 'unread') {
            $query->whereNull('read_at');
        }

        $paginator = $query->paginate($safePerPage)->withQueryString();

        return $paginator->through(
            fn (DatabaseNotification $notification): array => self::formatNotification($notification),
        );
    }

    public function markAsRead(User $user, Organization|string $organization, string $notificationId): ?DatabaseNotification
    {
        $organizationId = $organization instanceof Organization ? $organization->id : $organization;

        /** @var ?DatabaseNotification $notification */
        $notification = $user->notifications()
            ->whereKey($notificationId)
            ->where('data->organization_id', $organizationId)
            ->first();

        if ($notification === null) {
            return null;
        }

        if ($notification->read_at === null) {
            $notification->markAsRead();
        }

        return $notification;
    }

    public function markAllAsRead(User $user, Organization|string $organization): int
    {
        $organizationId = $organization instanceof Organization ? $organization->id : $organization;

        return $user->unreadNotifications()
            ->where('data->organization_id', $organizationId)
            ->update(['read_at' => now()]);
    }

    public function clearRead(User $user, Organization|string $organization): int
    {
        $organizationId = $organization instanceof Organization ? $organization->id : $organization;

        return $user->readNotifications()
            ->where('data->organization_id', $organizationId)
            ->delete();
    }

    /**
     * @return array{
     *     id: string,
     *     type_key: string,
     *     category: string,
     *     severity: string,
     *     title: string,
     *     body: string,
     *     action_url: ?string,
     *     action_label: ?string,
     *     read_at: ?string,
     *     created_at: ?string
     * }
     */
    public static function formatNotification(DatabaseNotification $notification): array
    {
        $data = $notification->data;

        return [
            'id' => (string) $notification->id,
            'type_key' => is_string($data['type_key'] ?? null) ? $data['type_key'] : 'notification',
            'category' => is_string($data['category'] ?? null) ? $data['category'] : 'system',
            'severity' => is_string($data['severity'] ?? null) ? $data['severity'] : 'info',
            'title' => is_string($data['title'] ?? null) ? $data['title'] : 'Notification',
            'body' => is_string($data['body'] ?? null) ? $data['body'] : '',
            'action_url' => is_string($data['action_url'] ?? null) && $data['action_url'] !== '' ? $data['action_url'] : null,
            'action_label' => is_string($data['action_label'] ?? null) && $data['action_label'] !== '' ? $data['action_label'] : null,
            'read_at' => $notification->read_at?->toIso8601String(),
            'created_at' => $notification->created_at?->toIso8601String(),
        ];
    }
}
