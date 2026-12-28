<?php

namespace App\Listeners;

use App\Services\CommunicationLogService;
use Illuminate\Mail\Events\MessageSent;

final class RecordSentMailListener
{
    public function __construct(
        private readonly CommunicationLogService $logs,
    ) {}

    public function handle(MessageSent $event): void
    {
        $this->logs->recordFromSentMessage($event);
    }
}
