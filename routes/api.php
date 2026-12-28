<?php

use App\Http\Controllers\Api\V1\DesktopAuthController;
use App\Http\Controllers\Api\V1\DesktopBootstrapController;
use App\Http\Controllers\Api\V1\DesktopSyncController;
use App\Http\Controllers\Api\V1\PublicTrialRequestController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

Route::prefix('v1/public')
    ->middleware('public.trial.cors')
    ->group(function (): void {
        Route::options('/trial-requests', [PublicTrialRequestController::class, 'preflight'])
            ->name('api.v1.public.trial-requests.preflight');
        Route::post('/trial-requests', [PublicTrialRequestController::class, 'store'])
            ->middleware('throttle:public-trial-request')
            ->name('api.v1.public.trial-requests.store');
    });

Route::prefix('v1/desktop')->group(function (): void {
    Route::post('/auth/login', [DesktopAuthController::class, 'login']);

    Route::middleware(['auth:sanctum', 'desktop.organization'])->group(function (): void {
        Route::get('/auth/me', [DesktopAuthController::class, 'me']);
        Route::post('/auth/logout', [DesktopAuthController::class, 'logout']);
        Route::get('/bootstrap', DesktopBootstrapController::class);
        Route::post('/sync', DesktopSyncController::class);
    });
});
