<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;

class MakeSuperAdminCommand extends Command
{
    /**
     * @var string
     */
    protected $signature = 'folix:make-super-admin {email : The email address of the user to promote}';

    /**
     * @var string
     */
    protected $description = 'Grant super admin access to an existing user account';

    public function handle(): int
    {
        $email = strtolower(trim((string) $this->argument('email')));

        $user = User::query()
            ->whereRaw('lower(email) = ?', [$email])
            ->first();

        if ($user === null) {
            $this->error("No user found with email: {$email}");

            return self::FAILURE;
        }

        if ($user->isSuperAdmin()) {
            $this->info("{$user->email} is already a super admin.");

            return self::SUCCESS;
        }

        $user->forceFill(['is_super_admin' => true])->save();

        $this->info("Granted super admin access to {$user->email}.");

        return self::SUCCESS;
    }
}
