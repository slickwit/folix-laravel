<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Intentionally omits BelongsToOrganization global scope so public /book/{slug}
 * routes can resolve settings directly. Authenticated queries must always scope
 * explicitly by organization_id.
 *
 * @property string $id
 * @property string $organization_id
 * @property bool $is_enabled
 * @property string $slug
 * @property string $booking_mode
 * @property string|null $headline
 * @property string|null $welcome_message
 * @property string $accent_color
 * @property array<string, mixed>|null $weekly_hours
 * @property array<int, mixed>|null $blocked_dates
 * @property int $slot_interval_minutes
 * @property int $default_duration_minutes
 * @property int $buffer_minutes
 * @property bool $allow_overlapping_bookings
 * @property bool $notify_missed_bookings
 * @property int $missed_grace_minutes
 * @property int $max_concurrent_bookings
 * @property int $min_lead_time_minutes
 * @property int $max_advance_days
 * @property bool $show_prices
 * @property bool $require_email
 * @property bool $link_intake_form
 * @property string|null $notification_email
 * @property string|null $custom_reply_template
 * @property string|null $confirmation_note
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 * @property-read Organization $organization
 */
class OnlineBookingSetting extends Model
{
    use HasUlids;

    public const MODE_REQUEST = 'request';

    public const MODE_INSTANT = 'instant';

    /**
     * @var list<string>
     */
    public const BOOKING_MODES = [
        self::MODE_REQUEST,
        self::MODE_INSTANT,
    ];

    /**
     * @var list<int>
     */
    public const SLOT_INTERVALS = [15, 20, 30, 45, 60];

    /**
     * @var list<int>
     */
    public const MISSED_GRACE_OPTIONS = [0, 15, 30, 45, 60];

    /**
     * @var list<string>
     */
    public const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

    public const DEFAULT_ACCENT_COLOR = '#059669';

    protected $fillable = [
        'organization_id',
        'is_enabled',
        'slug',
        'booking_mode',
        'headline',
        'welcome_message',
        'accent_color',
        'weekly_hours',
        'blocked_dates',
        'slot_interval_minutes',
        'default_duration_minutes',
        'buffer_minutes',
        'allow_overlapping_bookings',
        'notify_missed_bookings',
        'missed_grace_minutes',
        'max_concurrent_bookings',
        'min_lead_time_minutes',
        'max_advance_days',
        'show_prices',
        'require_email',
        'link_intake_form',
        'notification_email',
        'custom_reply_template',
        'confirmation_note',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_enabled' => 'boolean',
            'weekly_hours' => 'array',
            'blocked_dates' => 'array',
            'slot_interval_minutes' => 'integer',
            'default_duration_minutes' => 'integer',
            'buffer_minutes' => 'integer',
            'allow_overlapping_bookings' => 'boolean',
            'notify_missed_bookings' => 'boolean',
            'missed_grace_minutes' => 'integer',
            'max_concurrent_bookings' => 'integer',
            'min_lead_time_minutes' => 'integer',
            'max_advance_days' => 'integer',
            'show_prices' => 'boolean',
            'require_email' => 'boolean',
            'link_intake_form' => 'boolean',
            'created_at' => 'immutable_datetime',
            'updated_at' => 'immutable_datetime',
        ];
    }

    /**
     * @return array<string, array{enabled: bool, start: string, end: string, break_start: string|null, break_end: string|null}>
     */
    public static function defaultWeeklyHours(): array
    {
        return [
            'mon' => ['enabled' => true, 'start' => '09:00', 'end' => '18:00', 'break_start' => '12:00', 'break_end' => '13:00'],
            'tue' => ['enabled' => true, 'start' => '09:00', 'end' => '18:00', 'break_start' => '12:00', 'break_end' => '13:00'],
            'wed' => ['enabled' => true, 'start' => '09:00', 'end' => '18:00', 'break_start' => '12:00', 'break_end' => '13:00'],
            'thu' => ['enabled' => true, 'start' => '09:00', 'end' => '18:00', 'break_start' => '12:00', 'break_end' => '13:00'],
            'fri' => ['enabled' => true, 'start' => '09:00', 'end' => '18:00', 'break_start' => '12:00', 'break_end' => '13:00'],
            'sat' => ['enabled' => true, 'start' => '09:00', 'end' => '18:00', 'break_start' => '12:00', 'break_end' => '13:00'],
            'sun' => ['enabled' => false, 'start' => '09:00', 'end' => '17:00', 'break_start' => null, 'break_end' => null],
        ];
    }

    /**
     * @return array<string, array{enabled: bool, start: string, end: string, break_start: string|null, break_end: string|null}>
     */
    public function resolvedWeeklyHours(): array
    {
        $defaults = self::defaultWeeklyHours();
        $raw = is_array($this->weekly_hours) ? $this->weekly_hours : [];
        $resolved = [];

        foreach ($defaults as $day => $defaultRule) {
            $incoming = isset($raw[$day]) && is_array($raw[$day]) ? $raw[$day] : [];
            $breakStart = isset($incoming['break_start']) && is_string($incoming['break_start']) && trim($incoming['break_start']) !== ''
                ? trim($incoming['break_start'])
                : (array_key_exists('break_start', $incoming) ? null : $defaultRule['break_start']);
            $breakEnd = isset($incoming['break_end']) && is_string($incoming['break_end']) && trim($incoming['break_end']) !== ''
                ? trim($incoming['break_end'])
                : (array_key_exists('break_end', $incoming) ? null : $defaultRule['break_end']);

            $resolved[$day] = [
                'enabled' => array_key_exists('enabled', $incoming) ? (bool) $incoming['enabled'] : $defaultRule['enabled'],
                'start' => isset($incoming['start']) && is_string($incoming['start']) && preg_match('/^\d{2}:\d{2}$/', $incoming['start']) === 1
                    ? $incoming['start']
                    : $defaultRule['start'],
                'end' => isset($incoming['end']) && is_string($incoming['end']) && preg_match('/^\d{2}:\d{2}$/', $incoming['end']) === 1
                    ? $incoming['end']
                    : $defaultRule['end'],
                'break_start' => ($breakStart !== null && preg_match('/^\d{2}:\d{2}$/', $breakStart) === 1) ? $breakStart : null,
                'break_end' => ($breakEnd !== null && preg_match('/^\d{2}:\d{2}$/', $breakEnd) === 1) ? $breakEnd : null,
            ];
        }

        return $resolved;
    }

    /**
     * @return list<string>
     */
    public function resolvedBlockedDates(): array
    {
        $raw = is_array($this->blocked_dates) ? $this->blocked_dates : [];
        $dates = [];

        foreach ($raw as $item) {
            if (is_string($item) && preg_match('/^\d{4}-\d{2}-\d{2}$/', trim($item)) === 1) {
                $dates[] = trim($item);
            }
        }

        $dates = array_values(array_unique($dates));
        sort($dates);

        return $dates;
    }

    public function effectiveMaxConcurrentBookings(): int
    {
        if (! $this->allow_overlapping_bookings) {
            return 1;
        }

        return max(1, (int) $this->max_concurrent_bookings);
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }
}
