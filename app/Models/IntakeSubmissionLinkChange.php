<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

class IntakeSubmissionLinkChange extends Model
{
    use BelongsToOrganization, HasUlids;

    public $timestamps = false;

    protected $fillable = [
        'previous_client_id',
        'client_id',
        'changed_by',
        'changed_by_name',
        'changed_at',
    ];

    /**
     * @return array{changed_at: 'datetime'}
     */
    protected function casts(): array
    {
        return ['changed_at' => 'datetime'];
    }

    protected static function booted(): void
    {
        static::updating(function (): void {
            throw new LogicException('Client link history cannot be changed.');
        });

        static::deleting(function (): void {
            throw new LogicException('Client link history cannot be deleted.');
        });
    }

    /**
     * @return BelongsTo<IntakeSubmission, $this>
     */
    public function intakeSubmission(): BelongsTo
    {
        return $this->belongsTo(IntakeSubmission::class);
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function previousClient(): BelongsTo
    {
        return $this->belongsTo(Client::class, 'previous_client_id');
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }
}
