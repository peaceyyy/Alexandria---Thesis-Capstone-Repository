"use client";

import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";

import { Button } from "@/components/ui/button";
import { createThesisFormSchema, getFieldStepMap, type FormValues, STEPS } from "@/lib/upload/schema";
import { Stepper } from "@/app/upload/_components/stepper";
import { useStepCompletion } from "@/app/upload/_components/use-step-completion";
import { UploadHeader } from "@/app/upload/_components/upload-header";
import { StepStudyBasics } from "@/app/upload/_components/steps/step-study-basics";
import { StepPublication } from "@/app/upload/_components/steps/step-publication";
import { StepPeople } from "@/app/upload/_components/steps/step-people";
import { StepContent } from "@/app/upload/_components/steps/step-content";
import { StepInsights } from "@/app/upload/_components/steps/step-insights";

import { writeDemoSession } from "../_lib/demo-session";
import { getDemoFixture, type DemoTemplate } from "../_lib/fixtures";
import { DemoBanner } from "./demo-banner";
import { DemoReview } from "./demo-review";
import { SimulatedPdfCard } from "./simulated-pdf-card";

type DemoWizardProps = { template: DemoTemplate; publicReleaseEnabled?: boolean };
type DemoStep = (typeof STEPS)[number]["id"];

export function DemoWizard({ template, publicReleaseEnabled = false }: DemoWizardProps) {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState<DemoStep>(1);
  const [errorSteps, setErrorSteps] = useState<number[]>([]);
  const schema = useMemo(
    () => createThesisFormSchema(publicReleaseEnabled),
    [publicReleaseEnabled],
  );
  const fieldStepMap = useMemo(
    () => getFieldStepMap(publicReleaseEnabled),
    [publicReleaseEnabled],
  );
  const methods = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: getDemoFixture(template),
    mode: "onTouched",
  });
  const { trigger, getValues } = methods;
  const { completedSteps, validateStep } = useStepCompletion({
    methods,
    fieldStepMap,
    initialCompletedSteps: STEPS.slice(0, -1).map(({ id }) => id),
  });

  const goToStep = (nextStep: number) => {
    const target = STEPS.find(({ id }) => id === nextStep);
    if (target) setCurrentStep(target.id);
  };

  const continueToNextStep = async () => {
    const isValid = await validateStep(currentStep, { shouldFocus: true });
    if (isValid) {
      setErrorSteps((steps) => steps.filter((step) => step !== currentStep));
      goToStep(currentStep + 1);
    } else {
      setErrorSteps((steps) => Array.from(new Set([...steps, currentStep])));
    }
  };

  const handleStepClick = async (step: number) => {
    if (step === currentStep) return;
    await validateStep(currentStep);
    goToStep(step);
  };

  const viewSampleRecord = async () => {
    const isValid = await trigger();
    if (!isValid) {
      const nextErrorSteps = Array.from(
        new Set(
          Object.keys(methods.formState.errors)
            .map((field) => fieldStepMap[field])
            .filter((step): step is number => step !== undefined),
        ),
      );
      setErrorSteps(nextErrorSteps.length > 0 ? nextErrorSteps : STEPS.map(({ id }) => id).filter((step) => step < 6));
      return;
    }
    writeDemoSession(template, getValues());
    router.push(`/admin/demo/${template}/preview`);
  };

  const content = {
    1: <StepStudyBasics publicReleaseEnabled={publicReleaseEnabled} />,
    2: <StepPublication publicReleaseEnabled={publicReleaseEnabled} />,
    3: <StepPeople />,
    4: <StepContent />,
    5: <StepInsights />,
    6: <SimulatedPdfCard template={template} publicReleaseEnabled={publicReleaseEnabled} />,
    7: <DemoReview template={template} publicReleaseEnabled={publicReleaseEnabled} onGoToStep={goToStep} />,
  } as const;

  const steps = publicReleaseEnabled
    ? STEPS.map((step) => (step.id === 2 ? { ...step, label: "Presentation & Publication" } : step))
    : STEPS;

  return (
    <FormProvider {...methods}>
      <div className="flex h-[100dvh] min-h-screen flex-col overflow-hidden bg-[var(--color-bg)]">
        <UploadHeader showBrand={false} />
        <DemoBanner className="top-[4rem] sm:top-[4.5rem]" />
        <div className="shrink-0 border-b border-[var(--color-separator)] px-4">
          <div className="mx-auto max-w-5xl">
            <Stepper
              steps={steps}
              currentStep={currentStep}
              completedSteps={completedSteps}
              errorSteps={errorSteps}
              onStepClick={handleStepClick}
            />
          </div>
        </div>
        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6">
          <div className="mx-auto w-full max-w-[540px]">
            {content[currentStep]}
          </div>
        </main>
        <footer className="shrink-0 border-t border-[var(--color-separator-mid)] bg-[var(--color-bg)]/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-[540px] items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
            <Button type="button" variant="outline" onClick={() => goToStep(Math.max(1, currentStep - 1))} disabled={currentStep === 1}>
              <ChevronLeft className="mr-2 size-4" /> Back
            </Button>
            {currentStep === 7 ? (
              <Button type="button" onClick={viewSampleRecord}><Eye className="mr-2 size-4" /> View sample record</Button>
            ) : (
              <Button type="button" onClick={continueToNextStep}>Next <ChevronRight className="ml-2 size-4" /></Button>
            )}
          </div>
        </footer>
      </div>
    </FormProvider>
  );
}
