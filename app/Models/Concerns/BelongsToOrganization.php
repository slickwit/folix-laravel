<?php

namespace App\Models\Concerns;

use App\Models\Organization;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

/**
 * Apply the active organization boundary to tenant-owned models.
 * The organization context must be set by trusted middleware before use.
 */
trait BelongsToOrganization
{
    public static function bootBelongsToOrganization(): void
    {
        static::addGlobalScope('organization', function (Builder $query): void {
            $organizationId = app(OrganizationContext::class)->id();

            if ($organizationId === null) {
                $query->whereRaw('1 = 0');

                return;
            }

            $query->where(
                $query->getModel()->qualifyColumn('organization_id'),
                $organizationId,
            );
        });

        static::creating(function (Model $model): void {
            $organizationId = app(OrganizationContext::class)->id();

            if ($organizationId === null) {
                throw new LogicException('An organization context is required to create this record.');
            }

            $recordOrganizationId = $model->getAttribute('organization_id');

            if ($recordOrganizationId !== null && (string) $recordOrganizationId !== (string) $organizationId) {
                throw new LogicException('The record organization must match the active organization context.');
            }

            $model->setAttribute('organization_id', $organizationId);
        });
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }
}
