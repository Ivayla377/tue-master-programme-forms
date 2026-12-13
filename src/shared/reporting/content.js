// Report content uses sections of typed blocks. Values are plain text or links.
// Blocks: details, courses, grouped courses, credit allocation, subtotals, validations, text, signature.
import { formatCredits } from "../credit-utils.js";
import { duplicateCourseDetail } from "../course-selection.js";
import {
  booleanValue,
  coalesceNonBlank,
  courseReviewCell,
  courseReviewLegend,
  creditSubtotalEntries,
  displayText,
  escapeRegExp,
  externalCourseDetails,
  externalCourseEmptyMessage,
  formatCurrentDate,
  formatMonthYear,
  hasText,
  parseCreditValue,
  reportValidationContent,
} from "../summary-rendering.js";

export const ACADEMIC_REVIEW_STATEMENT =
  "Academic suitability and final approval remain subject to review.";

export function reportDocument(labels, fallbackTitle, sections) {
  return {
    title: labels.summaryTitle ?? fallbackTitle,
    subtitle: labels.year ? `Academic year ${labels.year}` : fallbackTitle,
    programme: labels.pageTitle ?? fallbackTitle,
    academicYear: labels.year,
    generatedOn: formatCurrentDate(),
    sections: sections.filter(Boolean),
  };
}

export function generalInformationSection(data, extra = [], before = []) {
  const { name, id, enrollment } = data.personal_info ?? {};
  return { heading: "General Information", blocks: [...before, { type: "details", student: true, rows: [
    ["Full name", name], ["Student ID", id], ["Month and year of enrollment", formatMonthYear(enrollment)],
    ...extra,
    ["Updates a previously approved program", yesNo(data.previous)],
  ] }] };
}

export function yesNo(value) {
  const state = booleanValue(value);
  if (state === true) return "Yes";
  if (state === false) return "No";
  return hasText(value) ? displayText(value) : "Not answered";
}

export function courseCode(course) {
  return String(coalesceNonBlank(course.displayCode, course.value, course.code, course.normalizedCode) ?? "")
    .trim().toUpperCase();
}

export function courseTitle(course, fallback = "") {
  if (hasText(course.title)) return displayText(course.title);
  const label = String(course.label ?? "").replace(/\s*\((?:\d+(?:[.,]\d+)?)\s*ECTS\)\s*$/i, "").trim();
  const code = courseCode(course);
  return (code ? label.replace(new RegExp(`^${escapeRegExp(code)}\\s*[-:]?\\s*`, "i"), "") : label) || fallback;
}

export function courseEntries(courses, category) {
  return courses.filter(Boolean).map((course) => ({ course, category }));
}

export function courseTable(courses, options = {}) {
  const rows = courses.map(({ course, category, project }) => {
    const exclusion = course.duplicate ? "Not counted (duplicate)"
      : course.counted === false || course.validCredits === false ? "Not counted" : "";
    const title = courseTitle(course);
    const rawCredits = coalesceNonBlank(course.credits, course.rawCredits);
    const parsedCredits = parseCreditValue(rawCredits);
    return {
      category,
      code: courseReviewCell(course, courseCode(course)),
      title: project ? `${title} (Project course)` : title,
      credits: exclusion || (parsedCredits === null
        ? displayText(rawCredits) || "Not reported" : formatCredits(parsedCredits)),
      excluded: Boolean(exclusion),
    };
  });
  return {
    type: "courses",
    ...options,
    rows,
    legend: courseReviewLegend(rows.flatMap(({ code }) => code?.reviewReasons ?? [])),
  };
}

export function courseSection(heading, credits, courses, {
  before = [], requirement, selectedCredits, excessCredits, ...options
} = {}) {
  return { heading, credits, requirement, selectedCredits, excessCredits, blocks: [...before, courseTable(courses, options)] };
}

export function allocationGroup(label, credits, courses = [], options = {}) {
  const { details, heading, omitWhenEmpty, ...tableOptions } = options;
  if (omitWhenEmpty && !(credits > 0 || courses.length)) return null;
  return {
    label, credits, details,
    courses: courses.length || heading
      ? courseTable(courseEntries(courses), { heading: heading ?? (details?.heading ? undefined : label), ...tableOptions })
      : null,
  };
}

export function allocationSection(heading, credits, groups, before = [], subtotal = {}) {
  return { heading, credits, ...subtotal, blocks: [...before, { type: "creditAllocation", groups: groups.filter(Boolean) }] };
}

export function excessCreditNote(category, credits) {
  return credits > 0 ? [{
    type: "text",
    label: "Note",
    text: `Additional ${category} contribute ${formatCredits(credits, "credits")} to the free-elective space.`,
  }] : [];
}

export function allocationDetails({ details, courses }) {
  if (!details) return [];
  const answer = details.inclusion?.[1];
  const showInclusion = answer === "Not answered" || (answer === "Yes" && !courses?.rows.length);
  return showInclusion ? [details.inclusion, ...details.rows] : details.rows;
}

// Archived definitions can still describe their original self-chosen answers.
export function legacyHomologationDetails(data, lookup, {
  choiceName = "self_chosen_homologation",
  motivationName = "homologation_motivation",
  choiceLabel,
  motivationLabel,
} = {}) {
  const choice = lookup?.getQuestion?.(choiceName);
  if (!choice || booleanValue(data.homologation) !== true) return { rows: [], notes: [], selected: false };
  const selected = booleanValue(data[choiceName]) === true;
  const motivation = selected ? lookup.getQuestion(motivationName) : null;
  return {
    rows: [[choiceLabel ?? choice.title, yesNo(data[choiceName])]],
    notes: motivation ? [[motivationLabel ?? motivation.title, data[motivationName]]] : [],
    selected,
  };
}

export function homologationGroup(credits, courses, data, { legacyRows = [], ...options } = {}) {
  return allocationGroup("Homologation", credits, courses, {
    heading: "Homologation courses",
    emptyText: "No homologation courses selected.",
    ...options,
    details: {
      inclusion: ["Homologation included", yesNo(data.homologation)],
      rows: legacyRows,
    },
  });
}

export function internshipGroup(credits, internship, { supervisorLabel = "Supervisor", component } = {}) {
  const included = yesNo(internship.selected);
  return allocationGroup("Internship", credits, internship.course ? [internship.course] : [], {
    details: {
      heading: "Internship",
      inclusion: ["Included", included],
      rows: included === "Yes" ? [
        [supervisorLabel, internship.supervisor],
        ...(component ? [["Counts toward", component]] : []),
      ] : [],
    },
  });
}

export function subtotalBlock(subtotals, rows, hierarchical = true) {
  const entries = rows.some(([key]) => key === "total") ? rows : [...rows, ["total", "Overall program total"]];
  return {
    type: "subtotals",
    hierarchical,
    rows: creditSubtotalEntries(subtotals, entries, hierarchical, true),
  };
}

export function validationBlock(validations) {
  return { type: "validations", items: validations.map(reportValidationContent) };
}

export const validationLabels = { success: "Passed", warning: "Check", error: "Review needed" };

export function externalCourseSection(external, data = {}, {
  institutionLabel = "External institution(s)", evidence, detailsActive,
} = {}) {
  const linksLabel = "Course-description links";
  if (!external) return {
    heading: "External university courses",
    blocks: [{ type: "details", linksLabel, rows: [
      ["External university courses declared", yesNo(data.external_courses)],
      ...(evidence ? [[evidence, "Yes"]] : []),
      ...((detailsActive ?? booleanValue(data.external_courses) === true) ? [
        [institutionLabel, data.external_course_institutions],
        [linksLabel, data.external_course_links],
        ["Motivation for selection", data.external_course_motivation],
        ["Explanation of non-overlap", data.external_course_overlap],
      ] : []),
    ] }],
  };
  const { active, declarations } = external;
  return {
    heading: "External university courses",
    blocks: declarations.length ? declarations.map((course) => ({
      type: "details",
      declaration: true,
      heading: `${course.code} ${course.title}`,
      rows: externalCourseDetails(course).map(([label, value, link]) => [
        label, link ? { text: value, href: value } : value,
      ]),
    })) : [{ type: "text", text: externalCourseEmptyMessage(active), muted: true }],
  };
}

export function notesSection(heading, notes, emptyText = "No additional notes entered.") {
  const blocks = notes.filter(([, value]) => hasText(value)).map(([heading, text]) => ({ type: "text", heading, text }));
  return { heading, blocks: blocks.length ? blocks : [{ type: "text", text: emptyText, muted: true }] };
}

export function duplicateSection(duplicates) {
  return duplicates.length ? { heading: "Duplicate selections excluded from counting", blocks: [{
    type: "details", rows: duplicates.map((item) => [courseCode(item), duplicateCourseDetail(item)]),
  }] } : null;
}

export function reviewSections(subtotals, rows, validations, {
  hierarchical = true, validationHeading = "Validation results", internshipSelected = false,
} = {}) {
  const items = [...validations];
  if (booleanValue(internshipSelected) === true) {
    const freeSpaceIndex = items.findIndex(({ label }) => /^Free[- ]elective space$/i.test(label));
    items.splice(freeSpaceIndex < 0 ? items.length : freeSpaceIndex + 1, 0, {
      label: "Internship", status: "warning", detail: "Examination Committee review required.",
    });
  }
  return [
    { heading: "Credits subtotals", blocks: [subtotalBlock(subtotals, rows, hierarchical)] },
    { heading: validationHeading, blocks: [validationBlock(items)] },
    { blocks: [{
      type: "signature", heading: "Examination Committee approval", statement: ACADEMIC_REVIEW_STATEMENT,
      instruction: "To be completed by the Examination Committee only.",
      signatureLabel: "Signature", dateLabel: "Date",
    }] },
  ];
}

export const courseColumnLabels = ["Course code", "Course name", "ECTS"];
export const courseCreditColumnLabels = [...courseColumnLabels.slice(0, -1), "Credits"];
