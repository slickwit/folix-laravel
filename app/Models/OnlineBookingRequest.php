<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\URL;

/**
 * Intentionally omits BelongsToOrganization global scope so public /book/{slug}
 * submissions and queued mailables can operate cleanly. Authenticated queries
 * must always scope explicitly by organization_id.
 *
 * @property string $id
 * @property string $organization_id
 * @property string $reference_code
 * @property string|null $idempotency_key
 * @property string|null $service_id
 * @property string $service_name_snapshot
 * @property int|null $service_price_minor
 * @property int $duration_minutes
 * @property string|null $appointment_id
 * @property string $client_name
 * @property string $client_phone
 * @property string|null $client_email
 * @property string|null $client_notes
 * @property CarbonImmutable $requested_start_at
 * @property CarbonImmutable $requested_end_at
 * @property string $status
 * @property string|null $staff_note
 * @property string|null $source_channel
 * @property int|null $handled_by
 * @property CarbonImmutable|null $handled_at
 * @property CarbonImmutable|null $expired_at
 * @property CarbonImmutable|null $missed_notified_at
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 * @property-read Organization $organization
 * @property-read ServiceCatalogItem|null $service
 * @property-read Appointment|null $appointment
 * @property-read User|null $handler
 */
class OnlineBookingRequest extends Model
{
    use HasUlids;

    public const STATUS_PENDING = 'pending';

    public const STATUS_CONFIRMED = 'confirmed';

    public const STATUS_RESCHEDULED = 'rescheduled';

    public const STATUS_DECLINED = 'declined';

    public const STATUS_CANCELLED = 'cancelled';

    public const STATUS_EXPIRED = 'expired';

    /**
     * @var list<string>
     */
    public const STATUSES = [
        self::STATUS_PENDING,
        self::STATUS_CONFIRMED,
        self::STATUS_RESCHEDULED,
        self::STATUS_EXPIRED,
        self::STATUS_DECLINED,
        self::STATUS_CANCELLED,
    ];

    /**
     * @var list<string>
     */
    public const SOURCE_CHANNELS = ['fb', 'ig', 'sms', 'viber', 'qr', 'direct'];

    protected $fillable = [
        'organization_id',
        'reference_code',
        'idempotency_key',
        'service_id',
        'service_name_snapshot',
        'service_price_minor',
        'duration_minutes',
        'appointment_id',
        'client_name',
        'client_phone',
        'client_email',
        'client_notes',
        'requested_start_at',
        'requested_end_at',
        'status',
        'staff_note',
        'source_channel',
        'handled_by',
        'handled_at',
        'expired_at',
        'missed_notified_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'service_price_minor' => 'integer',
            'duration_minutes' => 'integer',
            'requested_start_at' => 'immutable_datetime',
            'requested_end_at' => 'immutable_datetime',
            'handled_by' => 'integer',
            'handled_at' => 'immutable_datetime',
            'expired_at' => 'immutable_datetime',
            'missed_notified_at' => 'immutable_datetime',
            'created_at' => 'immutable_datetime',
            'updated_at' => 'immutable_datetime',
        ];
    }

    public function signedIcsUrl(string $slug): string
    {
        return URL::signedRoute('public.booking.ics', [
            'slug' => $slug,
            'referenceCode' => $this->reference_code,
        ]);
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    /**
     * @return BelongsTo<ServiceCatalogItem, $this>
     */
    public function service(): BelongsTo
    {
        return $this->belongsTo(ServiceCatalogItem::class, 'service_id')->withoutGlobalScopes();
    }

    /**
     * @return BelongsTo<Appointment, $this>
     */
    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class, 'appointment_id')->withoutGlobalScopes();
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function handler(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by');
    }
}
