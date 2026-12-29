<?php

namespace App\Services;

use App\Enums\OrganizationRole;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Notifications\AgedPendingReceivablesNotification;
use App\Notifications\DailyFollowUpDigestNotification;
use App\Notifications\MonthlyReportReadyNotification;
use App\Notifications\NewIntakeSubmissionNotification;
use App\Notifications\TeamInviteAcceptedNotification;
use App\Notifications\TrialEndingSoonNotification;
use App\Support\OrganizationContext;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;

/**
 * Dispatches scheduled and real-time org-scoped workspace alerts with strict deduplication.
 */
final class ScheduledAlertDispatchService
{
    /**
     * @var list<int>
     */
    public const TRIAL_MILESTONE_DAYS = [7, 3, 1];

    public function __construct(
        private WorkspaceNotificationService $notifications,
        private OrganizationContext $context,
    ) {}

    /**
     * @return array{sent: int, skipped: int}
     */
    public function dispatchMonthlyReports(?string $organizationId = null, bool $ignoreDayGuard = false): array
    {
        $sent = 0;
        $skipped = 0;

        foreach ($this->eligibleOrganizations($organizationId) as $org) {
            $tz = $org->timezone ?: 'Asia/Manila';
            $nowLocal = CarbonImmutable::now($tz);

            if (! $ignoreDayGuard && $nowLocal->day !== 1) {
                $skipped++;

                continue;
            }

            $prevMonth = $nowLocal->subMonthNoOverflow();
            $monthKey = $prevMonth->format('Y-m');
            $monthLabel = $prevMonth->format('F Y');
            $dateFrom = $prevMonth->startOfMonth()->format('Y-m-d');
            $dateTo = $prevMonth->endOfMonth()->format('Y-m-d');
            $startUtc = $prevMonth->startOfMonth()->utc();
            $endUtc = $prevMonth->endOfMonth()->utc();
            $dedupeKey = "monthly_report:{$org->id}:{$monthKey}";

            $stats = $this->context->run($org->id, function () use ($startUtc, $endUtc): array {
                $confirmedMinor = (int) Payment::query()
                    ->where('status', Payment::STATUS_CONFIRMED)
                    ->whereBetween('paid_at', [$startUtc, $endUtc])
                    ->sum('amount_minor');

                $visitCount = ServiceRecord::query()
                    ->whereBetween('occurred_at', [$startUtc, $endUtc])
                    ->count();

                return [
                    'confirmedMinor' => $confirmedMinor,
                    'visitCount' => $visitCount,
                ];
            });

            $formattedTotal = self::formatMoney($stats['confirmedMinor'], $org->default_currency ?: 'PHP');

            foreach ($this->ownersFor($org) as $owner) {
                if ($this->notifications->hasAlreadySent($owner, $org, $dedupeKey)) {
                    $skipped++;

                    continue;
                }

                $channels = $this->notifications->resolveChannels(
                    $owner,
                    emailPreferenceKey: 'email_monthly_report',
                    alwaysInApp: true,
                );

                $owner->notify(new MonthlyReportReadyNotification(
                    organizationId: $org->id,
                    organizationName: $org->name,
                    monthKey: $monthKey,
                    monthLabel: $monthLabel,
                    dateFrom: $dateFrom,
                    dateTo: $dateTo,
                    confirmedTotalFormatted: $formattedTotal,
                    visitCount: $stats['visitCount'],
                    channels: $channels,
                ));
                $sent++;
            }
        }

        return ['sent' => $sent, 'skipped' => $skipped];
    }

    /**
     * @return array{sent: int, skipped: int}
     */
    public function dispatchTrialReminders(?string $organizationId = null): array
    {
        $sent = 0;
        $skipped = 0;

        foreach ($this->eligibleOrganizations($organizationId) as $org) {
            if ($org->subscription_status !== Organization::SUBSCRIPTION_TRIALING || $org->trial_ends_at === null) {
                $skipped++;

                continue;
            }

            $tz = $org->timezone ?: 'Asia/Manila';
            $todayLocal = CarbonImmutable::now($tz)->startOfDay();
            $endsLocal = CarbonImmutable::instance($org->trial_ends_at)->setTimezone($tz);

            if (! $endsLocal->isFuture()) {
                $skipped++;

                continue;
            }

            $daysRemaining = (int) $todayLocal->diffInDays($endsLocal->startOfDay(), false);

            if (! in_array($daysRemaining, self::TRIAL_MILESTONE_DAYS, true)) {
                $skipped++;

                continue;
            }

            $expiryDateKey = $endsLocal->format('Y-m-d');
            $expiryDateLabel = $endsLocal->format('M j, Y');
            $dedupeKey = "trial_ending:{$org->id}:{$daysRemaining}d:{$expiryDateKey}";

            foreach ($this->ownersFor($org) as $owner) {
                if ($this->notifications->hasAlreadySent($owner, $org, $dedupeKey)) {
                    $skipped++;

                    continue;
                }

                $channels = $this->notifications->resolveChannels(
                    $owner,
                    emailPreferenceKey: 'email_trial_reminders',
                    alwaysInApp: true,
                );

                $owner->notify(new TrialEndingSoonNotification(
                    organizationId: $org->id,
                    organizationName: $org->name,
                    daysRemaining: $daysRemaining,
                    expiryDateKey: $expiryDateKey,
                    expiryDateLabel: $expiryDateLabel,
                    channels: $channels,
                ));
                $sent++;
            }
        }

        return ['sent' => $sent, 'skipped' => $skipped];
    }

    /**
     * @return array{sent: int, skipped: int}
     */
    public function dispatchAgedReceivables(?string $organizationId = null, bool $ignoreDayGuard = false): array
    {
        $sent = 0;
        $skipped = 0;

        foreach ($this->eligibleOrganizations($organizationId) as $org) {
            if (! $org->accepts_third_party_payers) {
                $skipped++;

                continue;
            }

            $tz = $org->timezone ?: 'Asia/Manila';
            $nowLocal = CarbonImmutable::now($tz);

            if (! $ignoreDayGuard && ! $nowLocal->isMonday()) {
                $skipped++;

                continue;
            }

            $cutoffUtc = $nowLocal->subDays(14)->utc();
            $isoYearWeek = $nowLocal->format('o').'-W'.$nowLocal->format('W');
            $dedupeKey = "aged_receivables:{$org->id}:{$isoYearWeek}";

            $stats = $this->context->run($org->id, function () use ($cutoffUtc): array {
                $query = Payment::query()
                    ->thirdPartyReceivable()
                    ->where('status', Payment::STATUS_PENDING)
                    ->where('created_at', '<', $cutoffUtc);

                return [
                    'count' => (clone $query)->count(),
                    'totalMinor' => (int) (clone $query)->sum('amount_minor'),
                ];
            });

            if ($stats['count'] === 0) {
                $skipped++;

                continue;
            }

            $formattedTotal = self::formatMoney($stats['totalMinor'], $org->default_currency ?: 'PHP');
            $labels = WorkspaceOrganization::labelsFor($org);

            foreach ($this->ownersFor($org) as $owner) {
                if ($this->notifications->hasAlreadySent($owner, $org, $dedupeKey)) {
                    $skipped++;

                    continue;
                }

                $channels = $this->notifications->resolveChannels(
                    $owner,
                    emailPreferenceKey: 'email_aged_receivables',
                    alwaysInApp: true,
                );

                $owner->notify(new AgedPendingReceivablesNotification(
                    organizationId: $org->id,
                    organizationName: $org->name,
                    isoYearWeek: $isoYearWeek,
                    claimCount: $stats['count'],
                    totalFormatted: $formattedTotal,
                    receivablesLabel: $labels['receivables'],
                    channels: $channels,
                ));
                $sent++;
            }
        }

        return ['sent' => $sent, 'skipped' => $skipped];
    }

    /**
     * @return array{sent: int, skipped: int}
     */
    public function dispatchFollowUpDigests(?string $organizationId = null): array
    {
        $sent = 0;
        $skipped = 0;

        foreach ($this->eligibleOrganizations($organizationId) as $org) {
            $tz = $org->timezone ?: 'Asia/Manila';
            $todayLocal = CarbonImmutable::now($tz)->format('Y-m-d');
            $dedupeKey = "follow_up_digest:{$org->id}:{$todayLocal}";

            $stats = $this->context->run($org->id, function () use ($todayLocal): array {
                $base = ServiceRecord::query()
                    ->whereNull('follow_up_completed_at')
                    ->whereNotNull('next_follow_up_at');

                return [
                    'overdue' => (clone $base)->whereDate('next_follow_up_at', '<', $todayLocal)->count(),
                    'dueToday' => (clone $base)->whereDate('next_follow_up_at', '=', $todayLocal)->count(),
                ];
            });

            if ($stats['overdue'] === 0 && $stats['dueToday'] === 0) {
                $skipped++;

                continue;
            }

            foreach ($this->membersFor($org) as $member) {
                if ($this->notifications->hasAlreadySent($member, $org, $dedupeKey)) {
                    $skipped++;

                    continue;
                }

                $channels = $this->notifications->resolveChannels(
                    $member,
                    inAppPreferenceKey: 'in_app_follow_up_digest',
                );

                if ($channels === []) {
                    $skipped++;

                    continue;
                }

                $member->notify(new DailyFollowUpDigestNotification(
                    organizationId: $org->id,
                    dateKey: $todayLocal,
                    overdueCount: $stats['overdue'],
                    dueTodayCount: $stats['dueToday'],
                ));
                $sent++;
            }
        }

        return ['sent' => $sent, 'skipped' => $skipped];
    }

    public function notifyIntakeSubmitted(
        Organization $organization,
        IntakeForm $form,
        IntakeSubmission $submission,
        ?string $respondentName,
    ): void {
        $displayName = is_string($respondentName) && trim($respondentName) !== ''
            ? trim($respondentName)
            : 'A new client';
        $dedupeKey = "intake_submitted:{$organization->id}:{$submission->id}";

        foreach ($this->membersFor($organization) as $member) {
            if ($this->notifications->hasAlreadySent($member, $organization, $dedupeKey)) {
                continue;
            }

            $channels = $this->notifications->resolveChannels(
                $member,
                inAppPreferenceKey: 'in_app_intake_submissions',
            );

            if ($channels === []) {
                continue;
            }

            $member->notify(new NewIntakeSubmissionNotification(
                organizationId: $organization->id,
                submissionId: $submission->id,
                respondentName: $displayName,
                formName: $form->name,
            ));
        }
    }

    public function notifyTeamInviteAccepted(
        Organization $organization,
        OrganizationInvitation $invitation,
        User $acceptedUser,
    ): void {
        $roleLabel = OrganizationRole::tryFrom($invitation->role)?->label() ?? ucfirst($invitation->role);
        $dedupeKey = "team_invite_accepted:{$organization->id}:{$invitation->id}";

        foreach ($this->ownersFor($organization) as $owner) {
            if ($owner->is($acceptedUser)) {
                continue;
            }

            if ($this->notifications->hasAlreadySent($owner, $organization, $dedupeKey)) {
                continue;
            }

            $channels = $this->notifications->resolveChannels(
                $owner,
                inAppPreferenceKey: 'in_app_team_invites',
            );

            if ($channels === []) {
                continue;
            }

            $owner->notify(new TeamInviteAcceptedNotification(
                organizationId: $organization->id,
                inviteId: $invitation->id,
                memberName: $acceptedUser->name,
                roleLabel: $roleLabel,
                memberUserId: $acceptedUser->id,
            ));
        }
    }

    /**
     * @return Collection<int, Organization>
     */
    private function eligibleOrganizations(?string $organizationId): Collection
    {
        $query = Organization::query()->whereNotNull('onboarding_completed_at');

        if (is_string($organizationId) && trim($organizationId) !== '') {
            $query->whereKey(trim($organizationId));
        }

        /** @var Collection<int, Organization> $filtered */
        $filtered = $query->get()
            ->filter(fn (Organization $org): bool => $org->hasActiveAccess())
            ->values();

        return $filtered;
    }

    /**
     * @return Collection<int, User>
     */
    private function ownersFor(Organization $organization): Collection
    {
        return $organization->users()
            ->wherePivot('role', OrganizationRole::Owner->value)
            ->get();
    }

    /**
     * @return Collection<int, User>
     */
    private function membersFor(Organization $organization): Collection
    {
        return $organization->users()
            ->wherePivotIn('role', [OrganizationRole::Owner->value, OrganizationRole::Staff->value])
            ->get();
    }

    private static function formatMoney(int $amountMinor, string $currency): string
    {
        $prefix = $currency === 'PHP' ? '₱' : $currency.' ';

        return $prefix.number_format($amountMinor / 100, 2);
    }
}
