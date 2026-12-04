import { programmeAcademicYear } from "../../shared/form-metadata.js";
import {
  graduationClusterDetails,
  visibleReportValidations,
} from "../../shared/summary-rendering.js";
import {
  allocationGroup,
  allocationSection,
  courseSection,
  courseTable,
  externalCourseSection,
  generalInformationSection,
  homologationGroup,
  internshipGroup,
  legacyHomologationDetails,
  notesSection,
  reportDocument,
  reviewSections,
} from "../../shared/reporting/content.js";

export const SUBTOTAL_ROWS = [
  ["core", "Core/core electives"],
  ["specializationMajor", "Specialization electives major"],
  ["specializationMinor", "Specialization electives minor"],
  ["specializationTotal", "Specialization total"],
  ["seminar", "Seminar"],
  ["freeRows", "Free elective rows"],
  ["homologation", "Homologation"],
  ["internship", "Internship"],
  ["freeSpace", "Free elective space total"],
  ["graduation", "Graduation project"],
  ["total", "Total credits"],
];

export const CREDIT_SUBTOTALS = [
  ["core", "Core courses and core elective"],
  ["specializationTotal", "Specialization electives", [
    ["specializationMajor", "Major electives"],
    ["specializationMinor", "Minor electives"],
    ["unclassifiedSpecialization", "Electives awaiting classification"],
  ]],
  ["freeSpace", "Free-elective space", [
    ["freeRows", "Free electives"],
    ["homologation", "Homologation"],
    ["internship", "Internship"],
  ]],
  ["seminar", "Seminar"],
  ["graduation", "Graduation project"],
];

export function creditSubtotals({ subtotals }) {
  return {
    ...subtotals,
    unclassifiedSpecialization: subtotals.specializationTotal
      - subtotals.specializationMajor - subtotals.specializationMinor,
  };
}

export function validationsInFormOrder(validations) {
  const seminar = validations.find(item => item.label === "Seminar");
  if (!seminar || !validations.some(item => item.label === "Free elective space")) return validations;
  return validations.flatMap(item => {
    if (item === seminar) return [];
    return item.label === "Free elective space" ? [item, seminar] : [item];
  });
}

function reportNotes(data, lookup, homologationNotes) {
  return [
    ["Changes to previous program", data.changes],
    ...(lookup.getQuestion("core_deselected")
      ? [["Core course explanation", data.core_deselected]] : []),
    ...homologationNotes,
    ["Seminar mismatch explanation", data.mismatch],
    ["Additional notes for the Examination Committee", data.committee_notes],
  ].filter(([, value]) => value !== undefined && value !== null && value !== "");
}

export function classificationMessage(state) {
  if (state === "automatic") return "Majors detected automatically.";
  if (state === "selected") return "Majors selected by the student.";
  if (state === "choice_required") return "Major selection required.";
  return "Major requirements incomplete.";
}

export const trajectoryRoleLabels = {
  major: "Major",
  minor: "Minor",
  major_candidate: "Major candidate",
};

const trajectoryRoleOrder = { major: 0, major_candidate: 1, minor: 2 };

export function buildDsaiReport(report, data, lookup, labels = {}) {
  const { selected, externalCourses, subtotals, rules } = report;
  const year = labels.year ?? (programmeAcademicYear(lookup) || "2025-2026");
  const current = year === "2026-2027";
  const projectCourses = new Set(selected.projectCourses);
  const courseRows = (courses, category) => courses.filter(Boolean)
    .map((course) => ({ course, category, project: projectCourses.has(course) }));
  const homologation = legacyHomologationDetails(data, lookup, {
    choiceName: "unassigned_homologation",
    motivationName: "unassigned_motivation",
    choiceLabel: "Self-chosen homologation included",
    motivationLabel: "Self-chosen homologation motivation",
  });
  const completion = courseSection("Seminar and graduation project", subtotals.seminar + subtotals.graduation, [
    ...courseRows([selected.seminar], "Seminar"),
    ...courseRows(selected.graduationCourses, "Graduation project"),
  ], { categoryLabel: "Component", combineCode: !current,
    requirement: current ? rules.seminarCredits + rules.graduationCredits : undefined });
  const validations = visibleReportValidations(report, current || Boolean(report.surveyCreditInputs));

  return reportDocument({ ...labels, year }, "Form 1: DS&AI Program of Examinations", [
      generalInformationSection(data, graduationClusterDetails(data, lookup)),
      courseSection("Core and Core Electives", subtotals.core, [
        ...courseRows(selected.coreCourses, "Mandatory core"),
        ...courseRows([selected.coreElectiveCourse], "Core elective"),
      ], { categoryLabel: "Category", combineCode: !current, requirement: current ? rules.coreCredits : undefined }),
      { heading: "Specialization Electives", credits: subtotals.specializationTotal,
        requirement: current ? rules.specializationMinimumCredits : undefined, blocks: [
        { type: "text", label: "Trajectory classification", text: classificationMessage(selected.majorClassificationState) },
        {
          type: "groupedCourses",
          groups: [...selected.trajectoryClassifications]
            .sort((a, b) => (trajectoryRoleOrder[a.role] ?? 3) - (trajectoryRoleOrder[b.role] ?? 3))
            .map((trajectory) => courseTable(courseRows(trajectory.courses), {
              category: trajectoryRoleLabels[trajectory.role] ?? "Unclassified",
              label: trajectory.label,
              credits: trajectory.credits,
              combineCode: !current,
            })),
        },
      ] },
      current ? null : completion,
      allocationSection("Free Electives and Homologation", subtotals.freeSpace, [
        allocationGroup("Free electives", subtotals.freeRows, selected.freeRows, { heading: "Free electives", combineCode: !current }),
        homologationGroup(subtotals.homologation, [...selected.homologationCourses, ...selected.homologationRows],
          data, { legacyRows: homologation.rows, combineCode: !current }),
        internshipGroup(subtotals.internship, selected.internship),
      ], [], { requirement: current ? rules.freeElectiveSpaceCredits : undefined }),
      current ? completion : null,
      externalCourseSection(externalCourses, data),
      notesSection("Motivations and Notes", reportNotes(data, lookup, homologation.notes)),
      ...reviewSections(creditSubtotals(report), current ? CREDIT_SUBTOTALS : SUBTOTAL_ROWS,
        current ? validationsInFormOrder(validations) : validations,
        { hierarchical: current, validationHeading: "Validation Results", internshipSelected: current && selected.internship.selected }),
  ]);
}
