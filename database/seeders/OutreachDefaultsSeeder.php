<?php

namespace Database\Seeders;

use App\Models\OutreachSender;
use App\Models\OutreachTemplate;
use App\Services\OutreachTemplateRenderer;
use Illuminate\Database\Seeder;

class OutreachDefaultsSeeder extends Seeder
{
    public function run(): void
    {
        $configuredReplyTo = trim((string) config('folix.trial.reply_to_address', ''));
        $defaultEmail = ($configuredReplyTo === '' || $configuredReplyTo === 'kenneth@folixdesk.com' || $configuredReplyTo === 'hello@example.com')
            ? 'kennethryandy@folixdesk.com'
            : $configuredReplyTo;

        $defaultSenders = [
            [
                'from_email' => $defaultEmail,
                'label' => 'Kenneth (Personal)',
                'from_name' => 'Kenneth Ryan Dy',
                'reply_to_email' => $defaultEmail,
                'mailer_mode' => OutreachSender::MAILER_DEFAULT_SMTP,
                'daily_limit' => 30,
                'is_default' => true,
                'is_active' => true,
            ],
            [
                'from_email' => 'hello@folixdesk.com',
                'label' => 'Folix Hello',
                'from_name' => 'Kenneth from Folix Desk',
                'reply_to_email' => $defaultEmail,
                'mailer_mode' => OutreachSender::MAILER_DEFAULT_SMTP,
                'daily_limit' => 30,
                'is_default' => false,
                'is_active' => true,
            ],
            [
                'from_email' => 'support@folixdesk.com',
                'label' => 'Folix Support',
                'from_name' => 'Folix Desk Support',
                'reply_to_email' => $defaultEmail,
                'mailer_mode' => OutreachSender::MAILER_DEFAULT_SMTP,
                'daily_limit' => 30,
                'is_default' => false,
                'is_active' => true,
            ],
            [
                'from_email' => 'kenneth@folixdesk.com',
                'label' => 'Kenneth (Alias)',
                'from_name' => 'Kenneth Ryan Dy',
                'reply_to_email' => 'kenneth@folixdesk.com',
                'mailer_mode' => OutreachSender::MAILER_DEFAULT_SMTP,
                'daily_limit' => 30,
                'is_default' => false,
                'is_active' => true,
            ],
            [
                'from_email' => 'michael@folixdesk.com',
                'label' => 'Michael (Alias)',
                'from_name' => 'Michael',
                'reply_to_email' => 'michael@folixdesk.com',
                'mailer_mode' => OutreachSender::MAILER_DEFAULT_SMTP,
                'daily_limit' => 30,
                'is_default' => false,
                'is_active' => true,
            ],
            [
                'from_email' => 'support@folixdesk.com',
                'label' => 'Folix Support',
                'from_name' => 'Folix Desk Support',
                'reply_to_email' => $defaultEmail,
                'mailer_mode' => OutreachSender::MAILER_DEFAULT_SMTP,
                'daily_limit' => 30,
                'is_default' => false,
                'is_active' => true,
            ],
            [
                'from_email' => 'kenneth@folixdesk.com',
                'label' => 'Kenneth (Alias)',
                'from_name' => 'Kenneth Ryan Dy',
                'reply_to_email' => 'kenneth@folixdesk.com',
                'mailer_mode' => OutreachSender::MAILER_DEFAULT_SMTP,
                'daily_limit' => 30,
                'is_default' => false,
                'is_active' => true,
            ],
            [
                'from_email' => 'michael@folixdesk.com',
                'label' => 'Michael (Alias)',
                'from_name' => 'Michael',
                'reply_to_email' => 'michael@folixdesk.com',
                'mailer_mode' => OutreachSender::MAILER_DEFAULT_SMTP,
                'daily_limit' => 30,
                'is_default' => false,
                'is_active' => true,
            ],
        ];

        foreach ($defaultSenders as $sender) {
            OutreachSender::query()->firstOrCreate(
                ['from_email' => $sender['from_email']],
                $sender,
            );
        }

        $templates = [
            [
                'name' => 'Quick Clinic Intro',
                'category' => OutreachTemplate::CATEGORY_CLINIC,
                'subject' => 'Quick tool for {{business_name}} front desk',
                'body_text' => <<<'TEXT'
Hi {{business_name}},

I built Folix Desk in Davao for local clinics that want appointments, client records, and SC/PWD or VAT billing in one clean workspace instead of juggling notebooks and spreadsheets.

It also prints clear supplementary payment slips and runs smoothly on both web and desktop. Happy to share a 2-minute walkthrough or set up a free 30-day trial if you'd like to take a look: {{site_url}}

Best,
{{sender_name}}
Folix Desk

If this isn't relevant right now, just reply "no thanks" and I won't follow up.
TEXT,
                'cta_label' => OutreachTemplateRenderer::DEFAULT_CTA_LABEL,
                'is_default' => true,
            ],
            [
                'name' => 'Salon & Spa Intro',
                'category' => OutreachTemplate::CATEGORY_SALON,
                'subject' => 'Simpler booking & checkout for {{business_name}}',
                'body_text' => <<<'TEXT'
Hi {{business_name}},

I'm {{sender_name}}, an independent developer here in the Philippines. I built Folix Desk for salons and spas in {{city}} that want appointments, walk-ins, service records, and retail counter checkout in one lightweight app.

You can track daily sales and stock without bloated POS setups, and try it free for 30 days here: {{site_url}}

Would love to hear how you currently handle bookings and checkout—no pressure at all.

Warmly,
{{sender_name}}
Folix Desk

Reply "stop" anytime if you'd prefer not to hear from me.
TEXT,
                'cta_label' => OutreachTemplateRenderer::DEFAULT_CTA_LABEL,
                'is_default' => false,
            ],
            [
                'name' => 'Gentle Follow-Up',
                'category' => OutreachTemplate::CATEGORY_FOLLOW_UP,
                'subject' => 'Re: Quick tool for {{business_name}}',
                'body_text' => <<<'TEXT'
Hi {{business_name}},

Just bubbling up my earlier note in case it got buried during a busy week.

If you're ever looking to simplify appointments, client profiles, and daily billing, you can peek at Folix Desk anytime at {{site_url}} or reply here and I'll happily walk you through it.

All the best,
{{sender_name}}
Folix Desk

Just reply "no thanks" if you'd like me to close the loop.
TEXT,
                'cta_label' => OutreachTemplateRenderer::DEFAULT_CTA_LABEL,
                'is_default' => false,
            ],
            [
                'name' => 'Quick Local Intro (EN + Bisaya)',
                'category' => OutreachTemplate::CATEGORY_CUSTOM,
                'subject' => 'Simple booking & front desk tool for {{business_name}}',
                'body_text' => <<<'TEXT'
Hi {{business_name}},

This is Kenneth from Folix. We're focusing on sharing our app around {{city}} to help local businesses go digital—covering online booking, appointments, and client records—and help improve our city along the way.

We'd love for you to try it free for 30 days and share any honest feedback. If you want anything customized for your business or need help setting it up, just reply straight to this email anytime.

No pressure at all—if you're already using a system that works well for you, feel free to pass on this.

Maayong adlaw, {{business_name}}! Si Kenneth ni gikan sa Folix. Nag-focus mi karon sa pag-share sa among app diri sa {{city}} para matabangan ang mga local businesses nga mag-digital—sama sa online booking, appointments, ug client records—ug makatabang pud sa pagpalambo sa atong syudad. Malipay kaayo mi kung ma-try ninyo ni (free for 30 days) ug makahatag mo og feedback. Kung gusto mo magpa-customize o magpatabang og setup, pwede kaayo mo mo-reply lang ani nga email. Walay pressure—kung naa na moy gigamit nga system nga ok na para sa inyo, okay ra kaayo nga i-skip lang ni.

{{site_url}}

Best,
{{sender_name}}
TEXT,
                'cta_label' => OutreachTemplateRenderer::DEFAULT_CTA_LABEL,
                'is_default' => false,
            ],
        ];

        foreach ($templates as $template) {
            OutreachTemplate::query()->firstOrCreate(
                ['name' => $template['name']],
                $template,
            );
        }
    }
}
