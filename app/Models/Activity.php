<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Spatie\Activitylog\Models\Activity as SpatieActivity;

class Activity extends SpatieActivity
{
    use BelongsToOrganization;
}
