<?php

namespace App\Services\OnlineBooking;

use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use Carbon\CarbonImmutable;

final class IcsGenerator
{
    public function generate(
        OnlineBookingRequest $booking,
        Organization $organization,
        ?OnlineBookingSetting $setting = null,
    ): string {
        $startUtc = $booking->requested_start_at->utc();
        $endUtc = $booking->requested_end_at->utc();
        $nowUtc = CarbonImmutable::now('UTC');

        $summary = "{$booking->service_name_snapshot} — {$organization->name}";
        $location = $organization->resolvedAddress() ?? '';

        $descriptionLines = [
            "Reference: {$booking->reference_code}",
            "Service: {$booking->service_name_snapshot} ({$booking->duration_minutes} min)",
        ];

        $phone = $organization->resolvedPhone();
        if ($phone !== null) {
            $descriptionLines[] = "Contact: {$phone}";
        }

        if ($setting?->confirmation_note !== null && trim($setting->confirmation_note) !== '') {
            $descriptionLines[] = '';
            $descriptionLines[] = trim($setting->confirmation_note);
        }

        $status = in_array($booking->status, [OnlineBookingRequest::STATUS_CONFIRMED, OnlineBookingRequest::STATUS_RESCHEDULED], true)
            ? 'CONFIRMED'
            : 'TENTATIVE';

        $uid = strtolower($booking->reference_code).'@'.($this->hostForUid());

        $lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//Folix Desk//Online Booking//EN',
            'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH',
            'BEGIN:VEVENT',
            'UID:'.$this->escape($uid),
            'DTSTAMP:'.$nowUtc->format('Ymd\THis\Z'),
            'DTSTART:'.$startUtc->format('Ymd\THis\Z'),
            'DTEND:'.$endUtc->format('Ymd\THis\Z'),
            'SUMMARY:'.$this->escape($summary),
            'DESCRIPTION:'.$this->escape(implode("\n", $descriptionLines)),
            'STATUS:'.$status,
        ];

        if ($location !== '') {
            $lines[] = 'LOCATION:'.$this->escape($location);
        }

        $lines[] = 'END:VEVENT';
        $lines[] = 'END:VCALENDAR';

        $folded = array_map(fn (string $line): string => $this->foldLine($line), $lines);

        return implode("\r\n", $folded)."\r\n";
    }

    public function googleCalendarUrl(
        OnlineBookingRequest $booking,
        Organization $organization,
        ?OnlineBookingSetting $setting = null,
    ): string {
        $startUtc = $booking->requested_start_at->utc()->format('Ymd\THis\Z');
        $endUtc = $booking->requested_end_at->utc()->format('Ymd\THis\Z');

        $details = "Reference: {$booking->reference_code}\nService: {$booking->service_name_snapshot}";
        if ($setting?->confirmation_note !== null && trim($setting->confirmation_note) !== '') {
            $details .= "\n\n".trim($setting->confirmation_note);
        }

        $params = [
            'action' => 'TEMPLATE',
            'text' => "{$booking->service_name_snapshot} — {$organization->name}",
            'dates' => "{$startUtc}/{$endUtc}",
            'details' => $details,
        ];

        $address = $organization->resolvedAddress();
        if ($address !== null) {
            $params['location'] = $address;
        }

        return 'https://calendar.google.com/calendar/render?'.http_build_query($params);
    }

    private function escape(string $value): string
    {
        $value = str_replace("\r\n", "\n", $value);
        $value = str_replace("\r", "\n", $value);
        $value = str_replace('\\', '\\\\', $value);
        $value = str_replace(';', '\;', $value);
        $value = str_replace(',', '\,', $value);

        return str_replace("\n", '\n', $value);
    }

    private function foldLine(string $line): string
    {
        if (strlen($line) <= 75) {
            return $line;
        }

        $chunks = [];
        $remaining = $line;
        $first = true;

        while ($remaining !== '') {
            $limit = $first ? 75 : 74;
            $chunk = mb_strcut($remaining, 0, $limit, 'UTF-8');
            $chunks[] = $first ? $chunk : ' '.$chunk;
            $remaining = substr($remaining, strlen($chunk));
            $first = false;
        }

        return implode("\r\n", $chunks);
    }

    private function hostForUid(): string
    {
        $host = parse_url((string) config('app.url', 'https://folixdesk.com'), PHP_URL_HOST);

        return is_string($host) && $host !== '' ? strtolower($host) : 'folixdesk.com';
    }
}
