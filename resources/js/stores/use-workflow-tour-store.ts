import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const WORKFLOW_TOUR_STORAGE_KEY = 'folix-workflow-tour';

export type WorkflowTourId =
    | 'receive-client'
    | 'online-booking'
    | 'record-payments'
    | 'qr-studio'
    | 'service-catalog'
    | 'daily-monthly-closeout'
    | 'clinic-setup-team'
    | 'reminders-retention'
    | 'retail-inventory'
    | 'counter-checkout';

export type WorkflowTourState = {
    checklistDismissed: boolean;
    checklistCompleted: boolean;
    intakeQrOpened: boolean;
    activeTourId: WorkflowTourId | null;
    tourActive: boolean;
    tourStepIndex: number;
    completedTourIds: WorkflowTourId[];
    startTour: (tourId?: WorkflowTourId, initialStepIndex?: number) => void;
    setTourStep: (index: number) => void;
    completeTour: (tourId?: WorkflowTourId) => void;
    stopTour: () => void;
    resetCompletedTours: () => void;
    dismissChecklist: () => void;
    restoreChecklist: () => void;
    markIntakeQrOpened: () => void;
    setChecklistCompleted: (completed: boolean) => void;
};

export const useWorkflowTourStore = create<WorkflowTourState>()(
    persist(
        (set) => ({
            checklistDismissed: false,
            checklistCompleted: false,
            intakeQrOpened: false,
            activeTourId: null,
            tourActive: false,
            tourStepIndex: 0,
            completedTourIds: [],
            startTour: (tourId = 'receive-client', initialStepIndex = 0) =>
                set({
                    activeTourId: tourId,
                    tourActive: true,
                    tourStepIndex: Math.max(0, initialStepIndex),
                }),
            setTourStep: (index) =>
                set({
                    tourStepIndex: Math.max(0, index),
                }),
            completeTour: (tourId) =>
                set((state) => {
                    const resolvedId = tourId ?? state.activeTourId;
                    const nextCompleted =
                        resolvedId &&
                        !state.completedTourIds.includes(resolvedId)
                            ? [...state.completedTourIds, resolvedId]
                            : state.completedTourIds;

                    return {
                        activeTourId: null,
                        tourActive: false,
                        tourStepIndex: 0,
                        completedTourIds: nextCompleted,
                    };
                }),
            stopTour: () =>
                set({
                    activeTourId: null,
                    tourActive: false,
                    tourStepIndex: 0,
                }),
            resetCompletedTours: () =>
                set({
                    completedTourIds: [],
                }),
            dismissChecklist: () => set({ checklistDismissed: true }),
            restoreChecklist: () => set({ checklistDismissed: false }),
            markIntakeQrOpened: () => set({ intakeQrOpened: true }),
            setChecklistCompleted: (completed) =>
                set({ checklistCompleted: completed }),
        }),
        {
            name: WORKFLOW_TOUR_STORAGE_KEY,
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({
                checklistDismissed: state.checklistDismissed,
                checklistCompleted: state.checklistCompleted,
                intakeQrOpened: state.intakeQrOpened,
                activeTourId: state.activeTourId,
                tourActive: state.tourActive,
                tourStepIndex: state.tourStepIndex,
                completedTourIds: state.completedTourIds,
            }),
        },
    ),
);
