<?php

use App\Http\Controllers\Admin\AdminEmailTemplateController;
use App\Http\Controllers\Admin\AdminOrganizationController;
use App\Http\Controllers\Admin\AdminOutreachController;
use App\Http\Controllers\Admin\AdminSentMailController;
use App\Http\Controllers\Admin\AdminUserController;
use App\Http\Controllers\BrandingLogoController;
use App\Http\Controllers\ImpersonationController;
use App\Http\Controllers\OrganizationInvitationController;
use App\Http\Controllers\PublicBookingController;
use App\Http\Controllers\PublicIntakeController;
use App\Http\Controllers\SetupController;
use App\Http\Controllers\TrialActivationController;
use App\Http\Controllers\Workspace\ActivityLogController;
use App\Http\Controllers\Workspace\AppointmentController;
use App\Http\Controllers\Workspace\CheckInController;
use App\Http\Controllers\Workspace\ClientArchiveController;
use App\Http\Controllers\Workspace\ClientAttachmentController;
use App\Http\Controllers\Workspace\ClientController;
use App\Http\Controllers\Workspace\ClientImportController;
use App\Http\Controllers\Workspace\ClientPrintController;
use App\Http\Controllers\Workspace\ClientServiceRecordController;
use App\Http\Controllers\Workspace\CounterCheckoutController;
use App\Http\Controllers\Workspace\DashboardController;
use App\Http\Controllers\Workspace\FollowUpController;
use App\Http\Controllers\Workspace\HelpController;
use App\Http\Controllers\Workspace\IntakeFormController;
use App\Http\Controllers\Workspace\IntakeSubmissionClientLinkController;
use App\Http\Controllers\Workspace\IntakeSubmissionPrintController;
use App\Http\Controllers\Workspace\IntakeSubmissionSignatureController;
use App\Http\Controllers\Workspace\InventoryController;
use App\Http\Controllers\Workspace\NotificationController;
use App\Http\Controllers\Workspace\OnlineBookingController;
use App\Http\Controllers\Workspace\PaymentController;
use App\Http\Controllers\Workspace\PaymentExportController;
use App\Http\Controllers\Workspace\PaymentPrintController;
use App\Http\Controllers\Workspace\PaymentReceiptController;
use App\Http\Controllers\Workspace\QrCardController;
use App\Http\Controllers\Workspace\QuickActionController;
use App\Http\Controllers\Workspace\ReceivablesController;
use App\Http\Controllers\Workspace\ReportController;
use App\Http\Controllers\Workspace\SentMailController;
use App\Http\Controllers\Workspace\ServiceCatalogController;
use App\Http\Controllers\Workspace\ServiceCatalogImportController;
use App\Http\Controllers\Workspace\ServiceRecordAttachmentController;
use App\Http\Controllers\Workspace\ServiceRecordController;
use App\Http\Controllers\Workspace\ServiceRecordFollowUpController;
use App\Http\Controllers\Workspace\ServiceRecordPrintController;
use App\Http\Controllers\Workspace\ServiceRecordSummaryController;
use App\Http\Controllers\Workspace\WorkflowController;
use App\Support\WorkspaceOrganization;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::redirect('/', '/dashboard')->name('home');

Route::get('branding/logos/{uuid}', [BrandingLogoController::class, 'show'])
    ->whereUuid('uuid')
    ->name('branding.logo.show');

Route::get('invites/{token}', [OrganizationInvitationController::class, 'show'])->name('invites.show');
Route::post('invites/{token}', [OrganizationInvitationController::class, 'accept'])
    ->middleware('throttle:10,1')
    ->name('invites.accept');

Route::get('trial/activate/{token}', [TrialActivationController::class, 'show'])
    ->name('trial.activate.show');
Route::post('trial/activate/{token}', [TrialActivationController::class, 'store'])
    ->middleware('throttle:10,1')
    ->name('trial.activate.store');

Route::middleware('intake.form')->group(function () {
    Route::get('intake/{intakeForm:public_token}', [PublicIntakeController::class, 'show'])
        ->name('intake.show');

    Route::post('intake/{intakeForm:public_token}', [PublicIntakeController::class, 'store'])
        ->middleware('throttle:public-intake')
        ->name('intake.store');
});

Route::prefix('book')->name('public.booking.')->group(function () {
    Route::get('{slug}', [PublicBookingController::class, 'show'])
        ->middleware('throttle:online-booking-read')
        ->name('show');
    Route::get('{slug}/slots', [PublicBookingController::class, 'slots'])
        ->middleware('throttle:online-booking-read')
        ->name('slots');
    Route::post('{slug}', [PublicBookingController::class, 'store'])
        ->middleware('throttle:online-booking-submit')
        ->name('store');
    Route::get('{slug}/calendar/{referenceCode}.ics', [PublicBookingController::class, 'downloadIcs'])
        ->middleware(['signed', 'throttle:online-booking-read'])
        ->name('ics');
});

Route::post('impersonation/leave', [ImpersonationController::class, 'leave'])
    ->middleware('auth')
    ->name('impersonation.leave');

Route::middleware(['auth', 'super-admin', 'forbid.impersonating'])
    ->prefix('admin')
    ->name('admin.')
    ->group(function () {
        Route::get('/', [AdminOrganizationController::class, 'index'])->name('index');
        Route::get('users', [AdminUserController::class, 'index'])->name('users.index');
        Route::patch('users/{user}/status', [AdminUserController::class, 'updateStatus'])->name('users.update-status');
        Route::get('email-templates', [AdminEmailTemplateController::class, 'index'])->name('email-templates.index');
        Route::post('email-templates/{key}/preview', [AdminEmailTemplateController::class, 'preview'])
            ->where('key', '[a-z0-9._-]+')
            ->name('email-templates.preview');
        Route::put('email-templates/{key}', [AdminEmailTemplateController::class, 'update'])
            ->where('key', '[a-z0-9._-]+')
            ->name('email-templates.update');
        Route::delete('email-templates/{key}', [AdminEmailTemplateController::class, 'destroy'])
            ->where('key', '[a-z0-9._-]+')
            ->name('email-templates.destroy');
        Route::post('email-templates/{key}/test', [AdminEmailTemplateController::class, 'sendTest'])
            ->where('key', '[a-z0-9._-]+')
            ->middleware('throttle:admin-email-template-test')
            ->name('email-templates.test');
        Route::get('sent-mail', [AdminSentMailController::class, 'index'])->name('sent-mail.index');
        Route::get('sent-mail/{communicationLog}', [AdminSentMailController::class, 'show'])->name('sent-mail.show');
        Route::post('sent-mail/{communicationLog}/resend', [AdminSentMailController::class, 'resend'])
            ->middleware('throttle:10,1')
            ->name('sent-mail.resend');
        Route::get('outreach', [AdminOutreachController::class, 'index'])->name('outreach.index');
        Route::post('outreach/parse', [AdminOutreachController::class, 'parse'])->name('outreach.parse');
        Route::post('outreach/test', [AdminOutreachController::class, 'sendTest'])
            ->middleware('throttle:10,1')
            ->name('outreach.test');
        Route::post('outreach/campaigns', [AdminOutreachController::class, 'storeCampaign'])->name('outreach.campaigns.store');
        Route::get('outreach/campaigns/{campaign}', [AdminOutreachController::class, 'showCampaign'])->name('outreach.campaigns.show');
        Route::get('outreach/campaigns/{campaign}/progress', [AdminOutreachController::class, 'campaignProgress'])->name('outreach.campaigns.progress');
        Route::post('outreach/campaigns/{campaign}/cancel', [AdminOutreachController::class, 'cancelCampaign'])->name('outreach.campaigns.cancel');
        Route::post('outreach/campaigns/{campaign}/retry-failed', [AdminOutreachController::class, 'retryFailed'])->name('outreach.campaigns.retry-failed');
        Route::post('outreach/senders', [AdminOutreachController::class, 'storeSender'])->name('outreach.senders.store');
        Route::patch('outreach/senders/{sender}', [AdminOutreachController::class, 'updateSender'])->name('outreach.senders.update');
        Route::delete('outreach/senders/{sender}', [AdminOutreachController::class, 'destroySender'])->name('outreach.senders.destroy');
        Route::post('outreach/templates', [AdminOutreachController::class, 'storeTemplate'])->name('outreach.templates.store');
        Route::patch('outreach/templates/{template}', [AdminOutreachController::class, 'updateTemplate'])->name('outreach.templates.update');
        Route::delete('outreach/templates/{template}', [AdminOutreachController::class, 'destroyTemplate'])->name('outreach.templates.destroy');
        Route::post('outreach/suppressions', [AdminOutreachController::class, 'storeSuppression'])->name('outreach.suppressions.store');
        Route::delete('outreach/suppressions/{suppression}', [AdminOutreachController::class, 'destroySuppression'])->name('outreach.suppressions.destroy');
        Route::post('organizations', [AdminOrganizationController::class, 'store'])->name('organizations.store');
        Route::post('organizations/{organization}/impersonate', [ImpersonationController::class, 'start'])->name('organizations.impersonate');
        Route::post('organizations/{organization}/resend-credentials', [AdminOrganizationController::class, 'resendCredentials'])->name('organizations.resend-credentials');
        Route::patch('organizations/{organization}/subscription', [AdminOrganizationController::class, 'updateSubscription'])->name('organizations.update-subscription');
        Route::patch('organizations/{organization}/entitlements', [AdminOrganizationController::class, 'updateEntitlements'])->name('organizations.update-entitlements');
    });

Route::middleware(['auth', 'verified', 'organization'])->group(function () {
    Route::get('subscription-expired', function (WorkspaceOrganization $workspace) {
        $organization = $workspace->model();

        if ($organization !== null && $organization->hasActiveAccess()) {
            return to_route('dashboard');
        }

        return Inertia::render('subscription-expired', [
            'organizationName' => $organization !== null ? $organization->name : 'Your Workspace',
            'status' => $organization?->effectiveSubscriptionStatus() ?? 'expired',
            'endedAt' => $organization !== null
                ? ($organization->trial_ends_at ?? $organization->subscription_ends_at)?->setTimezone($organization->timezone ?: 'Asia/Manila')->format('M j, Y')
                : null,
        ]);
    })->name('subscription.expired');

    Route::middleware('organization.active')->group(function () {
        Route::get('setup', [SetupController::class, 'index'])->name('setup.index');
        Route::post('setup/start-trial', [SetupController::class, 'startTrial'])->name('setup.start-trial');
        Route::post('setup', [SetupController::class, 'store'])->name('setup.store');
    });

    Route::get('dashboard', DashboardController::class)
        ->middleware(['organization.onboarded', 'subscription.active'])
        ->name('dashboard');

    Route::middleware(['organization.active', 'organization.onboarded', 'subscription.active'])
        ->prefix('workspace')
        ->name('workspace.')
        ->scopeBindings()
        ->group(function () {
            Route::get('appointments', [AppointmentController::class, 'index'])->name('appointments.index');
            Route::get('appointments/print', [AppointmentController::class, 'print'])->name('appointments.print');
            Route::get('appointments/check-overlap', [AppointmentController::class, 'checkOverlap'])->name('appointments.check-overlap');
            Route::post('appointments', [AppointmentController::class, 'store'])->name('appointments.store');
            Route::patch('appointments/{appointment}', [AppointmentController::class, 'update'])->name('appointments.update');
            Route::post('appointments/{appointment}/transition', [AppointmentController::class, 'transition'])->name('appointments.transition');
            Route::post('appointments/{appointment}/undo-check-in', [AppointmentController::class, 'undoCheckIn'])->name('appointments.undo-check-in');
            Route::post('appointments/{appointment}/link-client', [AppointmentController::class, 'linkClient'])->name('appointments.link-client');
            Route::post('appointments/send-reminders/bulk', [AppointmentController::class, 'sendBulkReminders'])->name('appointments.send-reminders.bulk');
            Route::post('appointments/{appointment}/send-reminder', [AppointmentController::class, 'sendReminder'])->name('appointments.send-reminder');

            Route::prefix('online-booking')->name('online-booking.')->group(function () {
                Route::get('/', [OnlineBookingController::class, 'index'])->name('index');
                Route::get('slots', [OnlineBookingController::class, 'slots'])->name('slots');
                Route::get('check-slug', [OnlineBookingController::class, 'checkSlug'])->name('check-slug');
                Route::patch('settings', [OnlineBookingController::class, 'updateSettings'])->name('settings.update');
                Route::patch('services', [OnlineBookingController::class, 'updateServices'])->name('services.update');
                Route::post('requests/{onlineBookingRequest}/confirm', [OnlineBookingController::class, 'confirm'])->name('requests.confirm');
                Route::post('requests/{onlineBookingRequest}/reschedule', [OnlineBookingController::class, 'reschedule'])->name('requests.reschedule');
                Route::post('requests/{onlineBookingRequest}/decline', [OnlineBookingController::class, 'decline'])->name('requests.decline');
                Route::post('requests/{onlineBookingRequest}/mark-no-show', [OnlineBookingController::class, 'markNoShow'])->name('requests.mark-no-show');
                Route::post('requests/{onlineBookingRequest}/complete', [OnlineBookingController::class, 'complete'])->name('requests.complete');
            });

            Route::get('check-ins', [CheckInController::class, 'index'])->name('check-ins.index');
            Route::get('check-ins/print', [CheckInController::class, 'print'])->name('check-ins.print');
            Route::get('follow-ups', [FollowUpController::class, 'index'])->name('follow-ups.index');
            Route::get('follow-ups/print', [FollowUpController::class, 'print'])->name('follow-ups.print');
            Route::post('follow-ups/send-reminders/bulk', [FollowUpController::class, 'sendBulkReminders'])->name('follow-ups.send-reminders.bulk');
            Route::post('follow-ups/{serviceRecord}/send-reminder', [FollowUpController::class, 'sendReminder'])->name('follow-ups.send-reminder');

            Route::get('clients', [ClientController::class, 'index'])->name('clients.index');
            Route::get('clients/print', [ClientController::class, 'print'])->name('clients.print');
            Route::get('clients/search', [ClientController::class, 'search'])->name('clients.search');
            Route::get('clients/import/template', [ClientImportController::class, 'template'])->name('clients.import.template');
            Route::post('clients/import/preview', [ClientImportController::class, 'preview'])->name('clients.import.preview');
            Route::post('clients/import', [ClientImportController::class, 'store'])->name('clients.import.store');
            Route::post('clients', [ClientController::class, 'store'])->name('clients.store');
            Route::get('clients/{client}', [ClientController::class, 'show'])->name('clients.show');
            Route::get('clients/{client}/preview', [ClientController::class, 'preview'])->name('clients.preview');
            Route::get('clients/{client}/print', [ClientPrintController::class, 'profile'])->name('clients.print-profile');
            Route::get('clients/{client}/print/payments', [ClientPrintController::class, 'payments'])->name('clients.print-payments');
            Route::patch('clients/{client}', [ClientController::class, 'update'])->name('clients.update');
            Route::patch('clients/{client}/alerts', [ClientController::class, 'updateAlerts'])->name('clients.alerts.update');

            Route::post('clients/{client}/archive', [ClientArchiveController::class, 'store'])->name('clients.archive');
            Route::delete('clients/{client}/archive', [ClientArchiveController::class, 'destroy'])->name('clients.restore');

            Route::post('clients/{client}/service-records', [ClientServiceRecordController::class, 'store'])
                ->name('clients.service-records.store');
            Route::patch('clients/{client}/service-records/{serviceRecord}', [ClientServiceRecordController::class, 'update'])
                ->name('clients.service-records.update');
            Route::get('service-records', [ServiceRecordController::class, 'index'])
                ->name('service-records.index');
            Route::get('service-records/print', [ServiceRecordController::class, 'print'])
                ->name('service-records.table-print');
            Route::get('service-records/{serviceRecord}/print', [ServiceRecordPrintController::class, 'show'])
                ->name('service-records.print');
            Route::post('service-records/{serviceRecord}/attachments', [ServiceRecordAttachmentController::class, 'store'])
                ->name('service-records.attachments.store');
            Route::get('service-records/{serviceRecord}/attachments/{media}', [ServiceRecordAttachmentController::class, 'show'])
                ->name('service-records.attachments.show');
            Route::delete('service-records/{serviceRecord}/attachments/{media}', [ServiceRecordAttachmentController::class, 'destroy'])
                ->name('service-records.attachments.destroy');
            Route::post('service-records/{serviceRecord}/send-summary', [ServiceRecordSummaryController::class, 'send'])
                ->name('service-records.send-summary');
            Route::post('service-records/{serviceRecord}/mark-shared', [ServiceRecordSummaryController::class, 'markShared'])
                ->name('service-records.mark-shared');
            Route::post('service-records/{serviceRecord}/follow-up/complete', [ServiceRecordFollowUpController::class, 'complete'])
                ->name('service-records.follow-up.complete');
            Route::post('service-records/{serviceRecord}/follow-up/undo', [ServiceRecordFollowUpController::class, 'undo'])
                ->name('service-records.follow-up.undo');
            Route::patch('service-records/{serviceRecord}/follow-up', [ServiceRecordFollowUpController::class, 'reschedule'])
                ->name('service-records.follow-up.reschedule');

            Route::post('clients/{client}/attachments', [ClientAttachmentController::class, 'store'])
                ->name('clients.attachments.store');
            Route::get('clients/{client}/attachments/{media}', [ClientAttachmentController::class, 'show'])
                ->name('clients.attachments.show');
            Route::delete('clients/{client}/attachments/{media}', [ClientAttachmentController::class, 'destroy'])
                ->name('clients.attachments.destroy');

            Route::get('payments', [PaymentController::class, 'index'])->name('payments.index');
            Route::get('payments/print', [PaymentController::class, 'print'])->name('payments.table-print');
            Route::get('payments/export', [PaymentExportController::class, 'export'])->name('payments.export');

            Route::get('receivables', [ReceivablesController::class, 'index'])->name('receivables.index');
            Route::get('receivables/print', [ReceivablesController::class, 'print'])->name('receivables.print');
            Route::patch('receivables/{payment}/reference', [ReceivablesController::class, 'updateReference'])->name('receivables.update-reference');
            Route::post('receivables/batch-confirm', [ReceivablesController::class, 'batchConfirm'])->name('receivables.batch-confirm');
            Route::post('receivables/batch-undo/{token}', [ReceivablesController::class, 'batchUndo'])->name('receivables.batch-undo');

            Route::get('reports', [ReportController::class, 'index'])->name('reports.index');
            Route::get('reports/print', [ReportController::class, 'print'])->name('reports.print');
            Route::get('reports/export', [ReportController::class, 'export'])->name('reports.export');

            Route::get('service-catalog', [ServiceCatalogController::class, 'index'])->name('service-catalog.index');
            Route::get('service-catalog/print', [ServiceCatalogController::class, 'print'])->name('service-catalog.print');
            Route::get('service-catalog/import/template', [ServiceCatalogImportController::class, 'template'])->name('service-catalog.import.template');
            Route::post('service-catalog/import/preview', [ServiceCatalogImportController::class, 'preview'])->name('service-catalog.import.preview');
            Route::post('service-catalog/import', [ServiceCatalogImportController::class, 'store'])->name('service-catalog.import.store');
            Route::post('service-catalog', [ServiceCatalogController::class, 'store'])->name('service-catalog.store');
            Route::patch('service-catalog/{serviceCatalogItem}', [ServiceCatalogController::class, 'update'])->name('service-catalog.update');
            Route::post('service-catalog/{serviceCatalogItem}/toggle', [ServiceCatalogController::class, 'toggle'])->name('service-catalog.toggle');
            Route::post('payments', [PaymentController::class, 'store'])->name('payments.store');
            Route::patch('payments/{payment}', [PaymentController::class, 'update'])->name('payments.update');
            Route::post('payments/{payment}/confirm', [PaymentController::class, 'confirm'])->name('payments.confirm');
            Route::post('payments/{payment}/void', [PaymentController::class, 'void'])->name('payments.void');
            Route::post('payments/{payment}/replace', [PaymentController::class, 'replace'])->name('payments.replace');
            Route::get('payments/{payment}/print', [PaymentPrintController::class, 'show'])->name('payments.print');
            Route::get('payments/{payment}/receipt', [PaymentReceiptController::class, 'show'])->name('payments.receipt');
            Route::post('payments/{payment}/send-receipt', [PaymentReceiptController::class, 'send'])->name('payments.send-receipt');

            Route::get('intake-forms', [IntakeFormController::class, 'index'])->name('intake-forms.index');
            Route::post('intake-forms', [IntakeFormController::class, 'store'])->name('intake-forms.store');
            Route::patch('intake-forms/{intakeForm}', [IntakeFormController::class, 'update'])->name('intake-forms.update');
            Route::post('intake-forms/{intakeForm}/publish', [IntakeFormController::class, 'publish'])->name('intake-forms.publish');
            Route::post('intake-forms/{intakeForm}/close', [IntakeFormController::class, 'close'])->name('intake-forms.close');
            Route::post('intake-forms/{intakeForm}/reopen', [IntakeFormController::class, 'reopen'])->name('intake-forms.reopen');

            Route::patch('intake-submissions/{intakeSubmission}/client', [IntakeSubmissionClientLinkController::class, 'update'])
                ->name('intake-submissions.link-client');
            Route::get('intake-submissions/{intakeSubmission}/signature', [IntakeSubmissionSignatureController::class, 'show'])
                ->name('intake-submissions.signature');
            Route::get('intake-submissions/{intakeSubmission}/print', [IntakeSubmissionPrintController::class, 'show'])
                ->name('intake-submissions.print');

            Route::get('activity-log', [ActivityLogController::class, 'index'])->name('activity-log.index');
            Route::get('activity-log/print', [ActivityLogController::class, 'print'])->name('activity-log.print');
            Route::post('activity-log/{activity}/revert', [ActivityLogController::class, 'revert'])->name('activity-log.revert');

            Route::get('notifications', [NotificationController::class, 'index'])->name('notifications.index');
            Route::post('notifications/read-all', [NotificationController::class, 'markAllRead'])->name('notifications.read-all');
            Route::delete('notifications/read', [NotificationController::class, 'clearRead'])->name('notifications.clear-read');
            Route::post('notifications/{notification}/read', [NotificationController::class, 'markRead'])->name('notifications.read');

            Route::get('help', [HelpController::class, 'index'])->name('help.index');
            Route::get('help/guidelines/staff.pdf', [HelpController::class, 'staffPdf'])->name('help.pdf.staff');
            Route::get('help/guidelines/owner.pdf', [HelpController::class, 'ownerPdf'])->name('help.pdf.owner');

            Route::middleware('module:retail_inventory')
                ->prefix('inventory')
                ->name('inventory.')
                ->group(function () {
                    Route::get('/', [InventoryController::class, 'index'])->name('index');
                    Route::post('/', [InventoryController::class, 'store'])->name('store');
                    Route::get('{product}/image', [InventoryController::class, 'image'])->name('image');
                    Route::get('{product}/preview', [InventoryController::class, 'preview'])->name('preview');
                    Route::patch('{product}', [InventoryController::class, 'update'])->name('update');
                    Route::delete('{product}', [InventoryController::class, 'destroy'])->name('destroy');
                    Route::post('{product}/movements', [InventoryController::class, 'recordMovement'])->name('movements.store');
                });

            Route::middleware('module:counter_checkout')
                ->prefix('checkout')
                ->name('checkout.')
                ->group(function () {
                    Route::get('/', [CounterCheckoutController::class, 'index'])->name('index');
                    Route::get('clients', [CounterCheckoutController::class, 'clients'])->name('clients');
                    Route::post('/', [CounterCheckoutController::class, 'store'])->name('store');
                    Route::post('{counterSale}/void', [CounterCheckoutController::class, 'void'])->name('void');
                    Route::get('{counterSale}/slip', [CounterCheckoutController::class, 'slip'])->name('slip');
                });

            Route::middleware('module:communication_log')
                ->prefix('sent-mail')
                ->name('sent-mail.')
                ->group(function () {
                    Route::get('/', [SentMailController::class, 'index'])->name('index');
                    Route::get('{communicationLog}', [SentMailController::class, 'show'])->name('show');
                    Route::post('{communicationLog}/resend', [SentMailController::class, 'resend'])
                        ->middleware('throttle:10,1')
                        ->name('resend');
                });

            Route::get('qr-studio', [QrCardController::class, 'index'])->name('qr-studio.index');
            Route::get('qr-studio/intake-card', [QrCardController::class, 'intakeCard'])->name('qr-studio.intake-card');
            Route::post('qr-studio', [QrCardController::class, 'store'])->name('qr-studio.store');
            Route::patch('qr-studio/{qrCard}', [QrCardController::class, 'update'])->name('qr-studio.update');
            Route::delete('qr-studio/{qrCard}', [QrCardController::class, 'destroy'])->name('qr-studio.destroy');
            Route::get('qr-studio/{qrCard}/print', [QrCardController::class, 'print'])->name('qr-studio.print');

            Route::get('workflows', [WorkflowController::class, 'index'])->name('workflows.index');
            Route::get('workflows/preview/client', [WorkflowController::class, 'previewClient'])->name('workflows.preview-client');

            Route::get('quick-actions/form-options', [QuickActionController::class, 'formOptions'])->name('quick-actions.form-options');
        });
});

require __DIR__.'/settings.php';
