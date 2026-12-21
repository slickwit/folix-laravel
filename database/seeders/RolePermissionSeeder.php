<?php

namespace Database\Seeders;

use App\Support\RolePermissionSync;
use Illuminate\Database\Seeder;

class RolePermissionSeeder extends Seeder
{
    public function run(): void
    {
        RolePermissionSync::syncCatalog();
    }
}
