<?php

namespace App\Services;

use App\Mail\OutreachEmail;
use App\Models\OutreachSender;
use Illuminate\Contracts\Mail\Mailer;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Support\Testing\Fakes\MailFake;
use RuntimeException;
use Throwable;

final class OutreachMailerService
{
    public function usesLocalResendOverride(): bool
    {
        return ! app()->isProduction()
            && (app()->isLocal() || (string) config('mail.default') === 'resend');
    }

    public function effectiveFromEmail(OutreachSender $sender): string
    {
        if ($this->usesLocalResendOverride()) {
            $configuredFrom = trim((string) config('mail.from.address', ''));
            if ($configuredFrom !== '') {
                return $configuredFrom;
            }
        }

        return $sender->from_email;
    }

    public function send(
        OutreachSender $sender,
        string $toEmail,
        ?string $toName,
        string $subject,
        string $plainText,
        string $safeHtml,
        ?int $triggeredByUserId = null,
        bool $isTest = false,
        ?string $ctaLabel = null,
        ?string $ctaUrl = null,
    ): void {
        $effectiveFrom = $this->effectiveFromEmail($sender);
        $replyTo = $sender->reply_to_email !== null && trim($sender->reply_to_email) !== ''
            ? trim($sender->reply_to_email)
            : $sender->from_email;

        $mailable = new OutreachEmail(
            fromEmail: $effectiveFrom,
            fromName: $sender->from_name,
            replyToEmail: $replyTo,
            renderedSubject: $subject,
            plainTextBody: $plainText,
            safeHtmlBody: $safeHtml,
            triggeredByUserId: $triggeredByUserId,
            isTest: $isTest,
            ctaLabel: $ctaLabel,
            ctaUrl: $ctaUrl,
        );

        $recipient = $toName !== null && trim($toName) !== ''
            ? new Address($toEmail, trim($toName))
            : $toEmail;

        $root = Mail::getFacadeRoot();
        if ($root instanceof MailFake) {
            $root->to($recipient)->send($mailable);

            return;
        }

        if ($this->usesLocalResendOverride()) {
            Mail::mailer()->to($recipient)->send($mailable);

            return;
        }

        if ($sender->mailer_mode === OutreachSender::MAILER_CUSTOM_SMTP) {
            $mailer = $this->buildCustomSmtpMailer($sender);
            $mailer->to($recipient)->send($mailable);

            return;
        }

        Mail::mailer()->to($recipient)->send($mailable);
    }

    public function sanitizeErrorMessage(Throwable $exception, ?OutreachSender $sender = null): string
    {
        $message = trim($exception->getMessage());
        if ($message === '') {
            $message = 'Failed to deliver outreach email.';
        }

        if ($sender !== null) {
            $password = $sender->smtp_password;
            if (is_string($password) && $password !== '') {
                $message = str_replace($password, '[redacted]', $message);
            }
        }

        $message = str_replace(["\r", "\n"], ' ', $message);
        $message = (string) preg_replace('/\s+/', ' ', $message);

        return Str::limit(trim($message), 480, '...');
    }

    private function buildCustomSmtpMailer(OutreachSender $sender): Mailer
    {
        $host = trim((string) ($sender->smtp_host ?? ''));
        $port = $sender->smtp_port;
        $username = trim((string) ($sender->smtp_username ?? ''));
        $password = $sender->smtp_password;

        if ($host === '' || $port === null || $port <= 0 || $username === '' || ! is_string($password) || $password === '') {
            throw new RuntimeException('Custom SMTP sender is missing required connection credentials.');
        }

        $scheme = $sender->smtp_encryption === OutreachSender::ENCRYPTION_SSL
            ? 'smtps'
            : 'smtp';

        return Mail::build([
            'transport' => 'smtp',
            'scheme' => $scheme,
            'host' => $host,
            'port' => $port,
            'username' => $username,
            'password' => $password,
            'timeout' => 20,
        ]);
    }
}
