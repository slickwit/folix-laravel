import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import {
    storeTemplate,
    updateTemplate,
} from '@/actions/App/Http/Controllers/Admin/AdminOutreachController';
import {
    DEFAULT_OUTREACH_CTA_LABEL,
    TEMPLATE_CATEGORY_LABELS,
    type OutreachTemplate,
} from '@/components/outreach/outreach-types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { patchJson, postJson } from '@/lib/csrf-fetch';

type TemplateSheetProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    template: OutreachTemplate | null;
    supportedVariables: string[];
    onSaved: (template: OutreachTemplate) => void;
};

export function TemplateSheet({
    open,
    onOpenChange,
    template,
    supportedVariables,
    onSaved,
}: TemplateSheetProps) {
    const [name, setName] = useState('');
    const [category, setCategory] =
        useState<OutreachTemplate['category']>('clinic');
    const [subject, setSubject] = useState('');
    const [bodyText, setBodyText] = useState('');
    const [ctaLabel, setCtaLabel] = useState(DEFAULT_OUTREACH_CTA_LABEL);
    const [isDefault, setIsDefault] = useState(false);
    const [saving, setSaving] = useState(false);
    const [errors, setErrors] = useState<Record<string, string[]>>({});
    const bodyRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        if (!open) {
            return;
        }
        setErrors({});
        if (template) {
            setName(template.name);
            setCategory(template.category);
            setSubject(template.subject);
            setBodyText(template.body_text);
            setCtaLabel(template.cta_label ?? '');
            setIsDefault(template.is_default);
        } else {
            setName('');
            setCategory('clinic');
            setSubject('Quick tool for {{business_name}}');
            setBodyText(
                'Hi {{business_name}},\n\nI built Folix Desk for businesses in {{city}}...\n\nBest,\n{{sender_name}}\n{{site_url}}\n\nReply "no thanks" anytime if this isn\'t relevant.',
            );
            setCtaLabel(DEFAULT_OUTREACH_CTA_LABEL);
            setIsDefault(false);
        }
    }, [open, template]);

    function insertVariable(variable: string) {
        const token = `{{${variable}}}`;
        const el = bodyRef.current;
        if (!el) {
            setBodyText((prev) => `${prev}${token}`);
            return;
        }
        const start = el.selectionStart ?? bodyText.length;
        const end = el.selectionEnd ?? bodyText.length;
        const next = `${bodyText.slice(0, start)}${token}${bodyText.slice(end)}`;
        setBodyText(next);
        requestAnimationFrame(() => {
            el.focus();
            const pos = start + token.length;
            el.setSelectionRange(pos, pos);
        });
    }

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        setSaving(true);
        setErrors({});

        const payload = {
            name,
            category,
            subject,
            body_text: bodyText,
            cta_label: ctaLabel.trim() || null,
            is_default: isDefault,
        };

        const result = template
            ? await patchJson<{ template: OutreachTemplate; message: string }>(
                  updateTemplate.url(template.id),
                  payload,
              )
            : await postJson<{ template: OutreachTemplate; message: string }>(
                  storeTemplate.url(),
                  payload,
              );

        setSaving(false);

        if (!result.ok || !result.data) {
            setErrors(result.errors);
            toast.error(result.message ?? 'Could not save template.');
            return;
        }

        toast.success(result.data.message);
        onSaved(result.data.template);
        onOpenChange(false);
    }

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
                <SheetHeader className="border-b border-border/70 px-6 py-4">
                    <SheetTitle>
                        {template ? 'Edit Template' : 'New Starter Template'}
                    </SheetTitle>
                    <SheetDescription>
                        Keep cold outreach short (4–6 lines), human, and
                        plain-text-first with a polite opt-out line.
                    </SheetDescription>
                </SheetHeader>

                <form
                    onSubmit={handleSubmit}
                    className="flex min-h-0 flex-1 flex-col"
                >
                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="tpl-name">Template Name</Label>
                                <Input
                                    id="tpl-name"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="e.g. Dental Clinic Intro"
                                    required
                                />
                                {errors.name && (
                                    <p className="text-xs text-destructive">
                                        {errors.name[0]}
                                    </p>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <Label>Category</Label>
                                <Select
                                    value={category}
                                    onValueChange={(value) =>
                                        setCategory(
                                            value as OutreachTemplate['category'],
                                        )
                                    }
                                >
                                    <SelectTrigger className="w-full">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent collisionPadding={8}>
                                        {Object.entries(
                                            TEMPLATE_CATEGORY_LABELS,
                                        ).map(([value, text]) => (
                                            <SelectItem
                                                key={value}
                                                value={value}
                                            >
                                                {text}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="tpl-subject">Subject</Label>
                            <Input
                                id="tpl-subject"
                                value={subject}
                                onChange={(e) => setSubject(e.target.value)}
                                maxLength={200}
                                required
                            />
                            {errors.subject && (
                                <p className="text-xs text-destructive">
                                    {errors.subject[0]}
                                </p>
                            )}
                        </div>

                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Label htmlFor="tpl-body">
                                    Body (Plain Text)
                                </Label>
                                <div className="flex flex-wrap gap-1">
                                    {supportedVariables.map((variable) => (
                                        <button
                                            key={variable}
                                            type="button"
                                            onClick={() =>
                                                insertVariable(variable)
                                            }
                                            className="rounded-md border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:border-emerald-500/40 hover:text-emerald-600 dark:hover:text-emerald-400"
                                        >
                                            {`{{${variable}}}`}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <Textarea
                                ref={bodyRef}
                                id="tpl-body"
                                rows={10}
                                value={bodyText}
                                onChange={(e) => setBodyText(e.target.value)}
                                className="font-mono text-xs leading-relaxed"
                                required
                            />
                            {errors.body_text && (
                                <p className="text-xs text-destructive">
                                    {errors.body_text[0]}
                                </p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="tpl-cta-label">
                                CTA Button Label (optional)
                            </Label>
                            <Input
                                id="tpl-cta-label"
                                value={ctaLabel}
                                onChange={(e) => setCtaLabel(e.target.value)}
                                maxLength={80}
                                placeholder="Try Free for 30 Days"
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Links to <code>{`{{site_url}}`}</code>. Leave
                                blank to send link-only without a button.
                            </p>
                            {errors.cta_label && (
                                <p className="text-xs text-destructive">
                                    {errors.cta_label[0]}
                                </p>
                            )}
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border/70 p-3.5">
                            <div>
                                <p className="text-sm font-medium">
                                    Default template
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    List first in the template picker.
                                </p>
                            </div>
                            <Switch
                                checked={isDefault}
                                onCheckedChange={setIsDefault}
                            />
                        </div>
                    </div>

                    <SheetFooter className="border-t border-border/70 px-6 py-4">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            className="bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                            {saving && (
                                <Loader2 className="mr-2 size-4 animate-spin" />
                            )}
                            {template ? 'Save Template' : 'Create Template'}
                        </Button>
                    </SheetFooter>
                </form>
            </SheetContent>
        </Sheet>
    );
}
