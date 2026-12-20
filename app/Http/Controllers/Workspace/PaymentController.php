<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\ConfirmPaymentRequest;
use App\Http\Requests\Workspace\ReplacePaymentRequest;
use App\Http\Requests\Workspace\StorePaymentRequest;
use App\Http\Requests\Workspace\VoidPaymentRequest;
use App\Models\Payment;
use App\Models\User;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;

class PaymentController extends Controller
{
    public function store(StorePaymentRequest $request, WorkspaceOrganization $workspace): RedirectResponse
    {
        $organization = $workspace->requireModel();

        Payment::query()->create($request->paymentAttributes($organization));

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Payment recorded.',
        ]);

        return back();
    }

    public function confirm(
        ConfirmPaymentRequest $request,
        WorkspaceOrganization $workspace,
        Payment $payment,
    ): RedirectResponse {
        $organization = $workspace->requireModel();

        $payment->confirm($request->receivedAt($organization));

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Payment confirmed.',
        ]);

        return back();
    }

    public function void(VoidPaymentRequest $request, Payment $payment): RedirectResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $payment->voidEntry($actor, $request->reason());

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => 'Payment voided.',
        ]);

        return back();
    }

    public function replace(
        ReplacePaymentRequest $request,
        WorkspaceOrganization $workspace,
        Payment $payment,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $payment->correct(
            $request->replacementChanges($organization),
            $actor,
            $request->reason(),
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Payment voided and replaced.',
        ]);

        return back();
    }
}
