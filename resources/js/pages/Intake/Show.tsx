import IntakeLayout from '@/Layouts/IntakeLayout';

export default function Show() {
    return (
        <IntakeLayout>
            <h1 className="text-xl font-semibold">Intake form</h1>
            <p className="mt-2 text-sm text-muted-foreground">The organization will provide the questions for this form.</p>
        </IntakeLayout>
    );
}
