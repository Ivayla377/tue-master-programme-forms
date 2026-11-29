// Renders CSE credit panels and printable programme summaries.
import { CSE_FOCUS_AREAS } from "./calculator.js";
import { formatCredits, isTrue } from "../../shared/credit-utils.js";
import {
  escapeHtml,
  escapeRegExp,
  formatCurrentDate,
  formatMonthYear,
  formatText,
  graduationClusterDetails,
  renderCreditSubtotalTable,
  renderDetailsTable,
  renderExternalCourseSection,
  courseReviewCell,
  renderEctsPanel as renderSharedEctsPanel,
  renderHomologationTable,
  selfChosenHomologationLabels,
  renderReportTable as renderSharedReportTable,
  renderValidationItem,
  visibleReportValidations,
} from "../../shared/summary-rendering.js";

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

export function renderCseSummary(report, data, choiceLookup, labels = {}) {
  const current = labels.year === "2026-2027" || Boolean(report.surveyCreditInputs);
  const homologationLabels = current ? selfChosenHomologationLabels(choiceLookup) : null;
  const personalInfo = data.personal_info ?? {};
  const summaryEyebrow = labels.summaryEyebrow ?? "CSE Program of Examinations";
  const summaryTitle = labels.summaryTitle ?? "Form 1: CSE Program of Examinations";
  const generatedOn = formatCurrentDate();
  const focusAreas = choiceLookup?.cseConfig?.focusAreas
    ?? CSE_FOCUS_AREAS;
  const focusArea = focusLabel(report.selected.extraFocus, choiceLookup);
  const hasFreeElectives = report.selected.freeRows.length > 0;
  const hasHomologationCourses = report.selected.homologationRows.length > 0;
  const hasExcessSpecializationCourses = report.selected.excessSpecializationCourses.length > 0;
  const hasFreeSpaceCourses = hasFreeElectives
    || hasHomologationCourses
    || hasExcessSpecializationCourses;

  return `
    <article class="summary-report">
      <header class="summary-header">
        <div>
          <p class="eyebrow">${escapeHtml(summaryEyebrow)}</p>
          <h2>${escapeHtml(summaryTitle)}</h2>
          <p class="summary-generated-on">Generated on ${escapeHtml(generatedOn)}</p>
        </div>
        <div class="summary-actions">
          <button type="button" class="print-button" data-print-report>Print / Save as PDF</button>
        </div>
      </header>

      <section class="summary-section">
        <h3>General information</h3>
        ${renderDetailsTable([
          ["Name", personalInfo.name],
          ["Student ID", personalInfo.id],
          ["Month and year of enrollment", formatMonthYear(personalInfo.enrollment)],
          ...graduationClusterDetails(data, choiceLookup),
          ["Change to previous program", yesNo(data.previous)],
        ])}
      </section>

      <section class="summary-section">
        <h3>Foundational courses</h3>
        ${renderReportTable(
          ["Area", "Course code", "Course title", "Credits"],
          focusAreas.flatMap((area) => {
            const course = report.selected.foundationAssignment.get(area.value);
            return course
              ? [{ cells: [area.label, courseReviewCell(course, courseCode(course)), courseTitle(course), formatCourseCredits(course)] }]
              : [];
          }),
        )}
      </section>

      <section class="summary-section">
        <h3>Focus area and extra courses</h3>
        <p class="summary-inline-detail"><strong>Selected focus area:</strong> ${escapeHtml(focusArea)} (${escapeHtml(formatCredits(report.subtotals.extra))})</p>
        ${renderReportTable(
          ["Course code", "Course title", "Credits"],
          report.selected.extraCourses.map((course) => ({
            cells: [courseReviewCell(course, courseCode(course)), courseTitle(course), formatCourseCredits(course)],
          })),
        )}
      </section>

      <section class="summary-section">
        <h3>Specialization electives</h3>
        ${renderReportTable(
          ["Course code", "Course title", "Credits"],
          report.selected.specializationCourses.map((course) => ({
            cells: [courseReviewCell(course, courseCode(course)), courseTitle(course), formatCourseCredits(course)],
          })),
        )}
      </section>

      <section class="summary-section">
        <h3>Internship</h3>
        ${renderDetailsTable([
          ["Included", report.selected.internship.selected ? "Yes" : "No"],
          ["Supervisor", report.selected.internship.supervisor],
        ])}
        ${report.selected.internship.course
          ? renderReportTable(
              ["Course code", "Course title", "Credits"],
              [{
                cells: [
                  courseCode(report.selected.internship.course),
                  courseTitle(report.selected.internship.course),
                  formatCourseCredits(report.selected.internship.course),
                ],
              }],
            )
          : ""}
      </section>

      <section class="summary-section">
        <h3>Free electives and homologation</h3>
        ${renderDetailsTable([
          ["Homologation included", yesNo(data.homologation)],
          ...(isTrue(data.homologation)
            ? [[homologationLabels?.choice ?? "Self-chosen homologation included", yesNo(data.self_chosen_homologation)]]
            : []),
        ])}
        ${renderReportTable(["Type", "Course code", "Course title", "Credits"], [
          ...report.selected.excessSpecializationCourses.map((course) => ({
            cells: [
              "Additional specialization elective",
              courseReviewCell(course, courseCode(course)),
              courseTitle(course),
              formatCourseCredits(course),
            ],
          })),
          ...report.selected.freeRows.map((row) => ({
            cells: [
              "Free elective",
              courseReviewCell(row, row.code),
              row.title,
              row.duplicate ? "Not counted (duplicate)" : row.validCredits && row.counted !== false ? formatCredits(row.credits) : "Not counted",
            ],
          })),
          ...(current ? [] : report.selected.homologationRows.map((row) => ({
            cells: [
              "Homologation",
              courseReviewCell(row, row.code),
              row.title,
              row.duplicate ? "Not counted (duplicate)" : row.validCredits && row.counted !== false ? formatCredits(row.credits) : "Not counted",
            ],
          }))),
        ], current ? "No other free electives entered." : "None selected")}
        ${current ? renderHomologationTable(report.selected.homologationRows) : ""}
        ${!current && hasFreeSpaceCourses && !hasHomologationCourses
          ? '<p class="summary-footnote">Homologation: None selected</p>'
          : ""}
      </section>

      ${report.externalCourses ? renderExternalCourseSection(report.externalCourses) : `
        <section class="summary-section">
          <h3>External university courses</h3>
          ${renderDetailsTable([
            ["External university courses declared", yesNo(data.external_courses)],
            ...(isTrue(data.external_courses)
              ? [
                  ["External institution(s)", data.external_course_institutions],
                  ["Course-description links", data.external_course_links],
                  ["Motivation for selection", data.external_course_motivation],
                  ["Explanation of non-overlap", data.external_course_overlap],
                ]
              : []),
          ])}
        </section>
      `}

      <section class="summary-section">
        <h3>Seminar and graduation project</h3>
        ${renderReportTable(["Component", "Course code", "Course title", "Credits"], [
          ...(report.selected.seminar
            ? [{
                cells: [
                  "Seminar",
                  courseReviewCell(report.selected.seminar, courseCode(report.selected.seminar)),
                  courseTitle(report.selected.seminar),
                  formatCourseCredits(report.selected.seminar),
                ],
              }]
            : []),
          ...report.selected.graduationCourses.map((course) => ({
            cells: [
              "Graduation project",
              courseReviewCell(course, courseCode(course)),
              courseTitle(course),
              formatCourseCredits(course),
            ],
          })),
        ])}
      </section>

      <section class="summary-section">
        <h3>Notes for the examination committee</h3>
        ${renderNotes([
          ["Changes to previous program", data.changes],
          [homologationLabels?.motivation ?? "Self-chosen homologation motivation", data.homologation_motivation],
          ["Additional notes for the examination committee", data.committee_notes],
        ])}
      </section>

      <section class="summary-section">
        <h3>Credits subtotals</h3>
        ${labels.year === "2026-2027"
          ? renderCreditSubtotalTable(report.subtotals, CREDIT_SUBTOTALS)
          : renderSubtotalsTable(report)}
      </section>

      <section class="summary-section">
        <h3>Validation results</h3>
        <ul class="validation-list">
          ${visibleReportValidations(report, current).map(renderValidationItem).join("")}
        </ul>
      </section>

    </article>
  `;
}

function renderSubtotalsTable(report) {
  return `
    <table class="summary-table summary-table--subtotals">
      <tbody>
        ${visibleSummarySubtotalRows(report).map(
          ([key, label]) => `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(formatCredits(report.subtotals[key]))}</td></tr>`,
        ).join("")}
      </tbody>
    </table>
  `;
}

function visibleSummarySubtotalRows(report) {
  return SUMMARY_SUBTOTAL_ROWS.filter(
    ([key]) => key !== "specializationExcess" || report.subtotals.specializationExcess > 0,
  );
}

function renderReportTable(headers, rows, emptyText = "None selected.") {
  return renderSharedReportTable(
    headers,
    rows,
    emptyText,
    reportTableClass(headers),
  );
}
function reportTableClass(headers) {
  if (!headers.includes("Course code")) return "";
  if (headers.length === 3) return "summary-table--course-data summary-table--three-course";
  if (headers[0] === "Area") return "summary-table--course-data summary-table--foundational";
  if (headers[0] === "Type") return "summary-table--course-data summary-table--electives";
  if (headers[0] === "Component") return "summary-table--course-data summary-table--completion";
  return "summary-table--course-data";
}

function renderNotes(notes) {
  const filledNotes = notes.filter(
    ([, value]) => value !== undefined && value !== null && String(value).trim() !== "",
  );
  if (!filledNotes.length) return '<p class="empty-state">No additional notes entered.</p>';
  return filledNotes.map(
    ([label, value]) => `<div class="note-block"><h4>${escapeHtml(label)}</h4><p>${formatText(value)}</p></div>`,
  ).join("");
}

function formatCourseCredits(course) {
  if (course?.duplicate) return "Not counted (duplicate)";
  return course?.counted === false ? "Not counted" : formatCredits(course?.credits ?? 0);
}

function courseCode(course) {
  return String(course?.code ?? course?.value ?? "").trim().toUpperCase();
}

function courseTitle(course) {
  const label = String(course?.label ?? "")
    .replace(/\s*\((?:\d+(?:\.\d+)?)\s*ECTS\)\s*$/i, "")
    .trim();
  const code = courseCode(course);
  const title = code
    ? label.replace(new RegExp(`^${escapeRegExp(code)}\\s+`, "i"), "").trim()
    : label;

  return title || "Course title not available";
}

function focusLabel(value, choiceLookup) {
  const configured = choiceLookup?.getLabel?.("extra_focus_area", value);
  if (configured && configured !== value) return configured;
  return CSE_FOCUS_AREAS.find((area) => area.value === value)?.label ?? "Not selected";
}

function yesNo(value) {
  if (value === undefined || value === null || value === "") return "Not answered";
  return isTrue(value) ? "Yes" : "No";
}
