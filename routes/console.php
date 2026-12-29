<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('folix:dispatch-alerts --only=trial')
    ->dailyAt('08:00')
    ->timezone('Asia/Manila')
    ->withoutOverlapping();

Schedule::command('folix:dispatch-alerts --only=follow-ups')
    ->dailyAt('08:00')
    ->timezone('Asia/Manila')
    ->withoutOverlapping();

Schedule::command('folix:dispatch-alerts --only=receivables')
    ->weeklyOn(1, '08:15')
    ->timezone('Asia/Manila')
    ->withoutOverlapping();

Schedule::command('folix:dispatch-alerts --only=monthly-report')
    ->monthlyOn(1, '08:30')
    ->timezone('Asia/Manila')
    ->withoutOverlapping();

Schedule::command('folix:prune-communication-bodies --days=90')
    ->dailyAt('03:30')
    ->timezone('Asia/Manila')
    ->withoutOverlapping();

Schedule::command('online-booking:process-missed')
    ->everyFifteenMinutes()
    ->withoutOverlapping();
