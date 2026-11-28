// Builds CYBR-specific academic validation results from calculated programme data.
import { duplicateCourseValidations } from "../../shared/course-selection.js";
import { formatCredits } from "../../shared/credit-utils.js";
import { minimumCreditValidation } from "../../shared/validation-utils.js";
export { resolveCybrRules } from "./form-config.js";

export function buildCybrValidations(values) {
  const { rules, separateMcsAllocation } = values;
  const validations = separateMcsAllocation ? [
    {
      label: "Mandatory components",
      status: values.flags.mandatoryComponentsComplete ? "success" : "error",
      detail: creditProgress(values.mandatory, rules.mandatoryCredits),
    },
    minimumCreditValidation(
      "Cybersecurity electives",
      values.cybrElectives,
      rules.cybrElectiveMinimum,
      creditProgress(rules.cybrElectiveMinimum, rules.cybrElectiveMinimum),
    ),
    minimumCreditValidation(
      "IAM/CSE courses",
      values.mcsElectives,
      rules.mcsMinimum,
      creditProgress(rules.mcsMinimum, rules.mcsMinimum),
    ),
    minimumCreditValidation(
      "Free-elective space",
      values.freeElectiveSpace,
      rules.freeElectiveSpaceMinimum,
      creditProgress(values.freeElectiveSpace, rules.freeElectiveSpaceMinimum),
    ),
  ] : [
    {
      label: "Mandatory components",
      status:
        values.flags.mandatoryComponentsComplete
          ? "success"
          : "error",
      detail:
        values.flags.mandatoryComponentsComplete
          ? `Fixed mandatory and graduation courses total ${formatCredits(values.rules.mandatoryCredits, "credits")}.`
          : `Fixed mandatory and graduation courses must total ${formatCredits(values.rules.mandatoryCredits, "credits")}.`,
    },
    {
      label: "Cybersecurity electives",
      status:
        values.flags.cybrElectiveMinimumMet
          ? "success"
          : "error",
      detail:
        `${values.cybrElectiveCount} selected `
        + `(${formatCredits(values.cybrElectives)} / at least `
        + `${formatCredits(values.rules.cybrElectiveMinimum)}).`,
    },
    {
      label: "M&CS electives",
      status: values.flags.mcsMinimumMet ? "success" : "error",
      detail:
        `${formatCredits(values.mcsElectives)} / at least `
        + `${formatCredits(values.rules.mcsMinimum)}, including internship.`,
    },
    {
      label: "Free-elective space",
      status:
        values.flags.freeElectiveSpaceMinimumMet
          ? "success"
          : "error",
      detail:
        `${formatCredits(values.freeElectiveSpace)} / at least `
        + `${formatCredits(values.rules.freeElectiveSpaceMinimum)}.`,
    },
  ];

  validations.push(
    totalValidation(values.total, rules.programmeTarget, separateMcsAllocation),
    {
      label: "Homologation credits",
      status:
        values.flags.homologationWithinLimit
          ? "success"
          : "error",
      detail:
        values.homologation === 0
          ? "No homologation credits included."
          : `${formatCredits(values.homologation)} / maximum `
            + `${formatCredits(values.rules.homologationMaximum)}.`,
    },
  );

  if (!values.flags.homologationSelectionComplete) {
    validations.push({
      label: "Homologation courses",
      status: "error",
      detail:
        "Add the included homologation courses or answer No to homologation.",
    });
  }

  if (!values.flags.otherMcsCoursesSelectionComplete) {
    validations.push({
      label: separateMcsAllocation ? "Other IAM/CSE courses" : "Other M&CS courses",
      status: "error",
      detail: separateMcsAllocation
        ? "Add the other IAM/CSE course details or answer No to this question."
        : "Add the other M&CS course details or answer No to this question.",
    });
  }

  if (values.invalidCybrCourses.length > 0) {
    validations.push({
      label: "Cybersecurity elective eligibility",
      status: "error",
      detail:
        `${values.invalidCybrCourses
          .map((course) => course.displayCode)
          .join(", ")} excluded because they are not current Cybersecurity electives.`,
    });
  }

  if (values.invalidMcsCourses.length > 0) {
    validations.push({
      label: separateMcsAllocation ? "IAM/CSE course eligibility" : "M&CS-elective eligibility",
      status: "error",
      detail:
        `${values.invalidMcsCourses
          .map((course) => course.displayCode)
          .join(", ")} excluded because they are not in the IAM/CSE choices.`,
    });
  }

  if (values.invalidManualRows.length > 0) {
    validations.push({
      label: "Manual course rows",
      status: "error",
      detail:
        "Complete the course code, title and positive credit value for every manually entered row.",
    });
  }

  validations.push(...duplicateCourseValidations(values.duplicates));

  if (values.internship.selected && values.internship.counted) {
    validations.push({
      label: "Internship",
      status: "warning",
      detail:
        "Internship included - permission is required before starting.",
    });
  }

  return validations;
}

function creditProgress(credits, target) {
  return `${formatCredits(credits)} / ${formatCredits(target)}.`;
}

function totalValidation(total, programmeTarget, separateMcsAllocation) {
  if (total < programmeTarget) {
    return {
      label: "Total credits",
      status: "error",
      detail: separateMcsAllocation
        ? creditProgress(total, programmeTarget)
        : `${formatCredits(total)} / at least ${formatCredits(programmeTarget)}.`,
    };
  }
  if (total > programmeTarget) {
    return {
      label: "Total credits",
      status: "warning",
      detail:
        `${formatCredits(total, "credits")} selected; `
        + `${formatCredits(programmeTarget, "credits")} is the normal program size.`,
    };
  }
  return {
    label: "Total credits",
    status: "success",
    detail: separateMcsAllocation
      ? creditProgress(total, programmeTarget)
      : `${formatCredits(total, "credits")} selected.`,
  };
}
