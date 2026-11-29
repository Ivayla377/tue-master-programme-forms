// Uses the same course claims as the credit calculators, including duplicate exclusions.
import { isTrue } from "./credit-utils.js";
import { defaultQuestionValue } from "./course-catalog.js";

export const EXTERNAL_COURSES_QUESTION = "external_courses";
export const EXTERNAL_DECLARATIONS = "external_course_declarations";
export const COURSE_REFERENCE = "course_ref";
export const EXTERNAL_REVIEW_REASON = "external-course";
export const SUPPORTING_FIELDS = ["institution", "description_url", "motivation", "non_overlap"];

const validationLabel = "External course information";

export function evaluateExternalCourses(data, lookup, claimed, excluded = []) {
  if (!lookup.getQuestion(EXTERNAL_DECLARATIONS)) return undefined;

  const excludedItems = new Set(excluded);
  const internshipCodes = new Set(lookup.getCodes("internship_course_display").map(claimed.identity));
  const requiredInstitutions = new Map(lookup.getChoices("external_course_metadata")
    .map(({ code }) => [
      claimed.identity(code),
      defaultQuestionValue(lookup, `external_course_institution_${code}`),
    ]));
  const options = new Map();
  for (const [identity, { item, reportRow }] of claimed.courses) {
    const title = trimmed(item.title);
    if (excludedItems.has(item) || internshipCodes.has(identity) || !title || !Number.isFinite(item.credits)) continue;
    // The course can move between categories. A different title under the same code needs fresh evidence.
    const ref = JSON.stringify([identity, title.normalize().replace(/\s+/g, " ")]);
    const code = reportRow?.displayCode ?? item.displayCode;
    options.set(ref, {
      ref, code, title, label: `${code} ${title}`,
      institution: requiredInstitutions.get(identity),
      reportCourse: reportRow ?? item,
    });
  }

  const required = [...options.values()].filter(({ institution }) => institution);
  const answeredYes = isTrue(data[EXTERNAL_COURSES_QUESTION]);
  const active = answeredYes || required.length > 0;
  const rows = active && Array.isArray(data[EXTERNAL_DECLARATIONS])
    ? data[EXTERNAL_DECLARATIONS] : [];
  const answerError = required.length && !answeredYes
    ? `Select Yes to declare ${required.map(({ code }) => code).join(", ")}.` : "";
  const missing = required.filter(({ ref }) => !rows.some((row) => row?.[COURSE_REFERENCE] === ref));
  const panelError = missing.length
    ? `Add the required declaration for ${missing.map(({ code }) => code).join(", ")}.`
    : active && rows.length === 0 ? "Add at least one external course." : "";

  const seen = new Set();
  const declarations = [];
  const validations = [];
  if (answerError || panelError) {
    validations.push({
      label: validationLabel,
      status: "error",
      detail: answerError || panelError,
      ...(!answerError && !missing.length ? { showInSidebar: false } : {}),
    });
  }
  const rowErrors = rows.map((row, index) => {
    const ref = row?.[COURSE_REFERENCE];
    const course = options.get(ref);
    const errors = {};
    if (ref && !course) errors[COURSE_REFERENCE] =
      "This course is no longer in your study program. Restore it on the course page or remove this declaration.";
    else if (ref && seen.has(ref)) errors[COURSE_REFERENCE] = "This course already has an external-course declaration.";
    if (ref) seen.add(ref);

    const [institution, url, motivation, nonOverlap] = SUPPORTING_FIELDS.map((field) => trimmed(row?.[field]));
    for (const field of SUPPORTING_FIELDS) {
      if (row?.[field] != null && typeof row[field] !== "string") {
        errors[field] = "Enter text in this field.";
      }
    }
    if (url && !isHttpUrl(url)) errors.description_url = "Enter a valid HTTP or HTTPS URL.";
    if (course?.institution && institution !== course.institution) {
      errors.institution = `The institution for ${course.code} is ${course.institution}.`;
    }

    const error = Object.values(errors)[0];
    if (error || !ref || !institution || !url || !motivation || !nonOverlap) {
      const label = course?.label ?? (ref ? externalCourseReferenceLabel(ref) : "");
      const detail = error ?? (!ref
        ? "Select a course from your study program."
        : "Complete the required declaration fields.");
      validations.push({
        label: validationLabel, status: "error",
        detail: `External course ${index + 1}${label ? ` (${label})` : ""}. ${detail}`,
        ...(!error ? { showInSidebar: false } : {}),
      });
    } else if (answeredYes) {
      declarations.push({ code: course.code, title: course.title, institution, url, motivation, nonOverlap });
      course.reportCourse.reviewReasons = [EXTERNAL_REVIEW_REASON];
    }
    return errors;
  });

  if (declarations.length) {
    validations.push({
      label: "External course academic review", status: "warning",
      detail: "The Examination Committee reviews the level and potential overlap of declared external courses.",
    });
  }
  return { active, options, required, answerError, panelError, rowErrors, declarations, validations };
}

export function externalCourseReferenceLabel(ref) {
  try {
    const value = JSON.parse(ref);
    if (Array.isArray(value) && value.length === 2) {
      const [code, title] = value;
      if (typeof code === "string" && typeof title === "string") return `${code.toUpperCase()} ${title}`;
    }
  } catch {
    // A malformed saved reference has no recognizable course label.
  }
  return "Unavailable course";
}

export function hasExternalCourseDetails(row) {
  return SUPPORTING_FIELDS.some((field) => trimmed(row?.[field]));
}

function isHttpUrl(value) {
  if (!/^https?:\/\/[^/\\\s]/i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}

function trimmed(value) {
  return typeof value === "string" ? value.trim() : "";
}
