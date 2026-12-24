<?php

namespace App\Console\Commands;

use App\Services\ScheduledAlertDispatchService;
use Illuminate\Console\Command;

class DispatchWorkspaceAlertsCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'folix:dispatch-alerts
        {--only=all : Alert subset to run (all, monthly-report, trial, receivables, follow-ups)}
        {--org= : Optional organization ID to target}
        {--ignore-day-guard : Bypass calendar day guards (1st of month / Monday) for manual local testing}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Dispatch scheduled Folix workspace alerts with strict deduplication.';

    public function handle(ScheduledAlertDispatchService $dispatcher): int
    {
        $only = (string) $this->option('only');
        $orgOption = $this->option('org');
        $orgId = is_string($orgOption) && trim($orgOption) !== '' ? trim($orgOption) : null;
        $ignoreDayGuard = (bool) $this->option('ignore-day-guard');

        $allowed = ['all', 'monthly-report', 'trial', 'receivables', 'follow-ups'];
        if (! in_array($only, $allowed, true)) {
            $this->error("Invalid --only value [{$only}]. Expected one of: ".implode(', ', $allowed).'.');

            return self::INVALID;
        }

        $rows = [];

        if ($only === 'all' || $only === 'monthly-report') {
            $result = $dispatcher->dispatchMonthlyReports($orgId, $ignoreDayGuard);
            $rows[] = ['Monthly Report', $result['sent'], $result['skipped']];
        }

        if ($only === 'all' || $only === 'trial') {
            $result = $dispatcher->dispatchTrialReminders($orgId);
            $rows[] = ['Trial Reminders', $result['sent'], $result['skipped']];
        }

        if ($only === 'all' || $only === 'receivables') {
            $result = $dispatcher->dispatchAgedReceivables($orgId, $ignoreDayGuard);
            $rows[] = ['Aged Receivables', $result['sent'], $result['skipped']];
        }

        if ($only === 'all' || $only === 'follow-ups') {
            $result = $dispatcher->dispatchFollowUpDigests($orgId);
            $rows[] = ['Follow-Up Digest', $result['sent'], $result['skipped']];
        }

        $this->table(['Alert Type', 'Sent', 'Skipped'], $rows);

        return self::SUCCESS;
    }
}
