<?php

namespace App\Console\Commands;

use App\Services\CommunicationLogService;
use Illuminate\Console\Command;

final class PruneCommunicationBodiesCommand extends Command
{
    protected $signature = 'folix:prune-communication-bodies {--days=90 : Prune stored HTML and text bodies older than this many days}';

    protected $description = 'Prune archived HTML and plain-text email bodies from communication_logs while keeping audit metadata intact.';

    public function handle(CommunicationLogService $logs): int
    {
        $days = max(1, (int) $this->option('days'));
        $pruned = $logs->pruneBodies($days);

        $this->info("Pruned {$pruned} communication log body record(s) older than {$days} day(s).");

        return self::SUCCESS;
    }
}
