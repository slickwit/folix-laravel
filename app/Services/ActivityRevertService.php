<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\Appointment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Support\AuditLog;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class ActivityRevertService
{
    /**
     * Strict allowlist of safe, non-financial, non-legal operational events.
     *
     * @var list<string>
     */
    public const ALLOWLIST = [
        'catalog_archived',
        'catalog_activated',
        'follow_up_completed',
        'appointment_status_changed',
        'appointment_cancelled',
    ];

    /**
     * Preload target models for allowlisted activities on a page to avoid N+1 queries
     * and stay compliant with Model::preventLazyLoading().
     *
     * @param  Collection<int, Activity>  $activities
     * @return array<string, mixed>
     */
    public function preloadTargets(Collection $activities): array
    {
        $catalogIds = [];
        $serviceRecordIds = [];
        $appointmentIds = [];

        foreach ($activities as $activity) {
            if (! in_array($activity->event, self::ALLOWLIST, true) || $activity->subject_id === null) {
                continue;
            }

            if ($activity->subject_type === (new ServiceCatalogItem)->getMorphClass()) {
                $catalogIds[] = (string) $activity->subject_id;
            } elseif ($activity->subject_type === (new ServiceRecord)->getMorphClass()) {
                $serviceRecordIds[] = (string) $activity->subject_id;
            } elseif ($activity->subject_type === (new Appointment)->getMorphClass()) {
                $appointmentIds[] = (string) $activity->subject_id;
            }
        }

        $targets = [];

        if ($catalogIds !== []) {
            foreach (ServiceCatalogItem::query()->whereIn('id', array_unique($catalogIds))->get() as $item) {
                $targets[$this->targetKey($item->getMorphClass(), (string) $item->id)] = $item;
            }
        }

        if ($serviceRecordIds !== []) {
            foreach (ServiceRecord::query()->whereIn('id', array_unique($serviceRecordIds))->get() as $record) {
                $targets[$this->targetKey($record->getMorphClass(), (string) $record->id)] = $record;
            }
        }

        if ($appointmentIds !== []) {
            foreach (Appointment::query()->whereIn('id', array_unique($appointmentIds))->get() as $appointment) {
                $targets[$this->targetKey($appointment->getMorphClass(), (string) $appointment->id)] = $appointment;
            }
        }

        return $targets;
    }

    /**
     * @param  array<string, mixed>|null  $preloadedTargets
     * @return array{can_revert: bool, is_reverted: bool, revert_summary: ?string, reason: ?string}
     */
    public function evaluate(Activity $activity, ?array $preloadedTargets = null): array
    {
        $properties = $activity->properties?->toArray() ?? [];
        $isReverted = $this->isReverted($properties);

        if ($isReverted) {
            return [
                'can_revert' => false,
                'is_reverted' => true,
                'revert_summary' => null,
                'reason' => 'This activity entry has already been reverted.',
            ];
        }

        if (! in_array($activity->event, self::ALLOWLIST, true)) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'This activity type cannot be reverted.',
            ];
        }

        $target = $this->resolveTarget($activity, $preloadedTargets);

        if ($target === null) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'The target record is no longer available.',
            ];
        }

        return match ($activity->event) {
            'catalog_archived', 'catalog_activated' => $this->evaluateCatalogToggle($activity, $properties, $target),
            'follow_up_completed' => $this->evaluateFollowUpCompleted($properties, $target),
            'appointment_status_changed', 'appointment_cancelled' => $this->evaluateAppointmentStatus($properties, $target),
            default => [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'This activity type cannot be reverted.',
            ],
        };
    }

    public function revert(Activity $activity): Activity
    {
        return DB::transaction(function () use ($activity): Activity {
            $lockedActivity = Activity::query()
                ->whereKey($activity->id)
                ->lockForUpdate()
                ->firstOrFail();

            $properties = $lockedActivity->properties?->toArray() ?? [];

            if ($this->isReverted($properties)) {
                abort(422, 'This activity entry has already been reverted.');
            }

            if (! in_array($lockedActivity->event, self::ALLOWLIST, true)) {
                abort(422, 'This activity type cannot be reverted.');
            }

            $target = $this->resolveLockedTarget($lockedActivity);

            if ($target === null) {
                abort(422, 'The target record is no longer available.');
            }

            $evaluation = $this->evaluate($lockedActivity, [
                $this->targetKey($target->getMorphClass(), (string) $target->getKey()) => $target,
            ]);

            if (! $evaluation['can_revert']) {
                abort(422, $evaluation['reason'] ?? 'This activity entry can no longer be reverted.');
            }

            $restoredMeta = $this->applyRevert($lockedActivity, $properties, $target);

            $revertActivity = AuditLog::record(
                $lockedActivity->log_name ?? 'services',
                'reverted',
                $restoredMeta['description'],
                $target,
                [
                    'reverted_activity_id' => $lockedActivity->id,
                    'reverted_event' => $lockedActivity->event,
                    ...$restoredMeta['properties'],
                ],
            );

            $updatedProperties = [
                ...$properties,
                'reverted_at' => now()->toIso8601String(),
                'reverted_by_activity_id' => $revertActivity?->id,
            ];

            $lockedActivity->forceFill([
                'properties' => $updatedProperties,
            ])->save();

            return $revertActivity ?? $lockedActivity;
        });
    }

    /**
     * @param  array<string, mixed>  $properties
     */
    private function isReverted(array $properties): bool
    {
        return ($properties['reverted_at'] ?? null) !== null
            || ($properties['reverted_by_activity_id'] ?? null) !== null;
    }

    /**
     * @param  array<string, mixed>|null  $preloadedTargets
     */
    private function resolveTarget(Activity $activity, ?array $preloadedTargets): mixed
    {
        if ($activity->subject_type === null || $activity->subject_id === null) {
            return null;
        }

        $key = $this->targetKey($activity->subject_type, (string) $activity->subject_id);

        if ($preloadedTargets !== null) {
            return $preloadedTargets[$key] ?? null;
        }

        return match ($activity->subject_type) {
            (new ServiceCatalogItem)->getMorphClass() => ServiceCatalogItem::query()->find($activity->subject_id),
            (new ServiceRecord)->getMorphClass() => ServiceRecord::query()->find($activity->subject_id),
            (new Appointment)->getMorphClass() => Appointment::query()->find($activity->subject_id),
            default => null,
        };
    }

    private function resolveLockedTarget(Activity $activity): mixed
    {
        if ($activity->subject_type === null || $activity->subject_id === null) {
            return null;
        }

        return match ($activity->subject_type) {
            (new ServiceCatalogItem)->getMorphClass() => ServiceCatalogItem::query()->whereKey($activity->subject_id)->lockForUpdate()->first(),
            (new ServiceRecord)->getMorphClass() => ServiceRecord::query()->whereKey($activity->subject_id)->lockForUpdate()->first(),
            (new Appointment)->getMorphClass() => Appointment::query()->whereKey($activity->subject_id)->lockForUpdate()->first(),
            default => null,
        };
    }

    /**
     * @param  array<string, mixed>  $properties
     * @return array{can_revert: bool, is_reverted: bool, revert_summary: ?string, reason: ?string}
     */
    private function evaluateCatalogToggle(Activity $activity, array $properties, mixed $target): array
    {
        if (! $target instanceof ServiceCatalogItem) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'Invalid service catalog target.',
            ];
        }

        $expectedTo = is_bool($properties['to_is_active'] ?? null)
            ? $properties['to_is_active']
            : ($activity->event === 'catalog_activated');

        $restoreTo = is_bool($properties['from_is_active'] ?? null)
            ? $properties['from_is_active']
            : ! $expectedTo;

        if ($target->is_active !== $expectedTo) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'This service catalog item has already changed state since this action.',
            ];
        }

        $summary = $restoreTo
            ? "Restore \"{$target->name}\" back to active in Service Catalog?"
            : "Archive \"{$target->name}\" in Service Catalog again?";

        return [
            'can_revert' => true,
            'is_reverted' => false,
            'revert_summary' => $summary,
            'reason' => null,
        ];
    }

    /**
     * @param  array<string, mixed>  $properties
     * @return array{can_revert: bool, is_reverted: bool, revert_summary: ?string, reason: ?string}
     */
    private function evaluateFollowUpCompleted(array $properties, mixed $target): array
    {
        if (! $target instanceof ServiceRecord) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'Invalid service record target.',
            ];
        }

        if ($target->follow_up_completed_at === null) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'This follow-up is already open.',
            ];
        }

        $date = is_string($properties['next_follow_up_at'] ?? null) && $properties['next_follow_up_at'] !== ''
            ? $properties['next_follow_up_at']
            : $target->next_follow_up_at?->format('Y-m-d');

        $dateSuffix = $date ? " (due {$date})" : '';

        return [
            'can_revert' => true,
            'is_reverted' => false,
            'revert_summary' => "Reopen the follow-up for \"{$target->title}\"{$dateSuffix}?",
            'reason' => null,
        ];
    }

    /**
     * @param  array<string, mixed>  $properties
     * @return array{can_revert: bool, is_reverted: bool, revert_summary: ?string, reason: ?string}
     */
    private function evaluateAppointmentStatus(array $properties, mixed $target): array
    {
        if (! $target instanceof Appointment) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'Invalid appointment target.',
            ];
        }

        $fromStatus = is_string($properties['from_status'] ?? null) ? $properties['from_status'] : null;
        $toStatus = is_string($properties['to_status'] ?? null) ? $properties['to_status'] : null;

        if ($fromStatus === null || $toStatus === null || ! in_array($fromStatus, Appointment::STATUSES, true)) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'This activity entry is missing status history required to revert.',
            ];
        }

        if ($toStatus === Appointment::STATUS_COMPLETED || $target->status === Appointment::STATUS_COMPLETED) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'Completed appointments cannot be reverted from the activity log.',
            ];
        }

        if ($target->service_record_id !== null) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'Appointments already linked to a service record cannot be reverted.',
            ];
        }

        if ($target->status !== $toStatus) {
            return [
                'can_revert' => false,
                'is_reverted' => false,
                'revert_summary' => null,
                'reason' => 'This appointment has already changed status since this action.',
            ];
        }

        $fromLabel = str_replace('_', ' ', $fromStatus);
        $toLabel = str_replace('_', ' ', $toStatus);

        return [
            'can_revert' => true,
            'is_reverted' => false,
            'revert_summary' => "Restore appointment for \"{$target->client_name}\" from {$toLabel} back to {$fromLabel}?",
            'reason' => null,
        ];
    }

    /**
     * @param  array<string, mixed>  $properties
     * @return array{description: string, properties: array<string, mixed>}
     */
    private function applyRevert(Activity $activity, array $properties, mixed $target): array
    {
        if (($activity->event === 'catalog_archived' || $activity->event === 'catalog_activated') && $target instanceof ServiceCatalogItem) {
            $expectedTo = is_bool($properties['to_is_active'] ?? null)
                ? $properties['to_is_active']
                : ($activity->event === 'catalog_activated');
            $restoreTo = is_bool($properties['from_is_active'] ?? null)
                ? $properties['from_is_active']
                : ! $expectedTo;

            $target->forceFill(['is_active' => $restoreTo])->save();

            return [
                'description' => $restoreTo
                    ? "Reverted archive for service catalog item: {$target->name}."
                    : "Reverted activation for service catalog item: {$target->name}.",
                'properties' => [
                    'restored_is_active' => $restoreTo,
                ],
            ];
        }

        if ($activity->event === 'follow_up_completed' && $target instanceof ServiceRecord) {
            $storedDate = is_string($properties['next_follow_up_at'] ?? null) && $properties['next_follow_up_at'] !== ''
                ? $properties['next_follow_up_at']
                : null;

            if ($storedDate !== null) {
                $target->rescheduleFollowUp($storedDate);
            } else {
                $target->undoFollowUpDone();
            }

            return [
                'description' => "Reverted follow-up completion for {$target->title}.",
                'properties' => [
                    'next_follow_up_at' => $target->next_follow_up_at?->format('Y-m-d'),
                    'follow_up_completed_at' => null,
                ],
            ];
        }

        if (($activity->event === 'appointment_status_changed' || $activity->event === 'appointment_cancelled') && $target instanceof Appointment) {
            $fromStatus = (string) $properties['from_status'];
            $toStatus = (string) $properties['to_status'];

            $target->forceFill(['status' => $fromStatus])->save();

            return [
                'description' => "Reverted appointment status for {$target->client_name} from {$toStatus} back to {$fromStatus}.",
                'properties' => [
                    'from_status' => $toStatus,
                    'to_status' => $fromStatus,
                ],
            ];
        }

        abort(422, 'This activity type cannot be reverted.');
    }

    private function targetKey(string $morphClass, string $id): string
    {
        return "{$morphClass}:{$id}";
    }
}
