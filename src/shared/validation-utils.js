// Summarizes validation states and builds shared minimum-credit validation results.
import { formatCredits } from "./credit-utils.js";
import { roundCredits } from "./course-selection.js";

export function homologationLimitMessage(maximum) {
  return `Homologation exceeds the maximum of ${formatCredits(maximum, "credits")}.`;
}

export function creditProgress(selected, required, qualifier = "") {
  return `${validationCredits(selected)} / ${qualifier ? qualifier + " " : ""}${validationCredits(required)}`;
}

export function electiveCreditProgress(selected, required, excess, qualifier) {
  const progress = creditProgress(selected, required, qualifier);
  return excess > 0
    ? `${progress}. Additional ${validationCredits(excess)} count towards the free-elective space.`
    : progress;
}

function validationCredits(value) {
  return `${roundCredits(Number(value) || 0)} ECTS`;
}

export function exactCreditValidation(label, value, target, successDetail) {
  return {
    label,
    status: value === target ? "success" : "error",
    detail: value === target ? successDetail : `${formatCredits(value)} / exactly ${formatCredits(target)}`,
  };
}

export function targetCreditValidation(label, value, target, successDetail, warnWhenOver = false) {
  if (value < target) {
    return { label, status: "error", detail: `${formatCredits(value)} / ${formatCredits(target)}` };
  }
  if (warnWhenOver && value > target) {
    return { label, status: "warning", detail: `${formatCredits(value, "credits")} selected; ${formatCredits(target, "credits")} is required.` };
  }
  if (!warnWhenOver && value !== target) {
    return { label, status: "error", detail: `${formatCredits(value)} / ${formatCredits(target)}` };
  }
  return { label, status: "success", detail: successDetail };
}

export function minimumCreditValidation(label, value, target, successDetail, warnWhenOver = false) {
  if (value < target) {
    return { label, status: "error", detail: `${formatCredits(value)} / ${formatCredits(target)}` };
  }
  if (warnWhenOver && value > target) {
    return { label, status: "warning", detail: `${formatCredits(value, "credits")} selected; ${formatCredits(target, "credits")} is required.` };
  }
  return { label, status: "success", detail: successDetail };
}

export function validationState(validations = [], options = {}) {
  const warningsAreComplete = options.warningsAreComplete ?? false;
  return {
    hasErrors: validations.some(
      (validation) => validation.status === "error",
    ),
    hasWarnings: validations.some(
      (validation) => validation.status === "warning",
    ),
    isValid: validations.every(
      (validation) => validation.status !== "error",
    ),
    isComplete: validations.every((validation) =>
      validation.status === "success"
      || (warningsAreComplete && validation.status === "warning"),
    ),
  };
}
