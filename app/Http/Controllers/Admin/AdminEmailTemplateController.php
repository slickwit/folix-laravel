<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\PreviewEmailTemplateRequest;
use App\Http\Requests\Admin\SendTestEmailTemplateRequest;
use App\Http\Requests\Admin\UpdateEmailTemplateRequest;
use App\Mail\ManagedTemplateTestMail;
use App\Models\User;
use App\Services\EmailTemplateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Inertia\Inertia;
use Inertia\Response;

class AdminEmailTemplateController extends Controller
{
    public function index(Request $request, EmailTemplateService $service): Response
    {
        $templates = $service->listForAdmin();
        $firstKey = isset($templates[0]['key']) && is_string($templates[0]['key'])
            ? $templates[0]['key']
            : 'trial.activation';

        $initialPreview = $service->renderHtmlPreview($firstKey);

        return Inertia::render('admin/email-templates', [
            'templates' => $templates,
            'initialSelectedKey' => $firstKey,
            'initialPreview' => $initialPreview,
            'defaultTestEmail' => $request->user()->email ?? '',
            'fromAddress' => (string) config('mail.from.address', 'hello@folixdesk.com'),
            'fromName' => (string) config('mail.from.name', config('app.name', 'Folix')),
        ]);
    }

    public function preview(
        PreviewEmailTemplateRequest $request,
        string $key,
        EmailTemplateService $service,
    ): JsonResponse {
        $service->requireDefinition($key);

        /** @var array{subject?: string|null, greeting?: string|null, body_markdown?: string|null, cta_label?: string|null, footer_markdown?: string|null} $draft */
        $draft = $request->validated();

        return response()->json($service->renderHtmlPreview($key, $draft));
    }

    public function update(
        UpdateEmailTemplateRequest $request,
        string $key,
        EmailTemplateService $service,
    ): RedirectResponse {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $definition = $service->requireDefinition($key);

        /** @var array{subject: string, greeting?: string|null, body_markdown: string, cta_label?: string|null, footer_markdown?: string|null, is_enabled: bool} $validated */
        $validated = $request->validated();
        $service->save($key, $validated, $actor);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Saved changes to {$definition->name}.",
        ]);

        return back();
    }

    public function destroy(
        Request $request,
        string $key,
        EmailTemplateService $service,
    ): RedirectResponse {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $definition = $service->requireDefinition($key);
        $service->reset($key, $actor);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Reset {$definition->name} back to default copy.",
        ]);

        return back();
    }

    public function sendTest(
        SendTestEmailTemplateRequest $request,
        string $key,
        EmailTemplateService $service,
    ): JsonResponse {
        $definition = $service->requireDefinition($key);

        /** @var array{recipient_email: string, subject?: string|null, greeting?: string|null, body_markdown?: string|null, cta_label?: string|null, footer_markdown?: string|null} $validated */
        $validated = $request->validated();
        $recipient = $validated['recipient_email'];

        $draft = [];
        foreach (['subject', 'greeting', 'body_markdown', 'cta_label', 'footer_markdown'] as $field) {
            if (array_key_exists($field, $validated)) {
                $draft[$field] = $validated[$field];
            }
        }

        $rendered = $service->render(
            key: $key,
            variables: $definition->sampleVariables,
            actionUrl: $definition->sampleActionUrl,
            overrideDraft: $draft !== [] ? $draft : null,
        );

        $replyToAddress = config('folix.trial.reply_to_address');
        $replyToName = config('folix.trial.reply_to_name');

        Mail::to($recipient)->send(new ManagedTemplateTestMail(
            renderedSubject: $rendered['subject'],
            greeting: $rendered['greeting'],
            bodyMarkdown: $rendered['body_markdown'],
            ctaLabel: $rendered['cta_label'],
            footerMarkdown: $rendered['footer_markdown'],
            actionUrl: $rendered['action_url'],
            replyToAddress: is_string($replyToAddress) ? $replyToAddress : null,
            replyToName: is_string($replyToName) ? $replyToName : null,
        ));

        return response()->json([
            'message' => "Sent a test email for {$definition->name} to {$recipient}.",
        ]);
    }
}
