// Builds CSE-specific academic validation results from calculated programme data.
import { duplicateCourseValidations } from "../../shared/course-selection.js";
import {
  formatCredits,
  isTrue,
} from "../../shared/credit-utils.js";
import {
  creditProgress,
  electiveCreditProgress,
  exactCreditValidation,
  homologationLimitMessage,
} from "../../shared/validation-utils.js";

export function buildCseValidations(values) {
  const { rules, current } = values;
  const validations = [
    {
      label: "Foundational courses",
      status:
        values.foundationalSelections.length === rules.foundationalCourseCount
        && values.foundationalCourses.length === rules.foundationalCourseCount
          ? "success"
          : "error",
      detail:
        values.foundationalSelections.length === rules.foundationalCourseCount
        && values.foundationalCourses.length === rules.foundationalCourseCount
          ? "One foundational course selected from each focus area."
          : `${values.foundationalCourses.length}/${rules.foundationalCourseCount} distinct foundational courses selected.`,
    },
    {
      label: current ? "Chosen focus area" : "Extra courses",
      status:
        values.extraCourses.length === rules.extraCourseCount
        && values.extraFocus !== ""
        && values.extraOutsideFocus.length === 0
          ? "success"
          : "error",
      detail:
        values.extraOutsideFocus.length > 0
          ? `${values.extraOutsideFocus.map((course) => course.label).join(", ")} is outside the selected focus area.`
          : current
            ? `${values.extraFocus ? focusLabel(values.extraFocus, values.focusAreas) : "Choose a focus area"}. Selected ${values.extraCourses.length}/${rules.extraCourseCount} courses.`
            : `${values.extraCourses.length}/${rules.extraCourseCount} selected from ${focusLabel(values.extraFocus, values.focusAreas)}.`,
    },
    creditRequirement(current,
      "Specialization electives",
      values.specializationCredits,
      rules.specializationTarget,
      values.specializationExcessCredits > 0
        ? `${formatCredits(rules.specializationTarget, "credits")} allocated to specialization. Additional specialization courses (${formatCredits(values.specializationExcessCredits, "credits")}) count towards the free-elective space.`
        : `Specialization courses and the optional internship total exactly ${formatCredits(rules.specializationTarget, "credits")}.`,
      electiveCreditProgress(
        values.specializationCredits + values.specializationExcessCredits,
        rules.specializationTarget,
        values.specializationExcessCredits,
      ) + (values.specializationExcessCredits > 0
        && values.specializationCredits !== rules.specializationTarget
        ? ` ${formatCredits(values.specializationCredits)} are allocated to specialization.` : ""),
    ),
    creditRequirement(current,
      "Free elective space",
      values.freeSpaceTotal,
      rules.freeElectiveSpaceTarget,
      `Additional specialization courses, free electives and homologation courses together total ${formatCredits(rules.freeElectiveSpaceTarget, "credits")}.`,
      creditProgress(values.freeSpaceTotal, rules.freeElectiveSpaceTarget),
      true,
    ),
    {
      label: "Seminar",
      status: values.seminarCredits === rules.seminarCredits
        && (!current || Boolean(values.seminar?.title)) ? "success" : "error",
      detail:
        current ? seminarDetail(values) : values.seminarCredits === rules.seminarCredits
          ? `One seminar worth ${formatCredits(rules.seminarCredits, "credits")} selected.`
          : `Select one seminar worth ${formatCredits(rules.seminarCredits, "credits")}.`,
    },
    creditRequirement(current,
      "Graduation project",
      values.graduationCredits,
      rules.graduationCredits,
      `Preparation Graduation Project and Master Project total ${formatCredits(rules.graduationCredits, "credits")}.`,
    ),
    {
      label: "Total credits",
      status: values.totalCredits >= rules.programmeTarget ? "success" : "error",
      detail:
        current ? creditProgress(values.totalCredits, rules.programmeTarget, "at least")
          : `${formatCredits(values.totalCredits)} / at least ${formatCredits(rules.programmeTarget)}`,
    },
  ];

  validations.push(...duplicateCourseValidations(values.doubleCountedCourses));

  if (values.homologationCredits > rules.homologationMaximumCredits) {
    validations.push({
      label: "Homologation limit",
      status: "error",
      detail: homologationLimitMessage(rules.homologationMaximumCredits),
    });
  }

  if (values.invalidFreeRows.length > 0) {
    validations.push({
      label: "Free elective rows",
      status: "error",
      detail:
        "Complete the course code, title, and a positive credit value for every free-elective row.",
    });
  }

  if (
    values.invalidHomologationRows.length > 0
    || (
      isTrue(values.data.homologation)
      && values.homologationRows.length === 0
    )
  ) {
    validations.push({
      label: "Homologation rows",
      status: "error",
      ...(current && values.invalidHomologationRows.length === 0 ? { showInSidebar: false } : {}),
      detail:
        "Complete each homologation row, or turn homologation off when none is included.",
    });
  }

  if (
    !values.usesExternalDeclarations && isTrue(values.data.external_courses)
    && ![
      values.data.external_course_institutions,
      values.data.external_course_links,
      values.data.external_course_motivation,
      values.data.external_course_overlap,
    ].every(hasText)
  ) {
    validations.push({
      label: "External-course information",
      status: "error",
      detail:
        "Add the institution, course-description links, motivation and non-overlap explanation for external courses.",
    });
  }

  if (
    values.hasLegacyHomologationChoice
    && isTrue(values.data.self_chosen_homologation)
    && !hasText(values.data.homologation_motivation)
  ) {
    validations.push({
      label: "Homologation motivation",
      status: "error",
      detail:
        "Add a motivation for self-chosen homologation courses.",
    });
  }

  if (!current && values.internshipSelected) {
    validations.push({
      label: "Internship",
      status: "success",
      detail:
        `${values.internshipCourse?.displayCode ?? "Internship"} contributes ${formatCredits(values.internshipCourse?.credits ?? rules.internshipCredits, "credits")} to specialization electives.`,
    });
  }

  return validations;
}

function creditRequirement(current, label, credits, target, legacyDetail, detail, warnWhenOver = false) {
  if (!current) return exactCreditValidation(label, credits, target, legacyDetail);
  return {
    label,
    status: credits === target ? "success" : warnWhenOver && credits > target ? "warning" : "error",
    detail: detail ?? creditProgress(credits, target),
  };
}

function seminarDetail({ seminar, seminarCredits, rules }) {
  if (seminar?.title && seminarCredits === rules.seminarCredits) {
    return `${seminar.displayCode} ${seminar.title}`;
  }
  const progress = creditProgress(seminarCredits, rules.seminarCredits);
  return seminar && !seminar.title ? `${progress}. Select a seminar from the course list.` : progress;
}

function focusLabel(value, focusAreas) {
  return focusAreas.find(
    (area) => area.value === value,
  )?.label ?? "the selected focus area";
}

function hasText(value) {
  return (
    value !== undefined
    && value !== null
    && String(value).trim() !== ""
  );
}
