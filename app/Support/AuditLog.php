<?php

namespace App\Support;

use Illuminate\Database\Eloquent\Model;

/**
 * Central RA 10173 audit logger ensuring every entry is org-scoped and privacy-safe.
 */
final class AuditLog
{
    /**
     * @param  array<string, mixed>  $properties
     */
    public static function record(
        string $category,
        string $event,
        string $description,
        ?Model $subject = null,
        array $properties = [],
        ?Model $causer = null,
        bool $anonymous = false,
    ): void {
        if (app(OrganizationContext::class)->id() === null) {
            return;
        }

        $logger = activity($category)->event($event);

        if ($subject !== null) {
            $logger->performedOn($subject);
        }

        if ($anonymous) {
            $logger->causedByAnonymous();
        } elseif ($causer !== null) {
            $logger->causedBy($causer);
        }

        if ($properties !== []) {
            $logger->withProperties($properties);
        }

        $logger->log($description);
    }
}
