// Calculates normalized CYBR selections, credit totals, and validation inputs.
import {
  courseFromValue,
  normalizeCourseCode,
} from "../../shared/course-catalog.js";
import { isTrue } from "../../shared/credit-utils.js";
import {
  claimCourse,
  createCourseClaims,
  finalizeCourseClaims,
  claimListedCourses,
  claimManualCourseRows,
  normalizeManualCourseRows,
  renameCourseClaim,
  roundCredits,
  sumCountedCourses,
  sumCountedRows,
  sumCourses,
} from "../../shared/course-selection.js";
import { allocateCoursesToTarget, allocateCreditsToTarget } from "../../shared/elective-allocation.js";
import { evaluateExternalCourses } from "../../shared/external-courses.js";
import { readNumericValue } from "../../shared/survey-rules.js";
import { validationState } from "../../shared/validation-utils.js";
import {
  GRADUATION_CODES,
  CYBR_COURSE_CATALOG,
  CYBR_ELECTIVE_CODES,
  CYBR_QUESTION_NAMES,
  MANDATORY_CODES,
  MCS_ELECTIVE_CODES,
  createCybrChoiceLookup,
  resolveCybrRules,
} from "./form-config.js";
import { buildCybrValidations } from "./rules.js";

export {
  GRADUATION_CODES,
  CYBR_COURSE_CATALOG,
  CYBR_ELECTIVE_CODES,
  MANDATORY_CODES,
  MCS_ELECTIVE_CODES,
  createCybrChoiceLookup,
};

export const createChoiceLookup = createCybrChoiceLookup;
export const normalizeCybrCode = normalizeCourseCode;
export const normalizeCode = normalizeCourseCode;

export function calculateCybr(data = {}, choiceLookup = createCybrChoiceLookup()) {
  const config = choiceLookup.cybrConfig;
  const { separateMcsAllocation } = config;
  const rules = resolveCybrRules(data, config);
  const duplicates = [];
  const claimed = createCourseClaims(choiceLookup);
  const readCourse = (value, questionName) =>
    courseFromValue(value, choiceLookup, questionName);

  const mandatoryFixedCourses = config.mandatoryCodes.map((code) =>
    readCourse(code, CYBR_QUESTION_NAMES.mandatory),
  );
  for (const course of mandatoryFixedCourses) {
    course.counted = claimCourse(
      course,
      "Mandatory courses",
      claimed,
      duplicates,
    );
  }

  const graduation = resolveGraduation(
    choiceLookup,
    config,
    claimed,
    duplicates,
  );
  const internship = resolveInternship(data, choiceLookup, config);
  if (internship.course) {
    internship.counted = claimCourse(
      internship.course,
      "Internship",
      claimed,
      duplicates,
    );
    internship.exclusionReason = internship.counted
      ? ""
      : "Duplicate course; excluded from totals.";
  }

  const cybrSelection = claimListedCourses({
    values: data.cybr_electives,
    allowedCodes: config.cybrElectiveCodes,
    questionName: CYBR_QUESTION_NAMES.cybrElectives,
    component: "Cybersecurity electives",
    choiceLookup,
    claimed,
    duplicates,
  });
  const countedCybrCredits = sumCourses(cybrSelection.courses);
  const cybrElectiveAllocation = separateMcsAllocation
    ? allocateCreditsToTarget(countedCybrCredits, rules.cybrElectiveMinimum)
    : allocateCoursesToTarget(cybrSelection.courses, rules.cybrElectiveMinimum);
  const requiredCybrElectiveCourses = cybrElectiveAllocation.required ?? cybrSelection.courses;
  const excessCybrElectiveCourses = cybrElectiveAllocation.excess ?? [];
  for (const course of excessCybrElectiveCourses) {
    renameCourseClaim(
      course,
      "Additional Cybersecurity electives",
      claimed,
    );
  }

  const mcsSelection = claimListedCourses({
    values: data.mcs_course_electives,
    allowedCodes: config.mcsElectiveCodes,
    questionName: CYBR_QUESTION_NAMES.mcsElectives,
    component: "IAM/CSE courses",
    choiceLookup,
    claimed,
    duplicates,
  });
  const otherMcsCoursesActive = isTrue(data.other_mcs_courses);
  const mcsRows = otherMcsCoursesActive
    ? claimManualCourseRows(
        normalizeManualCourseRows(data.mcs_other_courses),
        "Other IAM/CSE courses",
        claimed,
        duplicates,
      )
    : [];

  const homologationActive = isTrue(data.homologation);
  const homologationRows = homologationActive
    ? claimManualCourseRows(
        normalizeManualCourseRows(
          data.homologation_courses ?? data.assigned_homologation_courses,
        ),
        "Homologation",
        claimed,
        duplicates,
      )
    : [];
  const freeElectiveRows = claimManualCourseRows(
    normalizeManualCourseRows(data.free_electives),
    "Free electives",
    claimed,
    duplicates,
  );

  finalizeCourseClaims(claimed, duplicates);

  const useCalculatedValues =
    // Mixed-credit catalogues use course metadata, including imported selections.
    !separateMcsAllocation
    && !config.hasVariableMcsCredits
    && duplicates.length === 0
    && cybrSelection.invalidCourses.length === 0
    && mcsSelection.invalidCourses.length === 0
    && graduation.valid;
  const subtotal = (name, fallback) =>
    useCalculatedValues ? readNumericValue(data, name, fallback) : fallback;

  const mandatoryFixed = subtotal(
    "mandatory_fixed_credits",
    sumCountedCourses(mandatoryFixedCourses),
  );
  const graduationCredits = subtotal(
    "graduation_credits",
    sumCountedCourses(graduation.courses),
  );
  const mandatory = subtotal(
    "mandatory_credits",
    roundCredits(mandatoryFixed + graduationCredits),
  );
  const cybrElectivesSelected = subtotal(
    "cybr_elective_credits_selected",
    countedCybrCredits,
  );
  const cybrElectivesRequired = subtotal(
    "cybr_elective_credits_required",
    cybrElectiveAllocation.requiredCredits,
  );
  const cybrElectivesExcess = subtotal(
    "cybr_elective_credits_excess",
    cybrElectiveAllocation.excessCredits,
  );
  const mcsCourseElectives = subtotal(
    "mcs_course_credits",
    sumCourses(mcsSelection.courses),
  );
  const manualMcsElectives = subtotal(
    "manual_mcs_elective_credits",
    sumCountedRows(mcsRows),
  );
  const internshipCredits = subtotal(
    "internship_credits",
    internship.selected && internship.counted ? internship.credits : 0,
  );
  const mcsElectives = subtotal(
    "mcs_elective_credits",
    roundCredits(
      mcsCourseElectives + manualMcsElectives + internshipCredits,
    ),
  );
  const mcsAllocation = separateMcsAllocation
    ? allocateCreditsToTarget(mcsElectives, rules.mcsMinimum)
    : { requiredCredits: 0, excessCredits: mcsElectives };
  const mcsElectivesRequired = mcsAllocation.requiredCredits;
  const internshipAllocated = Math.min(internshipCredits, mcsElectivesRequired);
  const homologationCourses = subtotal(
    "homologation_course_credits",
    sumCountedRows(homologationRows),
  );
  const homologation = subtotal("homologation_credits", homologationCourses);
  const manualFreeElectives = subtotal(
    "manual_free_elective_credits",
    sumCountedRows(freeElectiveRows),
  );
  const otherFreeElectives = subtotal(
    "other_free_elective_credits",
    roundCredits(manualFreeElectives + homologation),
  );
  const freeElectiveSpace = subtotal(
    "free_elective_space_credits",
    roundCredits(
      cybrElectivesExcess + mcsAllocation.excessCredits + otherFreeElectives,
    ),
  );
  const total = subtotal(
    "total_programme_credits",
    roundCredits(
      mandatory + cybrElectivesRequired + mcsElectivesRequired + freeElectiveSpace,
    ),
  );

  const invalidManualRows = [
    ...mcsRows,
    ...homologationRows,
    ...freeElectiveRows,
  ].filter((row) => !row.validCredits);
  const cybrElectiveCount = cybrSelection.courses.length;
  const flags = {
    mandatoryComponentsComplete:
      graduation.valid && (separateMcsAllocation
        ? mandatory === rules.mandatoryCredits
        : mandatory >= rules.mandatoryCredits),
    cybrElectiveMinimumMet:
      cybrElectivesSelected >= rules.cybrElectiveMinimum,
    mcsMinimumMet: mcsElectives >= rules.mcsMinimum,
    freeElectiveSpaceMinimumMet:
      freeElectiveSpace >= rules.freeElectiveSpaceMinimum,
    totalAtLeastTarget: total >= rules.programmeTarget,
    homologationWithinLimit: homologation <= rules.homologationMaximum,
    homologationSelectionComplete:
      !homologationActive || homologationRows.length > 0,
    otherMcsCoursesSelectionComplete:
      !otherMcsCoursesActive || mcsRows.length > 0,
  };
  const validations = buildCybrValidations({
    flags,
    rules,
    separateMcsAllocation,
    mandatory,
    cybrElectives: cybrElectivesSelected,
    cybrElectivesExcess,
    cybrElectiveCount,
    mcsElectives,
    mcsElectivesExcess: mcsAllocation.excessCredits,
    freeElectiveSpace,
    total,
    homologationCourses,
    homologation,
    invalidManualRows,
    invalidCybrCourses: cybrSelection.invalidCourses,
    invalidMcsCourses: mcsSelection.invalidCourses,
    duplicates,
    internship,
  });

  const surveyCreditInputs = separateMcsAllocation ? {
    mandatory_fixed_credits: mandatoryFixed,
    graduation_credits: graduationCredits,
    cybr_elective_count: cybrElectiveCount,
    cybr_elective_credits_selected: cybrElectivesSelected,
    mcs_course_count: mcsSelection.courses.length,
    mcs_course_credits: mcsCourseElectives,
    manual_mcs_elective_credits: manualMcsElectives,
    internship_credits: internshipCredits,
    manual_free_elective_credits: manualFreeElectives,
    homologation_course_credits: homologationCourses,
  } : null;

  const externalCourses = evaluateExternalCourses(data, choiceLookup, claimed, [
    ...graduation.courses, internship.course,
  ]);
  if (externalCourses) validations.push(...externalCourses.validations);

  return {
    externalCourses,
    separateMcsAllocation,
    rules,
    ...(surveyCreditInputs
      ? { surveyCreditInputs }
      : { allocationCredits: { cybr_elective_credits_excess: cybrElectivesExcess } }),
    manualCourseTables: {
      free_electives: freeElectiveRows,
      homologation_courses: homologationRows,
      mcs_other_courses: mcsRows,
    },
    subtotals: {
      mandatoryFixed,
      graduation: graduationCredits,
      mandatory,
      cybrElectives: cybrElectivesRequired,
      cybrElectivesSelected,
      cybrElectivesRequired,
      cybrElectivesExcess,
      mcsCourseElectives,
      manualMcsElectives,
      internship: internshipCredits,
      mcsElectives,
      ...(separateMcsAllocation ? {
        mcsElectivesRequired,
        mcsElectivesExcess: mcsAllocation.excessCredits,
        internshipAllocated,
        mcsAllocatedWithoutInternship: roundCredits(mcsElectivesRequired - internshipAllocated),
      } : {}),
      manualFreeElectives,
      homologationCourses,
      homologation,
      otherFreeElectives,
      freeElectiveSpace,
      total,
    },
    selected: {
      mandatoryFixedCourses,
      graduation,
      cybrElectiveCourses: cybrSelection.courses,
      requiredCybrElectiveCourses: [...requiredCybrElectiveCourses, ...cybrSelection.duplicateCourses],
      excessCybrElectiveCourses,
      invalidCybrCourses: cybrSelection.invalidCourses,
      mcsElectiveCourses: [...mcsSelection.courses, ...mcsSelection.duplicateCourses],
      invalidMcsCourses: mcsSelection.invalidCourses,
      mcsRows,
      homologationRows,
      freeElectiveRows,
      internship,
      duplicates,
    },
    flags,
    validations,
    ...validationState(validations, { warningsAreComplete: true }),
  };
}

export const calculateEcts = calculateCybr;

// Keep SurveyJS's allocation expressions driven by the same eligible, counted
// inputs used by the sidebar, table footers and report.
export { syncSurveyCreditInputs as syncCybrCreditInputs } from "../../shared/survey-rules.js";

function resolveGraduation(choiceLookup, config, claimed, duplicates) {
  const courses = config.graduationCodes.map((code) =>
    courseFromValue(code, choiceLookup, CYBR_QUESTION_NAMES.graduation)
  );
  for (const course of courses) {
    course.counted = claimCourse(
      course,
      "Graduation courses",
      claimed,
      duplicates,
    );
  }
  return {
    valid: courses.length > 0
      && (!config.separateMcsAllocation || courses.every(course => course.counted)),
    courses,
  };
}

function resolveInternship(data, choiceLookup, config) {
  const selected = isTrue(data.internship);
  const code = config.internshipCodes[0] ?? "";
  const course = selected && code
    ? courseFromValue(code, choiceLookup, CYBR_QUESTION_NAMES.internship)
    : null;
  return {
    selected,
    course,
    code: course?.code ?? "",
    displayCode: course?.displayCode ?? "",
    title: course?.title ?? "",
    credits: course?.credits ?? 0,
    supervisor: data.internship_supervisor ?? "",
    counted: false,
    exclusionReason: "",
  };
}
