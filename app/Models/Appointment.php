<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Database\Factories\AppointmentFactory;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Appointment extends Model
{
    use BelongsToOrganization;

    /** @use HasFactory<AppointmentFactory> */
    use HasFactory;

    use HasUlids;

    public const BOOKING_SCHEDULED = 'scheduled';

    public const BOOKING_WALK_IN = 'walk_in';

    public const SOURCE_ONLINE_BOOKING = 'online_booking';

    public const BOOKING_TYPES = [
        self::BOOKING_SCHEDULED,
        self::BOOKING_WALK_IN,
    ];

    public const STATUS_SCHEDULED = 'scheduled';

    public const STATUS_CHECKED_IN = 'checked_in';

    public const STATUS_IN_PROGRESS = 'in_progress';

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_CANCELLED = 'cancelled';

    public const STATUS_NO_SHOW = 'no_show';

    public const STATUSES = [
        self::STATUS_SCHEDULED,
        self::STATUS_CHECKED_IN,
        self::STATUS_IN_PROGRESS,
        self::STATUS_COMPLETED,
        self::STATUS_CANCELLED,
        self::STATUS_NO_SHOW,
    ];

    public const ACTIVE_STATUSES = [
        self::STATUS_SCHEDULED,
        self::STATUS_CHECKED_IN,
        self::STATUS_IN_PROGRESS,
    ];

    protected $fillable = [
        'client_id',
        'service_catalog_item_id',
        'service_record_id',
        'assigned_user_id',
        'client_name',
        'client_phone',
        'title',
        'scheduled_start_at',
        'scheduled_end_at',
        'booking_type',
        'source',
        'status',
        'notes',
        'last_reminded_at',
    ];

    /**
     * @return array{scheduled_start_at: 'datetime', scheduled_end_at: 'datetime', last_reminded_at: 'datetime'}
     */
    protected function casts(): array
    {
        return [
            'scheduled_start_at' => 'datetime',
            'scheduled_end_at' => 'datetime',
            'last_reminded_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return BelongsTo<ServiceCatalogItem, $this>
     */
    public function catalogItem(): BelongsTo
    {
        return $this->belongsTo(ServiceCatalogItem::class, 'service_catalog_item_id');
    }

    /**
     * @return BelongsTo<ServiceRecord, $this>
     */
    public function serviceRecord(): BelongsTo
    {
        return $this->belongsTo(ServiceRecord::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function assignedUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_user_id');
    }
}
