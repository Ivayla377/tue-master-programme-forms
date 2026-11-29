// Renders DS&AI credit panels and printable programme summaries.
import { formatCredits, isTrue } from "../../shared/credit-utils.js";
import {
  escapeHtml,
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
  renderReportTable,
  renderValidationItem,
  visibleReportValidations,
} from "../../shared/summary-rendering.js";

const SUBTOTAL_ROWS = [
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

const CREDIT_SUBTOTALS = [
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

function creditSubtotals(report) {
  const values = report.subtotals;
  return {
    ...values,
    unclassifiedSpecialization:
      values.specializationTotal - values.specializationMajor - values.specializationMinor,
  };
}

export function renderEctsPanel(report, labels = {}) {
  const current = labels.year === "2026-2027" || Boolean(report.surveyCreditInputs);
  const panel = { ...report, validations: visibleReportValidations(report, current) };
  if (labels.year === "2026-2027") {
    return renderSharedEctsPanel({
      ...panel,
      subtotals: creditSubtotals(report),
      validations: validationsInFormOrder(panel.validations),
    }, CREDIT_SUBTOTALS, { hierarchical: true });
  }
  return renderSharedEctsPanel(panel, SUBTOTAL_ROWS);
}

function validationsInFormOrder(validations) {
  const seminar = validations.find(item => item.label === "Seminar");
  if (!seminar || !validations.some(item => item.label === "Free elective space")) return validations;
  return validations.flatMap(item => {
    if (item === seminar) return [];
    return item.label === "Free elective space" ? [item, seminar] : [item];
  });
}

export function renderTrajectoryClassification(report) {
  const classifications = report.selected.trajectoryClassifications ?? [];

  return `
    <section class="trajectory-classification" aria-live="polite">
      <h4>Selection overview</h4>
      <p>Review how your selected trajectories are classified below.</p>
      ${classifications.length > 0
        ? `<div class="trajectory-classification__table">
            <ul aria-label="Current trajectory status">
              ${classifications.map(renderTrajectoryClassificationItem).join("")}
            </ul>
          </div>`
        : '<p class="trajectory-classification__empty">Select specialization electives to see the overview.</p>'}
    </section>
  `;
}

export function renderSummary(report, data, choiceLookup, labels = {}) {
  const useFormOrder = labels.year === "2026-2027";
  const currentHomologation = useFormOrder || Boolean(report.surveyCreditInputs);
  const validations = visibleReportValidations(report, currentHomologation);
  const homologationLabels = currentHomologation
    ? selfChosenHomologationLabels(choiceLookup, "unassigned_homologation", "unassigned_motivation") : null;
  const personalInfo = data.personal_info ?? {};
  const hasFreeElectives = report.selected.freeRows.length > 0;
  const homologationRows = report.selected.homologationRows ?? [];
  const hasHomologationCourses = report.selected.homologationCourses.length > 0
    || homologationRows.length > 0;
  const hasFreeSpaceCourses = hasFreeElectives || hasHomologationCourses;

  const summaryEyebrow = labels.summaryEyebrow ?? "Program of Examinations";

  const summaryTitle = labels.summaryTitle ?? "Form summary";
  const generatedOn = formatCurrentDate();
  const internship = report.selected.internship;
  const internshipRows = [
    { cells: ["Internship", "Included", internship.selected ? "Yes" : "No"] },
    ...(internship.selected ? [{ cells: ["Internship", "Supervisor", internship.supervisor] }] : []),
  ];
  const seminarAndGraduation = `
    <section class="summary-section">
      <h3>${useFormOrder ? "Seminar and graduation project" : "Seminar, Free Space, and Graduation"}</h3>
      ${renderReportTable(["Component", "Selection", "Value / credits"], [
        ...renderCourseRows("Seminar", report.selected.seminar ? [report.selected.seminar] : []),
        ...(useFormOrder ? [] : internshipRows),
        ...renderCourseRows("Graduation project", report.selected.graduationCourses),
      ])}
    </section>
  `;

  return `
    <article class="summary-report summary-report--dsai">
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
        <h3>Student Information</h3>
        ${renderDetailsTable([
          ["Name", personalInfo.name],
          ["Student ID", personalInfo.id],
          ["Month and year of enrollment", formatMonthYear(personalInfo.enrollment)],
          ...graduationClusterDetails(data, choiceLookup),
          ["Change of approved program", yesNo(data.previous)],
        ])}
      </section>

      <section class="summary-section">
        <h3>Core and Core Electives</h3>
        ${renderReportTable(["Category", "Course", "Credits"], [
          ...renderCourseRows("Mandatory core", report.selected.coreCourses),
          ...renderCourseRows("Core elective", report.selected.coreElectiveCourse ? [report.selected.coreElectiveCourse] : []),
        ])}
      </section>

      <section class="summary-section">
        <h3>Specialization Electives</h3>
        <p class="summary-inline-detail"><strong>Trajectory classification:</strong> ${escapeHtml(
          printableClassificationMessage(report.selected.majorClassificationState),
        )}</p>
        ${renderReportTable(["Type", "Trajectory / course", "Credits"], [
          ...renderClassifiedTrajectoryRows(report.selected),
        ])}
      </section>

      ${useFormOrder ? "" : seminarAndGraduation}

      <section class="summary-section">
        <h3>Free Electives and Homologation</h3>
        ${renderDetailsTable([
          ["Homologation included", yesNo(data.homologation)],
          ...(isTrue(data.homologation)
            ? [[homologationLabels?.choice ?? "Self-chosen homologation included", yesNo(data.unassigned_homologation)]]
            : []),
        ])}
        ${renderReportTable(["Area", "Selection", "Value / credits"], [
          ...renderFreeRows(report.selected.freeRows),
          ...(currentHomologation ? [] : [
            ...renderFreeRows(homologationRows, "Homologation course"),
            ...renderCourseRows("Homologation course", report.selected.homologationCourses),
          ]),
          ...(useFormOrder ? internshipRows : []),
        ], "None selected")}
        ${currentHomologation
          ? renderHomologationTable([...report.selected.homologationCourses, ...homologationRows]) : ""}
        ${!currentHomologation && hasFreeSpaceCourses && !hasHomologationCourses
          ? '<p class="summary-footnote">Homologation: None selected</p>'
          : ""}
      </section>
      ${useFormOrder ? seminarAndGraduation : ""}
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
        <h3>Motivations and Notes</h3>
        ${renderNotes([
          ["Changes to previous program", data.changes],
          ...(choiceLookup.getQuestion("core_deselected")
            ? [["Core course explanation", data.core_deselected]] : []),
          [homologationLabels?.motivation ?? "Self-chosen homologation motivation", data.unassigned_motivation],
          ["Seminar mismatch explanation", data.mismatch],
          ["Additional notes for the examination committee", data.committee_notes],
        ])}
      </section>

      <section class="summary-section">
        <h3>Credits subtotals</h3>
        ${useFormOrder
          ? renderCreditSubtotalTable(creditSubtotals(report), CREDIT_SUBTOTALS)
          : renderSubtotalsTable(report)}
      </section>

      <section class="summary-section">
        <h3>Validation Results</h3>
        <ul class="validation-list">
          ${(useFormOrder ? validationsInFormOrder(validations) : validations).map(renderValidationItem).join("")}
        </ul>
      </section>

    </article>
  `;
}

function renderSubtotalsTable(report) {
  return `
    <table class="summary-table summary-table--subtotals">
      <tbody>
        ${SUBTOTAL_ROWS.map(
          ([key, label]) => `
            <tr>
              <th scope="row">${escapeHtml(label)}</th>
              <td>${escapeHtml(formatCredits(report.subtotals[key]))}</td>
            </tr>
          `,
        ).join("")}
      </tbody>
    </table>
  `;
}

function renderCourseRows(category, courses) {
  return courses.map((course) => ({
    cells: [category, reportCourseLabel(course), formatCourseCredits(course)],
  }));
}

function renderTrajectoryRows(type, trajectories) {
  return trajectories.flatMap((trajectory) => [
    {
      className: "summary-row--group",
      cells: [type, trajectory.label, formatCredits(trajectory.credits)],
    },
    ...trajectory.courses.map((course) => ({
      cells: ["", reportCourseLabel(course), formatCourseCredits(course)],
    })),
  ]);
}

function renderFreeRows(rows, category = "Free elective") {
  return rows.map((row) => ({
    cells: [
      category,
      courseReviewCell(row, row.code, row.title),
      row.duplicate ? "Not counted (duplicate)" : row.validCredits ? formatCredits(row.credits) : "Not counted",
    ],
  }));
}

function renderNotes(notes) {
  const filledNotes = notes.filter(([, value]) => value !== undefined && value !== null && value !== "");
  if (!filledNotes.length) return '<p class="empty-state">No additional notes entered.</p>';

  return filledNotes
    .map(
      ([label, value]) => `
        <div class="note-block">
          <h4>${escapeHtml(label)}</h4>
          <p>${formatText(value)}</p>
        </div>
      `,
    )
    .join("");
}

function formatCourseCredits(course) {
  if (course?.duplicate) return "Not counted (duplicate)";
  return formatCredits(course?.credits ?? 0);
}

function renderClassifiedTrajectoryRows(selected) {
  const classifications = selected.trajectoryClassifications;
  if (!Array.isArray(classifications)) {
    return [
      ...renderTrajectoryRows("Major", selected.majorTrajectories),
      ...renderTrajectoryRows("Minor", selected.minorTrajectories),
    ];
  }
  const labels = {
    major: "Major",
    minor: "Minor",
    major_candidate: "Major candidate",
  };
  return classifications.flatMap((trajectory) =>
    renderTrajectoryRows(labels[trajectory.role] ?? "Unclassified", [trajectory]));
}

function printableClassificationMessage(state) {
  if (state === "automatic") return "Majors detected automatically.";
  if (state === "selected") return "Majors selected by the student.";
  if (state === "choice_required") return "Major selection required.";
  return "Major requirements incomplete.";
}

function renderTrajectoryClassificationItem(trajectory) {
  const labels = {
    major: "Major",
    minor: "Minor",
    major_candidate: "Eligible for major",
  };
  const role = labels[trajectory.role] ?? "Unclassified";
  return `
    <li>
      <strong>${escapeHtml(trajectory.label)}</strong>
      <span class="trajectory-classification__credits">${escapeHtml(formatCredits(trajectory.credits))}</span>
      <span class="trajectory-classification__status">${escapeHtml(role)}</span>
    </li>
  `;
}

function reportCourseLabel(course) {
  return course.reviewReasons?.length
    ? courseReviewCell(course, course.displayCode, course.title)
    : displayCourseLabel(course);
}

function displayCourseLabel(course) {
  return String(course.label).replace(/\s*\[(?:\d+(?:\.\d+)?)\s*E(?:C|CTS)\]\s*$/i, "");
}

function yesNo(value) {
  if (value === undefined || value === null || value === "") return "Not answered";
  return isTrue(value) ? "Yes" : "No";
}
