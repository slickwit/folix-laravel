<?php

namespace App\Console\Commands;

use App\Services\OnlineBooking\ProcessMissedBookingsService;
use Illuminate\Console\Command;

class ProcessMissedOnlineBookingsCommand extends Command
{
    protected $signature = 'online-booking:process-missed
        {--dry-run : Preview expired and past-due bookings without modifying records or sending alerts}
        {--org= : Optional organization ID to process}';

    protected $description = 'Expire unanswered pending online booking requests and alert organizations about past-due confirmed bookings.';

    public function handle(ProcessMissedBookingsService $service): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $orgOption = $this->option('org');
        $orgId = is_string($orgOption) && trim($orgOption) !== '' ? trim($orgOption) : null;

        $summary = $service->process($orgId, $dryRun);

        $prefix = $dryRun ? '[DRY RUN] ' : '';
        $this->table(
            [$prefix.'Metric', 'Count'],
            [
                ['Pending Requests Expired', $summary['expired_count']],
                ['Past-Due Bookings Flagged', $summary['past_due_notified_count']],
                ['In-App Notifications Sent', $summary['notifications_sent']],
                ['Org Emails Queued', $summary['emails_queued']],
            ],
        );

        return self::SUCCESS;
    }
}
