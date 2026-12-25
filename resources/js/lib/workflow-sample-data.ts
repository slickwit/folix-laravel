import { toast } from 'sonner';
import type { WorkflowTourId } from '@/stores/use-workflow-tour-store';

export const TOUR_SAMPLE_ID_PREFIX = 'tour-sample-';

export const TOUR_SAMPLE_CLIENT_NAME = 'Maria Santos';
export const TOUR_SAMPLE_CLIENT_PHONE = '+63 917 555 0198';
export const TOUR_SAMPLE_CLIENT_EMAIL = 'maria.santos@example.com';

export function isTourSampleId(id: string | null | undefined): boolean {
    return typeof id === 'string' && id.startsWith(TOUR_SAMPLE_ID_PREFIX);
}

export function notifyTourSampleAction(): void {
    toast.info('Sample tour row — click Next in the walkthrough.');
}

export function getVerticalSampleService(presetKey?: string | null): {
    title: string;
    category: string;
    summary: string;
    followUpNote: string;
    priceMinor: number;
    durationMinutes: number;
    followUpDays: number;
    intakeFormName: string;
} {
    switch ((presetKey ?? '').toLowerCase()) {
        case 'dental':
            return {
                title: 'Oral Prophylaxis & Consultation',
                category: 'Preventive',
                summary:
                    'Routine cleaning completed with oral hygiene guidance.',
                followUpNote: 'Recommended check-up and cleaning follow-up.',
                priceMinor: 150000,
                durationMinutes: 45,
                followUpDays: 30,
                intakeFormName: 'Patient Intake & Consent Form',
            };
        case 'salon':
        case 'barbershop':
        case 'salon_barbershop':
            return {
                title: 'Haircut & Treatment',
                category: 'Styling',
                summary:
                    'Precision cut and nourishing scalp treatment completed.',
                followUpNote: 'Check in for trim or treatment refresh.',
                priceMinor: 150000,
                durationMinutes: 60,
                followUpDays: 30,
                intakeFormName: 'Client Intake & Consent Form',
            };
        case 'spa':
        case 'wellness':
        case 'spa_wellness':
            return {
                title: 'Signature Massage & Facial',
                category: 'Wellness',
                summary: 'Full-body relaxation session and hydrating facial.',
                followUpNote: 'Invite back for monthly wellness session.',
                priceMinor: 150000,
                durationMinutes: 60,
                followUpDays: 30,
                intakeFormName: 'Guest Intake & Consent Form',
            };
        case 'pet_care':
            return {
                title: 'Full Grooming & Nail Trim — Bantay',
                category: 'Grooming',
                summary:
                    'Bath, coat trim, nail clipping, and ear cleaning completed.',
                followUpNote: 'Schedule next monthly full grooming session.',
                priceMinor: 65000,
                durationMinutes: 90,
                followUpDays: 30,
                intakeFormName: 'Pet Care Intake, Waiver & Consent Form',
            };
        case 'tattoo_studio':
            return {
                title: 'Custom Forearm Piece — Session 1',
                category: 'Tattoo',
                summary:
                    'Outline and primary shading completed with sterile setup.',
                followUpNote: 'Two-week healing check and aftercare review.',
                priceMinor: 350000,
                durationMinutes: 180,
                followUpDays: 14,
                intakeFormName: 'Tattoo & Piercing Waiver & Consent Form',
            };
        default:
            return {
                title: 'Consultation & Standard Service',
                category: 'General',
                summary:
                    'Initial consultation and requested service completed.',
                followUpNote: 'Confirm satisfaction and schedule next visit.',
                priceMinor: 150000,
                durationMinutes: 45,
                followUpDays: 30,
                intakeFormName: 'Client Intake & Consent Form',
            };
    }
}

/**
 * Returns whether the given page should show temporary in-memory Tour Sample rows.
 */
export function shouldShowTourSample(
    tourActive: boolean,
    activeTourId: WorkflowTourId | null,
    allowedTourIds: WorkflowTourId[],
): boolean {
    if (!tourActive) {
        return false;
    }

    const effectiveTourId = activeTourId ?? 'receive-client';

    return allowedTourIds.includes(effectiveTourId);
}
