// Builds CSE report content and renders its live credit panel.
import { CSE_FOCUS_AREAS } from "./calculator.js";
import { resolveCseRules } from "./form-config.js";
import { programmeAcademicYear } from "../../shared/form-metadata.js";
import { renderEctsPanel as renderSharedEctsPanel, graduationClusterDetails, visibleReportValidations } from "../../shared/summary-rendering.js";
import {
  allocationGroup, allocationSection, courseEntries, courseSection,
  excessCreditNote, externalCourseSection, generalInformationSection, homologationGroup, internshipGroup, legacyHomologationDetails, notesSection,
  reportDocument, reviewSections,
} from "../../shared/reporting/content.js";
import { renderReportHtml } from "../../shared/reporting/render-html.js";

const PANEL_SUBTOTAL_ROWS = [
  ["foundational", "Foundational courses"],
  ["extra", "Extra courses"],
  ["specializationCourses", "Specialization courses (required)"],
  ["internship", "Internship"],
  ["specialization", "Specialization total"],
  ["manualFreeElectives", "Entered free electives"],
  ["homologation", "Homologation courses"],
  ["freeSpace", "Free elective space total"],
  ["seminar", "Seminar"],
  ["graduation", "Graduation project"],
  ["total", "Total credits"],
];

const SUMMARY_SUBTOTAL_ROWS = [
  ...PANEL_SUBTOTAL_ROWS.slice(0, 6),
  ["specializationExcess", "Additional specialization in free space"],
  ...PANEL_SUBTOTAL_ROWS.slice(6),
];

const CREDIT_SUBTOTALS = [
  ["foundational", "Foundational courses"],
  ["extra", "Extra courses"],
  ["specialization", "Specialization electives", [
    ["specializationCourses", "Specialization courses"],
    ["internship", "Internship"],
  ]],
  ["freeSpace", "Free-elective space", [
    ["specializationExcess", "Additional specialization electives"],
    ["manualFreeElectives", "Free electives"],
    ["homologation", "Homologation"],
  ]],
  ["seminar", "Seminar"],
  ["graduation", "Graduation project"],
];

export function renderCseEctsPanel(report, labels = {}) {
  const current = labels.year === "2026-2027" || Boolean(report.surveyCreditInputs);
  const panel = { ...report, validations: visibleReportValidations(report, current) };
  if (labels.year === "2026-2027") {
    return renderSharedEctsPanel(panel, CREDIT_SUBTOTALS, { hierarchical: true });
  }
  return renderSharedEctsPanel(panel, PANEL_SUBTOTAL_ROWS);
}

export function renderCseSummary(report, data, lookup, labels) {
  return renderReportHtml(buildCseReport(report, data, lookup, labels));
}

export function buildCseReport(report, data, lookup, labels = {}) {
  const year = labels.year ?? programmeAcademicYear(lookup);
  const current = year === "2026-2027" || Boolean(report.surveyCreditInputs);
  const homologation = legacyHomologationDetails(data, lookup);
  const { selected, subtotals: credits } = report;
  const rules = resolveCseRules(data, lookup?.cseConfig);
  const foundation = (lookup?.cseConfig?.focusAreas ?? CSE_FOCUS_AREAS).flatMap((area) =>
    courseEntries([selected.foundationAssignment.get(area.value)], area.label));
  const subtotalRows = year === "2026-2027" ? CREDIT_SUBTOTALS
    : SUMMARY_SUBTOTAL_ROWS.filter(([key]) => key !== "specializationExcess" || credits.specializationExcess > 0);

  return reportDocument({ ...labels, year }, "Form 1: CSE Program of Examinations", [
    generalInformationSection(data, graduationClusterDetails(data, lookup)),
    courseSection("Foundational courses", credits.foundational, foundation, {
      categoryLabel: "Area", wideCategory: true,
      requirement: current ? rules.foundationalCourseCount * rules.standardCourseCredits : undefined,
    }),
    courseSection("Focus area and extra courses", credits.extra, courseEntries(selected.extraCourses), {
      requirement: current ? rules.extraCourseCount * rules.standardCourseCredits : undefined,
      before: [{ type: "text", label: current ? "Chosen focus area" : "Selected focus area", text: focusLabel(selected.extraFocus, lookup) }],
    }),
    allocationSection("Specialization electives and internship", credits.specialization, [
      allocationGroup(current ? "Selected specialization electives" : "Specialization electives",
        current ? credits.specializationCoursesSelected : credits.specializationCourses, selected.specializationCourses, {
        heading: "Specialization electives",
      }),
      internshipGroup(credits.internship, selected.internship),
    ], [], current ? {
      requirement: rules.specializationTarget,
      selectedCredits: credits.specialization + credits.specializationExcess,
      excessCredits: credits.specializationExcess,
    } : {}),
    allocationSection("Free electives and homologation", credits.freeSpace, [
      allocationGroup("Additional specialization electives", credits.specializationExcess, selected.excessSpecializationCourses, {
        omitWhenEmpty: year === "2026-2027",
      }),
      allocationGroup("Free electives", credits.manualFreeElectives, selected.freeRows, { heading: "Free electives" }),
      homologationGroup(credits.homologation, selected.homologationRows, data, { legacyRows: homologation.rows }),
    ], current ? excessCreditNote("specialization electives", credits.specializationExcess) : [], {
      requirement: current ? rules.freeElectiveSpaceTarget : undefined,
    }),
    externalCourseSection(report.externalCourses, data),
    courseSection("Seminar and graduation project", credits.seminar + credits.graduation, [
      ...courseEntries([selected.seminar], "Seminar"),
      ...courseEntries(selected.graduationCourses, "Graduation project"),
    ], { categoryLabel: "Component", requirement: current ? rules.seminarCredits + rules.graduationCredits : undefined }),
    notesSection("Notes for the examination committee", [
      ["Changes to previous program", data.changes],
      ...homologation.notes,
      ["Additional notes for the Examination Committee", data.committee_notes],
    ]),
    ...reviewSections(credits, subtotalRows, visibleReportValidations(report, current), {
      hierarchical: year === "2026-2027", internshipSelected: year === "2026-2027" && selected.internship.selected,
    }),
  ]);
}

function focusLabel(value, choiceLookup) {
  const configured = choiceLookup?.getLabel?.("extra_focus_area", value);
  if (configured && configured !== value) return configured;
  return CSE_FOCUS_AREAS.find((area) => area.value === value)?.label ?? "Not selected";
}
