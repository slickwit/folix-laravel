<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\SendPaymentReceiptRequest;
use App\Models\Payment;
use App\Models\User;
use App\Services\PaymentReceiptService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class PaymentReceiptController extends Controller
{
    public function show(
        Request $request,
        WorkspaceOrganization $workspace,
        Payment $payment,
        PaymentReceiptService $receiptService,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('printSummary', $payment);

        $format = (string) $request->query('format', 'a5');
        if (! in_array($format, ['a5', '80mm', '58mm'], true)) {
            $format = 'a5';
        }

        $receipt = $receiptService->buildReceiptData($organization, $payment);

        return Inertia::render('workspace/print/payment-receipt', [
            'receipt' => $receipt,
            'initialFormat' => $format,
            'backUrl' => route('workspace.payments.index'),
        ]);
    }

    public function send(
        SendPaymentReceiptRequest $request,
        WorkspaceOrganization $workspace,
        Payment $payment,
        PaymentReceiptService $receiptService,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless($actor instanceof User, 403);

        $validated = $request->validated();
        $channel = (string) $validated['channel'];
        $recipientEmail = is_string($validated['recipient_email'] ?? null) ? $validated['recipient_email'] : null;

        $receiptService->sendReceipt(
            organization: $organization,
            payment: $payment,
            actor: $actor,
            channel: $channel,
            recipientEmail: $recipientEmail,
            subject: (string) $validated['subject'],
            message: (string) $validated['message'],
        );

        $toastMessage = match ($channel) {
            PaymentReceiptService::CHANNEL_EMAIL => 'Acknowledgment receipt emailed.',
            PaymentReceiptService::CHANNEL_SMS => 'SMS receipt action logged.',
            default => 'Receipt message copy logged.',
        };

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $toastMessage,
        ]);

        return back();
    }
}
