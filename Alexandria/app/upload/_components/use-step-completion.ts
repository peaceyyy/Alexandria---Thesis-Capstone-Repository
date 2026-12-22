"use client";

import { useCallback, useState } from "react";
import type { UseFormReturn } from "react-hook-form";

import { FIELD_STEP_MAP, type FormValues, STEPS } from "@/lib/upload/schema";

type ValidateStepOptions = {
  shouldFocus?: boolean;
};

type UseStepCompletionOptions = {
  methods: UseFormReturn<FormValues>;
  fieldStepMap?: Record<string, number>;
  initialCompletedSteps?: number[];
  isSupplementalStepComplete?: (step: number) => boolean;
};

function getStepFields(step: number, fieldStepMap: Record<string, number>) {
  return Object.entries(fieldStepMap)
    .filter(([, fieldStep]) => fieldStep === step)
    .map(([field]) => field as keyof FormValues);
}

export function useStepCompletion({
  methods,
  fieldStepMap = FIELD_STEP_MAP,
  initialCompletedSteps = [],
  isSupplementalStepComplete,
}: UseStepCompletionOptions) {
  const [completedSteps, setCompletedSteps] = useState(initialCompletedSteps);

  const validateStep = useCallback(
    async (step: number, { shouldFocus = false }: ValidateStepOptions = {}) => {
      if (step >= STEPS.length) return true;

      const fields = getStepFields(step, fieldStepMap);
      const fieldsAreValid = fields.length
        ? await methods.trigger(fields, { shouldFocus })
        : true;
      const isComplete = fieldsAreValid && (isSupplementalStepComplete?.(step) ?? true);

      setCompletedSteps((previous) =>
        isComplete
          ? Array.from(new Set([...previous, step]))
          : previous.filter((completedStep) => completedStep !== step),
      );

      return isComplete;
    },
    [fieldStepMap, isSupplementalStepComplete, methods],
  );

  const markStepIncomplete = useCallback((step: number) => {
    setCompletedSteps((previous) => previous.filter((completedStep) => completedStep !== step));
  }, []);

  return { completedSteps, markStepIncomplete, validateStep };
}
