<?php

use App\Http\Controllers\Settings\ModuleSettingsController;
use App\Http\Controllers\Settings\NotificationSettingsController;
use App\Http\Controllers\Settings\OrganizationSettingsController;
use App\Http\Controllers\Settings\ProfileController;
use App\Http\Controllers\Settings\SecurityController;
use App\Http\Controllers\Settings\TeamController;
/* @chisel-password-confirmation */
use Illuminate\Auth\Middleware\RequirePassword;
/* @end-chisel-password-confirmation */
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'organization'])->group(function () {
    Route::redirect('settings', '/settings/profile');

    Route::get('settings/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('settings/profile', [ProfileController::class, 'update'])->name('profile.update');
});

Route::middleware(['auth', 'verified', 'organization'])->group(function () {
    Route::delete('settings/profile', [ProfileController::class, 'destroy'])
        ->middleware('forbid.impersonating')
        ->name('profile.destroy');

    Route::get('settings/security', [SecurityController::class, 'edit'])
        /* @chisel-password-confirmation */
        ->middleware(RequirePassword::class)
        /* @end-chisel-password-confirmation */
        ->name('security.edit');

    Route::put('settings/password', [SecurityController::class, 'update'])
        ->middleware(['forbid.impersonating', 'throttle:6,1'])
        ->name('user-password.update');

    Route::inertia('settings/appearance', 'settings/appearance')->name('appearance.edit');

    Route::middleware('organization.active')->group(function () {
        Route::get('settings/notifications', [NotificationSettingsController::class, 'edit'])->name('settings.notifications.edit');
        Route::patch('settings/notifications', [NotificationSettingsController::class, 'update'])->name('settings.notifications.update');
        Route::post('settings/notifications/test', [NotificationSettingsController::class, 'sendTest'])
            ->middleware('throttle:5,1')
            ->name('settings.notifications.test');

        Route::get('settings/organization', [OrganizationSettingsController::class, 'edit'])->name('organization.edit');
        Route::patch('settings/organization', [OrganizationSettingsController::class, 'update'])->name('organization.update');

        Route::get('settings/modules', [ModuleSettingsController::class, 'index'])->name('settings.modules.index');
        Route::patch('workspace/settings/modules/{module}', [ModuleSettingsController::class, 'update'])->name('workspace.settings.modules.update');

        Route::get('settings/team', [TeamController::class, 'index'])->name('team.index');
        Route::post('settings/team/invites', [TeamController::class, 'storeInvite'])->name('team.invites.store');
        Route::delete('settings/team/invites/{invitation}', [TeamController::class, 'revokeInvite'])->name('team.invites.destroy');
        Route::patch('settings/team/members/{member}', [TeamController::class, 'updateRole'])->name('team.members.update');
        Route::delete('settings/team/members/{member}', [TeamController::class, 'removeMember'])->name('team.members.destroy');
    });
});

/* @chisel-passkeys */
Route::get('.well-known/passkey-endpoints', function () {
    return response()->json([
        'enroll' => route('security.edit'),
        'manage' => route('security.edit'),
    ]);
})->name('well-known.passkeys');
/* @end-chisel-passkeys */
