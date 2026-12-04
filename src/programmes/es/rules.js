// Builds ES-specific academic validation results from calculated programme data.
import { duplicateCourseValidations } from "../../shared/course-selection.js";
import { formatCredits } from "../../shared/credit-utils.js";
import { creditProgress, electiveCreditProgress, homologationLimitMessage } from "../../shared/validation-utils.js";

export function buildEsValidations(values) {
  const { rules, route, sectionLabels } = values;
  const current = values.academicYear === "2026-2027";
  const { electiveKind } = sectionLabels;
  const externalCourseCodes = values.externalCourseDisplayCodes.join(", ");
  const validations = [
    ...(current && values.routeSelectionValid ? [{
      label: "Study track",
      status: "success",
      detail: route.label,
    }] : []),
    {
      label: sectionLabels.mandatory,
      status: values.flags.commonMandatoryComplete ? "success" : "error",
      detail: current && (route.usesStreams || !values.flags.commonMandatoryComplete)
        ? creditProgress(values.commonMandatory, rules.commonMandatoryCredits)
        : values.flags.commonMandatoryComplete
        ? `The ${values.commonMandatoryCount} fixed courses total ${formatCredits(rules.commonMandatoryCredits, "credits")}.`
        : `The fixed courses must total ${formatCredits(rules.commonMandatoryCredits, "credits")}.`,
    },
    ...(route.usesStreams ? [{
      label: sectionLabels.selection,
      status: values.flags.hasExactlyOneStream ? "success" : "error",
      detail: current
        ? values.flags.hasExactlyOneStream
          ? `Selected specialization: ${values.stream.label}`
          : "Select one specialization."
        : values.flags.hasExactlyOneStream
        ? `One ${electiveKind} selected: ${values.stream.label}.`
        : `Please select one of the ${values.streamCount} ES ${electiveKind}s.`,
    },
    {
      label: sectionLabels.specializationMandatory,
      status: values.flags.streamMandatoryComplete ? "success" : "error",
      ...(current && !values.stream ? { showInSidebar: false } : {}),
      detail: current ? creditProgress(values.streamMandatory, rules.streamMandatoryCredits)
        : `${formatCredits(values.streamMandatory)} / exactly ${formatCredits(rules.streamMandatoryCredits)} derived from the selected ${electiveKind}.`,
    }] : []),
    {
      label: sectionLabels.electives,
      status: values.flags.streamElectiveTargetMet ? "success" : "error",
      detail: current ? electiveCreditProgress(values.streamElectivesSelected, rules.streamElectiveTarget, values.streamElectivesExcess)
        : values.streamElectivesExcess > 0
        ? `${formatCredits(rules.streamElectiveTarget, "credits")} fill the ${electiveKind}-elective requirement; the additional ${formatCredits(values.streamElectivesExcess, "credits")} count in free-elective space.`
        : `${formatCredits(values.streamElectivesSelected)} / ${formatCredits(rules.streamElectiveTarget)} from the ${electiveKind} electives list.`,
    },
    targetWithOverWarning(
      "Free elective space",
      values.freeElectiveSpace,
      rules.freeElectiveSpaceTarget,
      `Additional ${electiveKind} electives, other free electives, homologation and internship together fill ${formatCredits(rules.freeElectiveSpaceTarget, "credits")}.`,
      current,
    ),
    {
      label: "Preparation project",
      status: values.flags.preparationProjectValid ? "success" : "error",
      detail: current ? projectDetail(values.graduation.preparationProject,
        values.preparationProjectCredits, rules.preparationProjectCredits, values.graduation.preparationDetail)
        : values.flags.preparationProjectValid
        ? `${values.graduation.preparationProject.displayCode} contributes ${formatCredits(values.graduation.preparationProject.credits, "credits")}.`
        : values.graduation.preparationDetail,
    },
    {
      label: "Graduation project",
      status: values.flags.graduationProjectValid ? "success" : "error",
      detail: current ? projectDetail(values.graduation.graduationProject,
        values.graduationProjectCredits, rules.graduationProjectCredits, values.graduation.graduationDetail)
        : values.flags.graduationProjectValid
        ? `${values.graduation.graduationProject.displayCode} contributes ${formatCredits(values.graduation.graduationProject.credits, "credits")}.`
        : values.graduation.graduationDetail,
    },
    {
      label: "Graduation phase",
      status: values.flags.graduationPhaseComplete ? "success" : "error",
      detail: current ? creditProgress(values.graduationPhase, rules.graduationPhaseCredits)
        : `${formatCredits(values.graduationPhase)} / exactly ${formatCredits(rules.graduationPhaseCredits)}.`,
    },
    targetWithOverWarning(
      "Total credits",
      values.total,
      rules.programmeTarget,
      `The program totals exactly ${formatCredits(rules.programmeTarget, "credits")}.`,
      current,
      "at least",
    ),
    {
      label: "Course incompatibilities",
      status: values.incompatibleCombinations.length === 0 ? "success" : "error",
      detail: values.incompatibleCombinations.length === 0
        ? "No currently prohibited course-code combination was found."
        : values.incompatibleCombinations
          .map(({ codes }) => `${codes[0]} and ${codes[1]} may not both be included.`)
          .join(" "),
    },
    {
      label: "Manual elective rows",
      status: values.invalidManualRows.length === 0 ? "success" : "error",
      detail: values.invalidManualRows.length === 0
        ? "Every entered manual row has a code, title and finite positive credit value."
        : `${values.invalidManualRows.length} incomplete or invalid row(s) are retained for review but counted as 0 credits.`,
    },
    {
      label: "Homologation choice",
      status: values.homologationAnswered ? "success" : "error",
      detail: values.homologationAnswered
        ? "The homologation yes/no question was answered."
        : "Indicate whether homologation courses are included.",
    },
    {
      label: "Homologation courses",
      status: !values.homologationActive || values.validHomologationCount > 0 ? "success" : "error",
      ...(current && values.validHomologationCount === 0 ? { showInSidebar: false } : {}),
      detail: values.homologationActive
        ? values.validHomologationCount > 0
          ? values.usesHomologationList
            ? `${values.validHomologationCount} homologation course(s) selected.`
            : `${values.validHomologationCount} valid homologation course row(s) entered.`
          : values.usesHomologationList
            ? "Select at least one homologation course or answer No to homologation."
            : "Homologation is enabled; enter at least one complete assigned or self-chosen course row."
        : "Homologation is not enabled.",
    },
    ...(values.invalidHomologationCourses?.length ? [{
      label: "Listed homologation courses",
      status: "error",
      detail: `Select courses from the homologation list. Excluded: ${values.invalidHomologationCourses
        .map(({ displayCode }) => displayCode).join(", ")}.`,
    }] : []),
    {
      label: "Homologation maximum",
      status: values.flags.homologationWithinLimit ? "success" : "error",
      detail: current ? (values.flags.homologationWithinLimit
        ? creditProgress(values.homologationCredits, rules.homologationMaximum, "maximum")
        : homologationLimitMessage(rules.homologationMaximum))
        : `${formatCredits(values.homologationCredits)} / maximum ${formatCredits(rules.homologationMaximum)} of bachelor/homologation courses.`,
    },
    ...(values.hasLegacyHomologationChoice ? [{
      label: "Self-chosen homologation choice",
      status: values.selfChosenAnswered ? "success" : "error",
      detail: values.selfChosenAnswered
        ? "The self-chosen homologation yes/no question was answered when applicable."
        : "Indicate whether self-chosen bachelor courses are included.",
    },
    ...(rules.selfChosenHomologationMaximumCount !== undefined ? [{
      label: "Self-chosen homologation maximum",
      status: values.flags.selfChosenHomologationWithinLimit ? "success" : "error",
      detail: `${values.selfChosenCount} / maximum ${rules.selfChosenHomologationMaximumCount} self-chosen bachelor courses.`,
    }] : []),
    {
      label: "Self-chosen homologation motivation",
      status: values.selfChosenActive
        && (values.selfChosenCount === 0 || !values.homologationMotivationPresent)
        ? "error"
        : "success",
      detail: values.selfChosenActive
        ? values.selfChosenCount === 0
          ? "Enter at least one complete self-chosen bachelor course row."
          : values.homologationMotivationPresent
          ? "A motivation was provided."
          : "Provide a motivation for the self-chosen bachelor courses."
        : "No self-chosen homologation courses are active.",
    }] : []),
    {
      label: "Internship selection",
      status: values.internshipAnswered && (!current || values.flags.internshipValid) ? "success" : "error",
      ...(current && !values.internshipAnswered ? { showInSidebar: false } : {}),
      detail: !values.internshipAnswered
        ? "Indicate whether an internship is included."
        : current && !values.flags.internshipValid
          ? "The fixed internship course is missing from the ES form definition."
        : values.internship.selected
        ? `The internship contributes ${formatCredits(values.internship.credits, "credits")} inside free-elective space.`
        : "No internship selected.",
    },
    ...(!values.externalCourses ? [{
      label: "External course information",
      status: values.externalAnswered
        && values.externalDeclarationConsistent
        && values.externalInformationComplete
        ? "success"
        : "error",
      detail: !values.externalAnswered
        ? "Indicate whether external-university courses are included."
        : !values.externalDeclarationConsistent
          ? `${externalCourseCodes} requires an external-course declaration and all supporting information.`
        : values.externalEvidenceRequired
        ? values.externalInformationComplete
          ? "A university, course-description link, selection motivation and non-overlap explanation were provided."
          : "External courses require the university, a course-description link, selection motivation and non-overlap explanation."
        : "No external-university courses declared.",
    }] : values.externalCourses.validations),
  ];

  if (values.invalidStreamElectiveCourses.length > 0) {
    validations.push({
      label: sectionLabels.eligibility,
      status: "error",
      detail: `${values.invalidStreamElectiveCourses
        .map((item) => item.displayCode)
        .join(", ")} excluded because it is not on the selected ${route.usesStreams ? `${electiveKind}'s` : "track's"} current PER list.`,
    });
  }

  if (!values.routeSelectionValid) {
    validations.push({
      label: "Study track",
      status: "error",
      detail: "Select a valid Embedded Systems study track.",
    });
  }

  if (values.staleStreamElectiveCourses.length > 0) {
    validations.push({
      label: sectionLabels.staleSelections,
      status: "warning",
      detail: `${values.staleStreamElectiveCourses.length} selection(s) from hidden/non-selected ${electiveKind} fields were ignored.`,
    });
  }

  if (values.homologationCredits > 0) {
    validations.push({
      label: "Homologation academic review",
      status: "warning",
      detail: "The application checked only the numeric caps; necessity, level and deficiency compensation require academic review.",
    });
  }

  if (!values.externalCourses && values.externalEvidenceRequired) {
    validations.push({
      label: "External course academic review",
      status: "warning",
      detail: "External courses included - Examination Committee review required for course level and overlap.",
    });
  }

  if (values.externalCourses ? values.externalCoursePresent
    : values.streamElectiveCourses.some((item) => values.externalCourseCodes.has(item.code))) {
    validations.push({
      label: "University of Twente secondary enrollment",
      status: "warning",
      detail: `${externalCourseCodes} is offered by the University of Twente and requires secondary enrollment there.`,
    });
  }

  const seminars = values.streamElectiveCourses.filter((item) =>
    values.seminarCodes.has(item.code));
  if (seminars.length > 0) {
    validations.push({
      label: "Seminar scheduling",
      status: "warning",
      detail: `${seminars.map((item) => item.displayCode).join(", ")} may not be taken earlier than quarter 4 of the program.`,
    });
  }

  validations.push({
    label: "Program coherence review",
    status: "warning",
    detail: "Substantive course overlap, academic level and overall program coherence require Examination Committee review and were not verified automatically.",
  });

  validations.push(...duplicateCourseValidations(values.duplicates));
  return validations;
}


function projectDetail(course, credits, target, missingDetail) {
  const progress = creditProgress(credits, target);
  return course ? progress : `${progress}. ${missingDetail}`;
}

function targetWithOverWarning(label, value, target, successDetail, current, qualifier) {
  if (current) {
    return {
      label,
      status: value < target ? "error" : value > target ? "warning" : "success",
      detail: creditProgress(value, target, qualifier),
    };
  }
  if (value < target) {
    return { label, status: "error", detail: `${formatCredits(value)} / ${formatCredits(target)}` };
  }
  if (value > target) {
    return {
      label,
      status: "warning",
      detail: `${formatCredits(value, "credits")} selected; ${formatCredits(target, "credits")} is the normal target and the excess requires review.`,
    };
  }
  return { label, status: "success", detail: successDetail };
}
