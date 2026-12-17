<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class IntakeSubmission extends Model
{
    use BelongsToOrganization, HasFactory, HasUlids;

    protected $fillable = [
        'intake_form_id',
        'client_id',
        'answers',
        'consent_snapshot',
        'signature_path',
        'submitted_at',
        'metadata',
    ];

    protected function casts(): array
    {
        return [
            'answers' => 'array',
            'consent_snapshot' => 'array',
            'submitted_at' => 'datetime',
            'metadata' => 'array',
        ];
    }

    public function intakeForm(): BelongsTo
    {
        return $this->belongsTo(IntakeForm::class);
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }
}
