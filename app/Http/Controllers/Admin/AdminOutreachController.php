<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ParseOutreachRecipientsRequest;
use App\Http\Requests\Admin\SendOutreachTestRequest;
use App\Http\Requests\Admin\StoreOutreachCampaignRequest;
use App\Http\Requests\Admin\StoreOutreachSenderRequest;
use App\Http\Requests\Admin\StoreOutreachTemplateRequest;
use App\Http\Requests\Admin\StoreSuppressedEmailRequest;
use App\Http\Requests\Admin\UpdateOutreachSenderRequest;
use App\Models\OutreachCampaign;
use App\Models\OutreachSender;
use App\Models\OutreachTemplate;
use App\Models\SuppressedEmail;
use App\Models\User;
use App\Services\OutreachCampaignService;
use App\Services\OutreachMailerService;
use App\Services\OutreachRecipientParser;
use App\Services\OutreachTemplateRenderer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

class AdminOutreachController extends Controller
{
    public function index(
        Request $request,
        OutreachCampaignService $campaignService,
        OutreachMailerService $mailerService,
    ): Response {
        $sentCounts = $campaignService->sentCountsLast24Hours();

        $senders = OutreachSender::query()
            ->orderByDesc('is_default')
            ->orderByDesc('is_active')
            ->orderBy('label')
            ->get()
            ->map(static fn (OutreachSender $sender): array => $campaignService->serializeSender(
                $sender,
                $sentCounts[$sender->id] ?? 0,
            ))
            ->values()
            ->all();

        $templates = OutreachTemplate::query()
            ->orderByDesc('is_default')
            ->orderBy('category')
            ->orderBy('name')
            ->get()
            ->map(static fn (OutreachTemplate $template): array => [
                'id' => $template->id,
                'name' => $template->name,
                'category' => $template->category,
                'subject' => $template->subject,
                'body_text' => $template->body_text,
                'cta_label' => $template->cta_label,
                'is_default' => $template->is_default,
                'updated_at' => $template->updated_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        $campaigns = OutreachCampaign::query()
            ->with(['sender'])
            ->latest('created_at')
            ->limit(25)
            ->get()
            ->map(static function (OutreachCampaign $campaign): array {
                $processed = $campaign->sent_count + $campaign->failed_count + $campaign->skipped_count;
                $percent = $campaign->total_count > 0
                    ? (int) round(($processed / $campaign->total_count) * 100)
                    : 100;

                return [
                    'id' => $campaign->id,
                    'name' => $campaign->name,
                    'subject' => $campaign->subject,
                    'status' => $campaign->status,
                    'delay_seconds' => $campaign->delay_seconds,
                    'total_count' => $campaign->total_count,
                    'sent_count' => $campaign->sent_count,
                    'failed_count' => $campaign->failed_count,
                    'skipped_count' => $campaign->skipped_count,
                    'percent' => min(100, max(0, $percent)),
                    'sender_label' => $campaign->sender->label,
                    'sender_email' => $campaign->sender->from_email,
                    'created_at' => $campaign->created_at?->toIso8601String(),
                    'completed_at' => $campaign->completed_at?->toIso8601String(),
                ];
            })
            ->values()
            ->all();

        $suppressions = SuppressedEmail::query()
            ->latest('created_at')
            ->limit(200)
            ->get()
            ->map(static fn (SuppressedEmail $row): array => [
                'id' => $row->id,
                'email' => $row->email,
                'reason' => $row->reason,
                'notes' => $row->notes,
                'created_at' => $row->created_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        return Inertia::render('admin/outreach/index', [
            'senders' => $senders,
            'templates' => $templates,
            'campaigns' => $campaigns,
            'suppressions' => $suppressions,
            'defaultTestEmail' => $request->user()->email ?? '',
            'siteUrl' => (string) config('folix.marketing_url', OutreachTemplateRenderer::DEFAULT_SITE_URL),
            'defaultCtaLabel' => OutreachTemplateRenderer::DEFAULT_CTA_LABEL,
            'supportedVariables' => OutreachTemplateRenderer::SUPPORTED_VARIABLES,
            'devMailOverride' => $mailerService->usesLocalResendOverride()
                ? [
                    'mailer' => (string) config('mail.default', 'resend'),
                    'from_email' => (string) config('mail.from.address', ''),
                ]
                : null,
        ]);
    }

    public function parse(
        ParseOutreachRecipientsRequest $request,
        OutreachRecipientParser $parser,
    ): JsonResponse {
        $skipPreviouslyContacted = $request->has('skip_previously_contacted')
            ? $request->boolean('skip_previously_contacted')
            : true;

        $file = $request->file('csv_file');
        if ($file instanceof UploadedFile) {
            $result = $parser->parseCsvFile(
                $file,
                [
                    'email_column' => $request->filled('email_column') ? $request->integer('email_column') : null,
                    'business_name_column' => $request->filled('business_name_column') ? $request->integer('business_name_column') : null,
                    'city_column' => $request->filled('city_column') ? $request->integer('city_column') : null,
                    'has_header' => $request->has('has_header') ? $request->boolean('has_header') : null,
                ],
                $skipPreviouslyContacted,
            );

            return response()->json($result);
        }

        $rawText = (string) $request->string('raw_text');

        return response()->json($parser->parseRawText($rawText, $skipPreviouslyContacted));
    }

    public function sendTest(
        SendOutreachTestRequest $request,
        OutreachTemplateRenderer $renderer,
        OutreachMailerService $mailerService,
    ): JsonResponse {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        /** @var array{sender_id: string, recipient_email?: string|null, subject: string, body_text: string, cta_label?: string|null, sample_business_name?: string|null, sample_city?: string|null} $validated */
        $validated = $request->validated();
        $sender = OutreachSender::query()->findOrFail($validated['sender_id']);
        $rawRecipient = $validated['recipient_email'] ?? null;
        $recipientEmail = $rawRecipient !== null && trim($rawRecipient) !== ''
            ? trim($rawRecipient)
            : $actor->email;

        $rendered = $renderer->render(
            $validated['subject'],
            $validated['body_text'],
            [
                'business_name' => $validated['sample_business_name'] ?? 'Smile Craft Dental',
                'city' => $validated['sample_city'] ?? 'Davao City',
                'sender_name' => $sender->from_name,
            ],
            $validated['cta_label'] ?? null,
        );

        try {
            $mailerService->send(
                sender: $sender,
                toEmail: $recipientEmail,
                toName: $actor->name,
                subject: '[Test] '.$rendered['subject'],
                plainText: $rendered['text'],
                safeHtml: $rendered['html'],
                triggeredByUserId: $actor->id,
                isTest: true,
                ctaLabel: $rendered['cta_label'],
                ctaUrl: $rendered['cta_url'],
            );
        } catch (Throwable $exception) {
            return response()->json([
                'message' => $mailerService->sanitizeErrorMessage($exception, $sender),
            ], 422);
        }

        $message = $mailerService->usesLocalResendOverride()
            ? "Test email sent to {$recipientEmail} (via {$mailerService->effectiveFromEmail($sender)} in non-production)."
            : "Test email sent to {$recipientEmail}.";

        return response()->json([
            'message' => $message,
        ]);
    }

    public function storeCampaign(
        StoreOutreachCampaignRequest $request,
        OutreachCampaignService $campaignService,
    ): RedirectResponse {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        /** @var array{name: string, sender_id: string, template_id?: string|null, subject: string, body_text: string, cta_label?: string|null, delay_seconds: int, skip_previously_contacted?: bool, recipients: list<array{email: string, business_name?: string|null, city?: string|null}>} $validated */
        $validated = $request->validated();
        $campaign = $campaignService->createAndDispatch($actor, $validated);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Queued campaign \"{$campaign->name}\".",
        ]);

        return to_route('admin.outreach.campaigns.show', $campaign);
    }

    public function showCampaign(
        OutreachCampaign $campaign,
        OutreachCampaignService $campaignService,
    ): Response {
        return Inertia::render('admin/outreach/show', [
            'initialProgress' => $campaignService->progressPayload($campaign),
        ]);
    }

    public function campaignProgress(
        OutreachCampaign $campaign,
        OutreachCampaignService $campaignService,
    ): JsonResponse {
        return response()->json($campaignService->progressPayload($campaign));
    }

    public function cancelCampaign(
        OutreachCampaign $campaign,
        OutreachCampaignService $campaignService,
    ): JsonResponse {
        $campaignService->cancel($campaign);

        return response()->json($campaignService->progressPayload($campaign));
    }

    public function retryFailed(
        OutreachCampaign $campaign,
        OutreachCampaignService $campaignService,
    ): JsonResponse {
        $campaignService->retryFailed($campaign);

        return response()->json($campaignService->progressPayload($campaign));
    }

    public function storeSender(
        StoreOutreachSenderRequest $request,
        OutreachCampaignService $campaignService,
    ): JsonResponse {
        $sender = $campaignService->saveSender($request->validated());

        return response()->json([
            'sender' => $campaignService->serializeSender($sender, $campaignService->sentInLast24Hours($sender)),
            'message' => "Added sender \"{$sender->label}\".",
        ], 201);
    }

    public function updateSender(
        UpdateOutreachSenderRequest $request,
        OutreachSender $sender,
        OutreachCampaignService $campaignService,
    ): JsonResponse {
        $updated = $campaignService->saveSender($request->validated(), $sender);

        return response()->json([
            'sender' => $campaignService->serializeSender($updated, $campaignService->sentInLast24Hours($updated)),
            'message' => "Updated sender \"{$updated->label}\".",
        ]);
    }

    public function destroySender(
        OutreachSender $sender,
        OutreachCampaignService $campaignService,
    ): JsonResponse {
        $label = $sender->label;
        $campaignService->deleteSender($sender);

        return response()->json([
            'message' => "Deleted sender \"{$label}\".",
        ]);
    }

    public function storeTemplate(
        StoreOutreachTemplateRequest $request,
        OutreachCampaignService $campaignService,
    ): JsonResponse {
        $template = $campaignService->saveTemplate($request->validated());

        return response()->json([
            'template' => [
                'id' => $template->id,
                'name' => $template->name,
                'category' => $template->category,
                'subject' => $template->subject,
                'body_text' => $template->body_text,
                'cta_label' => $template->cta_label,
                'is_default' => $template->is_default,
                'updated_at' => $template->updated_at?->toIso8601String(),
            ],
            'message' => "Created template \"{$template->name}\".",
        ], 201);
    }

    public function updateTemplate(
        StoreOutreachTemplateRequest $request,
        OutreachTemplate $template,
        OutreachCampaignService $campaignService,
    ): JsonResponse {
        $updated = $campaignService->saveTemplate($request->validated(), $template);

        return response()->json([
            'template' => [
                'id' => $updated->id,
                'name' => $updated->name,
                'category' => $updated->category,
                'subject' => $updated->subject,
                'body_text' => $updated->body_text,
                'cta_label' => $updated->cta_label,
                'is_default' => $updated->is_default,
                'updated_at' => $updated->updated_at?->toIso8601String(),
            ],
            'message' => "Updated template \"{$updated->name}\".",
        ]);
    }

    public function destroyTemplate(OutreachTemplate $template): JsonResponse
    {
        $name = $template->name;
        $template->delete();

        return response()->json([
            'message' => "Deleted template \"{$name}\".",
        ]);
    }

    public function storeSuppression(
        StoreSuppressedEmailRequest $request,
        OutreachCampaignService $campaignService,
    ): JsonResponse {
        /** @var array{email: string, reason?: string|null, notes?: string|null} $validated */
        $validated = $request->validated();
        $row = $campaignService->addSuppression($validated);

        return response()->json([
            'suppression' => [
                'id' => $row->id,
                'email' => $row->email,
                'reason' => $row->reason,
                'notes' => $row->notes,
                'created_at' => $row->created_at?->toIso8601String(),
            ],
            'message' => "Added {$row->email} to suppression list.",
        ], 201);
    }

    public function destroySuppression(SuppressedEmail $suppression): JsonResponse
    {
        $email = $suppression->email;
        $suppression->delete();

        return response()->json([
            'message' => "Removed {$email} from suppression list.",
        ]);
    }
}
