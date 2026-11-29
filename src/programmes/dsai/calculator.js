// Calculates normalized DS&AI selections, credit totals, and validation inputs.
import {
  courseFromValue,
  defaultCourseCodes,
  normalizeCourseCode,
  selectedCodes,
  selectedValues,
} from "../../shared/course-catalog.js";
import {
  claimCourse,
  claimListedCourses,
  claimManualCourseRows,
  createCourseClaims,
  finalizeCourseClaims,
  normalizeManualCourseRows,
  sumCountedCourses,
  sumCountedRows,
  sumCourses,
} from "../../shared/course-selection.js";
import { isTrue } from "../../shared/credit-utils.js";
import { evaluateExternalCourses } from "../../shared/external-courses.js";
import { programmeAcademicYear } from "../../shared/form-metadata.js";
import { readNumericValue } from "../../shared/survey-rules.js";
import { validationState } from "../../shared/validation-utils.js";
import {
  CORE_MANDATORY_CODES,
  PROJECT_COURSE_CODES,
  QUESTION_NAMES,
  TRAJECTORIES,
  createChoiceLookup,
  resolveDsaiRules,
} from "./form-config.js";
import {
  buildDsaiValidations,
  classifyTrajectories,
  getBlockedSpecializationByField,
} from "./rules.js";

export {
  CORE_MANDATORY_CODES,
  DEFAULT_CREDITS,
  DSAI_SURVEY_SOURCE,
  PROJECT_COURSE_CODES,
  TRAJECTORIES,
  createChoiceLookup,
} from "./form-config.js";

export function calculateEcts(
  data = {},
  choiceLookup = createChoiceLookup(),
) {
  const rules = resolveDsaiRules(data, choiceLookup);
  const unlistedCourses = [];

  function readCourse(questionName) {
    return (value) => {
      const course = courseFromValue(
        value,
        choiceLookup,
        questionName,
        rules.standardCourseCredits,
      );
      if (!choiceLookup.getChoice(questionName, value)) unlistedCourses.push(course);
      return course;
    };
  }

  const context = { data, choiceLookup, rules, readCourse };
  const core = buildCore(context);

  const specialization = buildSpecialization(context);

  const seminar = buildSeminar(context);

  const internship = buildInternship(context);

  const graduation = buildGraduation(context);

  const freeElectives = buildFreeElectives(context);
  const claimed = createCourseClaims(choiceLookup);
  const duplicates = [];
  const claim = (courses, section) => {
    for (const course of courses.filter(Boolean)) {
      claimCourse(course, section, claimed, duplicates);
    }
  };
  claim(core.courses, "Mandatory courses");
  claim(graduation.courses, "Graduation courses");
  claim([core.elective], "Core elective");
  claim([seminar.course], "Seminar");
  claim([internship.course], "Internship");
  for (const trajectory of specialization.trajectories) {
    claim(trajectory.courses, trajectory.label);
  }
  const homologation = buildHomologation(context, claimed, duplicates);
  freeElectives.rows = claimManualCourseRows(
    freeElectives.rows, "Free electives", claimed, duplicates,
  );
  finalizeCourseClaims(claimed, duplicates);

  // SurveyJS expressions sum entered values. Reconcile every dependent subtotal
  // when exclusions exist, so a duplicate cannot satisfy another requirement.
  if (duplicates.length > 0) {
    core.credits = sumCountedCourses([...core.courses, ...(core.elective ? [core.elective] : [])]);
    graduation.credits = sumCountedCourses(graduation.courses);
    seminar.credits = seminar.course?.counted ? seminar.course.credits : 0;
    internship.credits = internship.course?.counted ? internship.course.credits : 0;
    homologation.credits = sumCountedCourses(homologation.courses)
      + sumCountedRows(homologation.rows);
    freeElectives.credits = sumCountedRows(freeElectives.rows);
    for (const trajectory of specialization.trajectories) {
      trajectory.credits = sumCountedCourses(trajectory.courses);
      trajectory.count = trajectory.courses.filter((course) => course.counted).length;
    }
    specialization.credits = sumCountedCourses(specialization.courses);
    const classification = classifyTrajectories(
      specialization.trajectories,
      selectedValues(data[QUESTION_NAMES.majorTrajectories]),
      rules,
    );
    Object.assign(specialization, {
      majorCandidates: classification.majorCandidates,
      majorTrajectories: classification.majorTrajectories,
      minorTrajectories: classification.minorTrajectories,
      trajectoryClassifications: classification.trajectoryClassifications,
      majorClassificationState: classification.state,
      majorCredits: sumCourses(classification.majorTrajectories),
      minorCredits: sumCourses(classification.minorTrajectories),
    });
  }
  if (homologation.isPredefined) freeElectives.credits = sumCountedRows(freeElectives.rows);
  const subtotal = (name, fallback) => duplicates.length > 0 || homologation.isPredefined
    ? fallback : readNumericValue(data, name, fallback);
  const freeSpaceFallback =
    freeElectives.credits + homologation.credits + internship.credits;
  const freeSpaceTotal = subtotal(
    "credits_free_space",
    freeSpaceFallback,
  );
  const totalFallback = sumCourses([
    core,
    specialization,
    seminar,
    { credits: freeSpaceTotal },
    graduation,
  ]);
  const totalCredits = choiceLookup.getQuestion(QUESTION_NAMES.core)?.readOnly
    ? totalFallback
    : subtotal("credits_total", totalFallback);
  const projectCourses = findProjectCourses(
    core,
    specialization,
    choiceLookup,
  );

  const validations = buildDsaiValidations({
    current: programmeAcademicYear(choiceLookup) === "2026-2027",
    duplicates,
    rules,
    coreTotal: core.credits,
    specializationTotal: specialization.credits,
    specializationCount: specialization.courses.filter((course) => course.counted).length,
    specializationMajor: specialization.majorCredits,
    specializationMinor: specialization.minorCredits,
    majorCandidates: specialization.majorCandidates,
    majorTrajectories: specialization.majorTrajectories,
    minorTrajectories: specialization.minorTrajectories,
    majorClassificationState: specialization.majorClassificationState,
    seminarCredits: seminar.credits,
    seminarCourse: seminar.course,
    freeRowsCredits: freeElectives.credits,
    freeSpaceTotal,
    homologationCredits: homologation.credits,
    invalidHomologationCourses: homologation.invalidCourses,
    missingHomologationSelection: homologation.isPredefined
      && isTrue(data.homologation) && homologation.courses.length === 0,
    invalidHomologationRows: homologation.rows.filter((row) => !row.validCredits),
    internshipCredits: internship.credits,
    graduationCredits: graduation.credits,
    totalCredits,
    projectCourses,
    invalidFreeRows: freeElectives.invalidRows,
  });
  const externalCourses = evaluateExternalCourses(data, choiceLookup, claimed, [
    ...unlistedCourses, ...graduation.courses, internship.course,
  ]);
  if (externalCourses) validations.push(...externalCourses.validations);

  return {
    rules,
    externalCourses,
    ...(homologation.isPredefined ? { surveyCreditInputs: {
      credits_homologation: homologation.credits,
      credits_free_rows: freeElectives.credits,
      credits_free_space: freeSpaceTotal,
      credits_total: totalCredits,
    } } : {}),
    manualCourseTables: {
      free_electives: freeElectives.rows,
      ...(homologation.isManual ? { homologation_courses: homologation.rows } : {}),
    },
    subtotals: {
      core: core.credits,
      specializationMajor: specialization.majorCredits,
      specializationMinor: specialization.minorCredits,
      specializationTotal: specialization.credits,
      seminar: seminar.credits,
      freeRows: freeElectives.credits,
      homologation: homologation.credits,
      internship: internship.credits,
      freeSpace: freeSpaceTotal,
      graduation: graduation.credits,
      total: totalCredits,
    },
    selected: {
      coreCourses: core.courses,
      coreElectiveCourse: core.elective,
      trajectories: specialization.trajectories,
      majorCandidates: specialization.majorCandidates,
      majorTrajectories: specialization.majorTrajectories,
      minorTrajectories: specialization.minorTrajectories,
      trajectoryClassifications: specialization.trajectoryClassifications,
      majorClassificationState: specialization.majorClassificationState,
      seminar: seminar.course,
      freeRows: freeElectives.rows,
      homologationCourses: homologation.courses,
      homologationRows: homologation.rows,
      internship,
      graduationCourses: graduation.courses,
      projectCourses,
      duplicates,
    },
    validations,
    ...validationState(validations),
  };
}

function buildCore({ data, choiceLookup, readCourse }) {
  const fixed = choiceLookup.getQuestion(QUESTION_NAMES.core)?.readOnly;
  const codes = fixed
    ? choiceLookup.getDefaultCodes(QUESTION_NAMES.core).map(normalizeCourseCode)
    : selectedOrDefaultCodes(data, choiceLookup, QUESTION_NAMES.core, CORE_MANDATORY_CODES);
  const courses = codes.map(readCourse(QUESTION_NAMES.core));
  const electiveCode = normalizeCourseCode(
    data[QUESTION_NAMES.coreElective],
  );
  const elective = electiveCode
    ? readCourse(QUESTION_NAMES.coreElective)(electiveCode)
    : null;

  const listedCredits = sumCourses(courses) + (elective?.credits ?? 0);
  const credits = fixed ? listedCredits : readNumericValue(data, "credits_core", listedCredits);

  return {
    courses,
    elective,
    credits,
  };
}

function buildSpecialization({ data, rules, readCourse, choiceLookup }) {
  const trajectories = (choiceLookup.dsaiConfig?.trajectories ?? TRAJECTORIES).map((trajectory) => {
    const courses = selectedCodes(data, trajectory.name)
      .map(readCourse(trajectory.name));
    const credits = readNumericValue(
      data,
      "credits_" + trajectory.name + "_electives",
      sumCourses(courses),
    );
    return {
      ...trajectory,
      courses,
      credits,
      count: courses.length,
    };
  });
  const courses = trajectories.flatMap(
    (trajectory) => trajectory.courses,
  );
  const credits = readNumericValue(
    data,
    "credits_specialization",
    sumCourses(courses),
  );
  const classification = classifyTrajectories(
    trajectories,
    selectedValues(data[QUESTION_NAMES.majorTrajectories]),
    rules,
  );

  return {
    courses,
    trajectories,
    majorCandidates: classification.majorCandidates,
    majorTrajectories: classification.majorTrajectories,
    minorTrajectories: classification.minorTrajectories,
    trajectoryClassifications: classification.trajectoryClassifications,
    majorClassificationState: classification.state,
    credits,
    majorCredits: sumCourses(classification.majorTrajectories),
    minorCredits: sumCourses(classification.minorTrajectories),
  };
}

function buildSeminar({ data, readCourse }) {
  const value = data[QUESTION_NAMES.seminar];
  const course = value
    ? readCourse(QUESTION_NAMES.seminar)(value)
    : null;
  return {
    course,
    credits: readNumericValue(
      data,
      "credits_seminar",
      course?.credits ?? 0,
    ),
  };
}

function buildHomologation({ data, readCourse, choiceLookup, rules }, claimed, duplicates) {
  const included = isTrue(data.homologation);
  const questionName = QUESTION_NAMES.homologation;
  const question = choiceLookup.getQuestion(questionName);
  const isPredefined = question?.type === "tagbox" && rules.homologationMaximumCredits !== undefined;
  if (isPredefined) {
    const { courses, duplicateCourses, invalidCourses } = claimListedCourses({
      values: included ? data[questionName] : [],
      questionName,
      component: "Homologation",
      choiceLookup,
      claimed,
      duplicates,
      invalidReason: "Not on the homologation course list.",
    });
    return {
      courses: [...courses, ...duplicateCourses, ...invalidCourses],
      rows: [],
      invalidCourses,
      isPredefined,
      credits: sumCourses(courses),
    };
  }
  const isManual = question?.type === "matrixdynamic";
  const rows = included && isManual
    ? normalizeManualCourseRows(data[questionName])
    : [];
  const courses = included && !isManual
    ? selectedValues(data[questionName]).map(readCourse(questionName))
    : [];
  for (const course of courses) claimCourse(course, "Homologation", claimed, duplicates);
  return {
    courses,
    rows: claimManualCourseRows(rows, "Homologation", claimed, duplicates),
    invalidCourses: [],
    isManual,
    credits: readNumericValue(
      data,
      "credits_homologation",
      sumCourses(courses) + sumCourses(rows),
    ),
  };
}

function buildInternship({ data, choiceLookup, readCourse }) {
  const selected = isTrue(data.internship);
  const code = defaultCourseCodes(
    choiceLookup,
    QUESTION_NAMES.internshipMetadata,
    [],
  )[0];
  const course = selected && code
    ? readCourse(QUESTION_NAMES.internshipMetadata)(code)
    : null;

  return {
    selected,
    supervisor: data.internship_supervisor ?? "",
    credits: readNumericValue(
      data,
      "credits_internship",
      course?.credits ?? 0,
    ),
    course,
  };
}

function buildGraduation({ data, choiceLookup, readCourse }) {
  const courses = selectedOrDefaultCodes(
    data,
    choiceLookup,
    QUESTION_NAMES.graduation,
  ).map(readCourse(QUESTION_NAMES.graduation));
  return {
    courses,
    credits: readNumericValue(
      data,
      "credits_graduation",
      sumCourses(courses),
    ),
  };
}

function buildFreeElectives({ data }) {
  const rows = normalizeManualCourseRows(data.free_electives, {
    invalidReason: "Incomplete row or invalid credit value.",
  });
  return {
    rows,
    invalidRows: rows.filter((row) => !row.validCredits),
    credits: readNumericValue(
      data,
      "credits_free_rows",
      sumCourses(rows),
    ),
  };
}

function findProjectCourses(core, specialization, choiceLookup) {
  const projectCodes = choiceLookup.dsaiConfig?.projectCodes ?? PROJECT_COURSE_CODES;
  return [
    ...core.courses,
    ...(core.elective ? [core.elective] : []),
    ...specialization.courses,
  ].filter((course) => course.counted !== false && projectCodes.has(course.code));
}

function selectedOrDefaultCodes(
  data,
  choiceLookup,
  questionName,
  fallback = [],
) {
  const codes = Object.hasOwn(data ?? {}, questionName)
    ? selectedCodes(data, questionName)
    : defaultCourseCodes(choiceLookup, questionName, fallback);
  return codes.map(normalizeCourseCode);
}

export function removeBlockedSpecializationSelections(
  survey,
  choiceLookup = createChoiceLookup(),
) {
  const coreElectiveCode = normalizeCourseCode(
    survey.getValue(QUESTION_NAMES.coreElective),
  );
  const blockedByField = getBlockedSpecializationByField(
    coreElectiveCode,
    choiceLookup,
    choiceLookup.dsaiConfig?.trajectories ?? TRAJECTORIES,
  );
  let changed = false;

  for (const [field, blockedCodes] of blockedByField) {
    const selected = selectedCodes(survey.data, field);
    const remaining = selected.filter(
      (code) => !blockedCodes.has(code),
    );

    if (remaining.length !== selected.length) {
      survey.setValue(field, remaining);
      changed = true;
    }
  }

  return changed;
}
