<?php

namespace App\Listeners;

use App\Services\CommunicationLogService;
use Illuminate\Mail\Events\MessageSending;

final class StripAndCaptureMailMetadataListener
{
    public function __construct(
        private readonly CommunicationLogService $logs,
    ) {}

    public function handle(MessageSending $event): void
    {
        $this->logs->captureAndStripHeaders($event);
    }
}
