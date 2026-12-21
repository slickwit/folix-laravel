<?php

namespace Database\Seeders;

use App\Models\Organization;
use App\Models\User;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public const EMPTY_ORGANIZATION_SLUG = 'matina-family-dental';

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        $this->call([
            RolePermissionSeeder::class,
            DentalClinicSeeder::class,
        ]);

        $emptyOrganization = Organization::query()->create([
            'name' => 'Matina Family Dental',
            'slug' => self::EMPTY_ORGANIZATION_SLUG,
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);

        User::factory()->memberOf($emptyOrganization, 'owner')->create([
            'name' => 'Dr. Marco Soriano',
            'email' => 'empty-org@example.com',
        ]);
    }
}
