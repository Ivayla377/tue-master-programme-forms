// Builds IAM-specific academic validation results from calculated programme data.
import { duplicateCourseValidations, roundCredits } from "../../shared/course-selection.js";
import { formatCredits } from "../../shared/credit-utils.js";
import { creditProgress, electiveCreditProgress, homologationLimitMessage, minimumCreditValidation } from "../../shared/validation-utils.js";
export { resolveIamRules } from "./form-config.js";

export function buildIamValidations(values) {
  const { fixed, rules } = values;
  const validations = [
    ...(values.fixed ? [
      fixedCourseValidation("Mandatory courses", values.fixed.mandatory),
      fixedCourseValidation("Graduation project", values.fixed.graduation),
    ] : []),
    values.isQst ? {
      label: "QST specialization electives",
      status: values.flags.qstMinimumMet ? "success" : "error",
      detail: fixed ? creditProgress(values.qstSpecialization, rules.qstMinimum, "at least")
        : `${formatCredits(values.qstSpecialization)} / at least ${formatCredits(rules.qstMinimum)}.`,
    } : {
      label: "Core electives",
      status:
        values.flags.coreMinimumMet && values.flags.coreCountMet
          ? "success"
          : "error",
      detail:
        fixed ? coreElectiveDetail(values)
          : values.flags.coreMinimumMet && values.flags.coreCountMet
          ? `${values.coreCount} core electives selected (${formatCredits(values.coreElectives, "credits")}).`
          : `${formatCredits(values.coreElectives)} / at least ${formatCredits(values.rules.coreMinimum)}.`,
    },
    {
      label: values.fixed
        ? values.isQst ? "Specialization electives" : "Core and specialization electives"
        : values.isQst ? "Specialization total" : "Core and specialization total",
      status:
        values.flags.coreSpecializationMinimumMet
          ? "success"
          : "error",
      detail:
        fixed ? electiveCreditProgress(values.coreAndSpecialization, rules.coreSpecializationMinimum,
          Math.max(0, roundCredits(values.coreAndSpecialization - rules.coreSpecializationMinimum)), "at least")
          : `${formatCredits(values.coreAndSpecialization)} / at least ${formatCredits(rules.coreSpecializationMinimum)}.`,
    },
    ...(values.rules.freeElectiveSpaceMaximum !== undefined ? [freeElectiveValidation(values)] : []),
    totalValidation(values.total, values.rules.programmeTarget, fixed),
    {
      label: "Homologation credits",
      status:
        values.flags.homologationWithinLimit
          ? "success"
          : "error",
      detail:
        fixed ? (values.flags.homologationWithinLimit
          ? creditProgress(values.homologation, rules.homologationMaximum, "maximum")
          : homologationLimitMessage(rules.homologationMaximum))
          : values.homologation === 0
          ? "No homologation credits included."
          : `${formatCredits(values.homologation)} / maximum ${formatCredits(values.rules.homologationMaximum)} homologation credits.`,
    },
  ];

  if (values.invalidQstCourses?.length > 0) {
    validations.push({
      label: "QST-elective eligibility",
      status: "error",
      detail: `${values.invalidQstCourses.map(course => course.displayCode).join(", ")} excluded because they are not QST specialization electives.`,
    });
  }

  if (values.invalidCoreCourses.length > 0) {
    validations.push({
      label: "Core-elective eligibility",
      status: "error",
      detail:
        `${values.invalidCoreCourses.map((course) => course.displayCode).join(", ")} excluded because they are not current IAM core electives.`,
    });
  }

  if (values.invalidSpecializationCourses.length > 0) {
    validations.push({
      label: "Specialization-elective eligibility",
      status: "error",
      detail:
        `${values.invalidSpecializationCourses.map((course) => course.displayCode).join(", ")} excluded because they are not current IAM specialization electives.`,
    });
  }

  if (values.invalidListedFreeCourses.length > 0) {
    validations.push({
      label: "Listed free-elective eligibility",
      status: "error",
      detail:
        `${values.invalidListedFreeCourses.map((course) => course.displayCode).join(", ")} excluded because they are not current listed IAM free electives.`,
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

  if (values.flags.hasAssignedHomologation) {
    validations.push({
      label: "Homologation academic review",
      status: "warning",
      detail:
        "Homologation included - review required for necessity and academic fit.",
    });
  }

  if (values.flags.hasSelfChosenHomologation) {
    validations.push({
      label: "Self-chosen homologation review",
      status: "warning",
      detail:
        "Self-chosen homologation included - add a motivation for the deficiency it compensates.",
    });
  }

  if (
    values.selfChosenHomologationActive
    && !values.homologationMotivationPresent
  ) {
    validations.push({
      label: "Self-chosen homologation motivation",
      status: "error",
      detail:
        "Provide a motivation for the self-chosen homologation courses.",
    });
  }

  if (values.flags.hasMastermathSpecialization) {
    validations.push({
      label: "Mastermath specialization review",
      status: "warning",
      detail:
        "Mastermath or other approved specialization elective included - review required for fit and overlap.",
    });
  }

  if (!fixed && values.internship.selected && values.internship.counted) {
    validations.push({
      label: "Internship",
      status: "warning",
      detail:
        "Internship included - permission required before starting.",
    });
  }

  return validations;
}

function fixedCourseValidation(label, group) {
  const detail = creditProgress(group.credits, group.requiredCredits);
  if (group.complete) return { label, status: "success", detail };
  return {
    label,
    status: "error",
    detail: detail + "." + (group.missing.length
      ? ` Missing required courses: ${group.missing.join(", ")}.`
      : " Check the required course selections."),
  };
}

function coreElectiveDetail({ coreCount, coreElectives, flags, rules }) {
  const progress = creditProgress(coreElectives, rules.coreMinimum, "at least");
  if (flags.coreCountMet) return `${progress}. ${coreCount} core electives selected.`;
  if (flags.coreMinimumMet) return `${progress}. Select at least ${rules.coreMinimumCount} core electives.`;
  return progress;
}

function freeElectiveValidation({ freeElectiveSpace, coreAndSpecialization, rules, fixed }) {
  const label = "Free-elective space";
  const excess = Math.max(0, coreAndSpecialization - rules.coreSpecializationMinimum);
  const required = Math.max(0, roundCredits(rules.freeElectiveSpaceMaximum - excess));
  if (fixed) {
    return {
      label,
      status: freeElectiveSpace < rules.freeElectiveSpaceMaximum ? "error"
        : freeElectiveSpace > rules.freeElectiveSpaceMaximum ? "warning" : "success",
      detail: creditProgress(freeElectiveSpace, rules.freeElectiveSpaceMaximum),
    };
  }
  if (freeElectiveSpace > required) {
    return {
      label,
      status: "warning",
      detail: `${formatCredits(freeElectiveSpace)} selected. ${formatCredits(required)} required.`,
    };
  }

  return minimumCreditValidation(label, freeElectiveSpace, required,
    `${formatCredits(freeElectiveSpace)} / ${formatCredits(required)}.`);
}

function totalValidation(total, programmeTarget, fixed) {
  if (fixed) {
    return {
      label: "Total credits",
      status: total < programmeTarget ? "error" : total > programmeTarget ? "warning" : "success",
      detail: creditProgress(total, programmeTarget, "at least"),
    };
  }
  if (total < programmeTarget) {
    return {
      label: "Total credits",
      status: "error",
      detail:
        `${formatCredits(total)} / at least ${formatCredits(programmeTarget)}.`,
    };
  }
  if (total > programmeTarget) {
    return {
      label: "Total credits",
      status: "warning",
      detail:
        `${formatCredits(total, "credits")} selected; ${formatCredits(programmeTarget, "credits")} is the normal program size.`,
    };
  }
  return {
    label: "Total credits",
    status: "success",
    detail: `${formatCredits(total, "credits")} selected.`,
  };
}
