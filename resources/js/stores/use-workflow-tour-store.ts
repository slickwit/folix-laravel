import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const WORKFLOW_TOUR_STORAGE_KEY = 'folix-workflow-tour';

export type WorkflowTourState = {
    checklistDismissed: boolean;
    checklistCompleted: boolean;
    intakeQrOpened: boolean;
    tourActive: boolean;
    tourStepIndex: number;
    startTour: (initialStepIndex?: number) => void;
    setTourStep: (index: number) => void;
    stopTour: () => void;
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
            tourActive: false,
            tourStepIndex: 0,
            startTour: (initialStepIndex = 0) =>
                set({
                    tourActive: true,
                    tourStepIndex: Math.max(0, initialStepIndex),
                }),
            setTourStep: (index) =>
                set({
                    tourStepIndex: Math.max(0, index),
                }),
            stopTour: () =>
                set({
                    tourActive: false,
                    tourStepIndex: 0,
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
                tourActive: state.tourActive,
                tourStepIndex: state.tourStepIndex,
            }),
        },
    ),
);
