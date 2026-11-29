// Renders IAM credit panels and printable programme summaries.
import { duplicateCourseDetail } from "../../shared/course-selection.js";
import { formatCredits } from "../../shared/credit-utils.js";
import {
  asArray,
  asRecord,
  booleanValue,
  coalesce,
  coalesceNonBlank,
  displayText,
  escapeHtml,
  escapeRegExp,
  formatCurrentDate,
  formatMonthYear,
  hasText,
  numericCredits,
  parseCreditValue,
  renderCreditSubtotalTable,
  renderDetailsTable,
  renderExternalCourseSection,
  courseReviewCell,
  renderEctsPanel as renderSharedEctsPanel,
  renderHomologationTable,
  selfChosenHomologationLabels,
  renderNotes,
  renderReportTable,
  renderValidationList,
  validationStatus,
  visibleReportValidations,
} from "../../shared/summary-rendering.js";

const PANEL_SUBTOTAL_ROWS = [
  ["coreElectives", "Core electives"],
  ["specializationElectives", "Specialization electives"],
  ["coreAndSpecialization", "Core + specialization"],
  ["freeElectiveSpace", "Free electives"],
  ["total", "Total credits"],
];

const SUMMARY_SUBTOTAL_ROWS = [
  ["coreElectives", "Core electives"],
  ["listedSpecialization", "Listed specialization electives"],
  ["mastermathSpecialization", "Mastermath / approved specialization"],
  ["coreAndSpecialization", "Core and specialization subtotal"],
  ["listedFreeElectives", "Listed free electives"],
  ["homologation", "Homologation"],
  ["freeElectiveRows", "Other free electives"],
  ["total", "Overall program total"],
];

const SIDEBAR_ALWAYS_VISIBLE = new Set([
  "Mandatory courses",
  "Graduation project",
  "Core electives",
  "Core and specialization electives",
  "Core and specialization total",
  "QST specialization electives",
  "Specialization electives",
  "Specialization total",
  "Free-elective space",
  "Total credits",
]);

const SIDEBAR_EXCEPTION_LABELS = new Set([
  "Form version",
  "Core-elective eligibility",
  "QST-elective eligibility",
  "Specialization-elective eligibility",
  "Listed free-elective eligibility",
  "Manual course rows",
  "Double counting",
  "Homologation credits",
]);

export function renderIamEctsPanel(report) {
  const current = Boolean(report.selected?.graduationCourses);
  const validations = selectIamSidebarValidations(visibleReportValidations(report, current), current);
  if (current) {
    return renderSharedEctsPanel({
      ...report,
      validations,
      hasWarnings: validations.some(validation => validation.status === "warning"),
    }, creditSubtotalRows(report), { hierarchical: true });
  }
  const mandatory = mandatorySubtotalEntries(report);
  return renderSharedEctsPanel(
    {
      ...report,
      subtotals: { ...report.subtotals, ...Object.fromEntries(mandatory.map(([key, , credits]) => [key, credits])) },
      validations,
      hasWarnings: validations.some((validation) => validation.status === "warning"),
    },
    [...mandatory.map(([key, label]) => [key, label]), ...trackSubtotalRows(PANEL_SUBTOTAL_ROWS, report)],
  );
}

export function selectIamSidebarValidations(validations, current = false) {
  return asArray(validations).filter((validation) => {
    const label = String(asRecord(validation).label ?? "");
    if (current && label === "External course information") return validationStatus(validation) === "error";
    if (SIDEBAR_ALWAYS_VISIBLE.has(label)) return true;
    if (!SIDEBAR_EXCEPTION_LABELS.has(label)) return false;
    return validationStatus(validation) !== "success";
  });
}

export function renderIamSummary(report, data, choiceLookup, labels = {}) {
  const safeReport = normalizeReport(report);
  const safeData = asRecord(data);
  const selected = safeReport.selected;
  const isQst = safeReport.track.isQst;
  const hasSeparateGraduation = Boolean(report?.selected?.graduationCourses);
  const homologationLabels = hasSeparateGraduation ? selfChosenHomologationLabels(choiceLookup) : null;
  const personalInfo = asRecord(safeData.personal_info);
  const summaryEyebrow = labels.summaryEyebrow ?? "IAM Program of Examinations";
  const summaryTitle = labels.summaryTitle ?? "Form 1: IAM Program of Examinations";
  const generatedOn = formatCurrentDate();

  const specializationRows = [
    ...selected.specializationElectiveCourses.map((course) => typedCourseRow("Listed specialization", course)),
    ...manualRows("Mastermath / approved", selected.mastermathSpecializationRows),
    ...selected.invalidSpecializationCourses.map((course) => typedCourseRow("Not counted", course, "summary-row--not-counted")),
  ];

  const homologationRows = [...selected.homologationRows, ...selected.selfChosenHomologationRows];
  const freeRows = [
    ...selected.listedFreeElectiveCourses.map((course) => ({
      cells: ["Listed free elective", courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)],
    })),
    ...(hasSeparateGraduation ? [] : manualRows("Homologation", homologationRows)),
    ...manualRows("Other free elective", selected.freeElectiveRows),
  ];

  const internship = asRecord(selected.internship);
  const internshipSelected = booleanValue(coalesce(internship.selected, safeData.internship));
  const internshipCourse = internshipSelected ? internship.course : null;
  const internshipInSpecialization = report.rules?.internshipInSpecialization === 1;
  const externalActive = booleanValue(safeData.external_courses) === true;

  return `
    <article class="summary-report summary-report--iam">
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
        <h3>Student and mentor information</h3>
        ${renderDetailsTable([
          ["Name", personalInfo.name],
          ["Student ID", personalInfo.id],
          ["Month and year of enrollment", formatMonthYear(personalInfo.enrollment)],
          ["Mentor", safeData.mentor],
          ...(safeReport.track.label ? [["Program track", safeReport.track.label]] : []),
          ["Updates a previously approved program", yesNo(safeData.previous)],
        ])}
      </section>

      <section class="summary-section">
        <h3>${hasSeparateGraduation ? "Mandatory courses" : "Mandatory components"}</h3>
        ${hasSeparateGraduation && isQst
          ? `<h4>Common mandatory courses</h4>
             ${renderCourseTable(selected.commonMandatoryCourses, "No common mandatory courses were reported.")}
             <h4>QST mandatory courses</h4>
             ${renderCourseTable(selected.qstMandatoryCourses, "No QST mandatory courses were reported.")}`
          : renderCourseTable(selected.mandatoryCourses, "No mandatory components were reported.")}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>${isQst ? "QST specialization electives" : "Core electives"}</h3>
        <p class="summary-inline-detail"><strong>Selected:</strong> ${escapeHtml(formatCredits(isQst ? safeReport.subtotals.qstSpecialization : safeReport.subtotals.coreElectives))} / at least ${escapeHtml(formatCredits(isQst ? safeReport.rules.qstMinimum : safeReport.rules.coreMinimum))}</p>
        ${isQst
          ? renderCourseTable([...selected.qstSpecializationCourses, ...selected.invalidQstCourses], "No QST specialization electives selected.")
          : renderCourseTable([...selected.coreElectiveCourses, ...selected.invalidCoreCourses], "No core electives selected.")}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>Specialization electives</h3>
        <p class="summary-inline-detail"><strong>${isQst ? "Total including QST electives:" : "Selected:"}</strong> ${escapeHtml(formatCredits(safeReport.subtotals.specializationElectives))}</p>
        ${renderReportTable(
          ["Type", "Course code", "Course title", "Credits"],
          specializationRows,
          "No specialization electives selected.",
          "summary-table--course-data summary-table--completion",
        )}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>${internshipInSpecialization ? "Free electives and homologation" : "Free electives, homologation and internship"}</h3>
        ${renderDetailsTable([
          ["Homologation included", yesNo(safeData.homologation)],
          ...(booleanValue(safeData.homologation) === true
            ? [[homologationLabels?.choice ?? "Self-chosen homologation included", yesNo(safeData.self_chosen_homologation)]]
            : []),
        ])}
        ${renderReportTable(
          ["Type", "Course code", "Course title", "Credits"],
          freeRows,
          hasSeparateGraduation ? "No other free electives entered." : "No free-elective, homologation or bachelor rows entered.",
          "summary-table--course-data summary-table--completion",
        )}
        ${hasSeparateGraduation ? renderHomologationTable(homologationRows) : ""}
      </section>

      <section class="summary-section">
        <h3>Internship</h3>
        ${renderDetailsTable([
          ["Included", yesNo(coalesce(internship.selected, safeData.internship))],
          ...(internshipSelected && internshipInSpecialization ? [["Counts toward", "Specialization electives"]] : []),
          ...(internshipSelected
            ? [
                ["Supervisor", coalesce(internship.supervisor, safeData.internship_supervisor)],
              ]
            : []),
        ])}
        ${internshipCourse ? renderCourseTable([internshipCourse], "") : ""}
      </section>

      ${hasSeparateGraduation ? `
        <section class="summary-section">
          <h3>Graduation project</h3>
          ${renderCourseTable(selected.graduationCourses, "No graduation project was reported.")}
        </section>
      ` : ""}

      ${report.externalCourses ? renderExternalCourseSection(report.externalCourses) : `
        <section class="summary-section">
          <h3>External university courses</h3>
          ${renderDetailsTable([
            ["External university courses declared", yesNo(safeData.external_courses)],
            ...(externalActive
              ? [
                  ["External institution(s)", safeData.external_course_institutions],
                  ["Course-description links", safeData.external_course_links],
                  ["Motivation for selection", safeData.external_course_motivation],
                  ["Explanation of non-overlap", safeData.external_course_overlap],
                ]
              : []),
          ])}
        </section>
      `}

      ${selected.duplicates.length > 0
        ? `<section class="summary-section summary-section--allow-break">
            <h3>Duplicate selections excluded from counting</h3>
            ${renderReportTable(
              ["Course code", "Duplicate handling"],
              selected.duplicates.map((duplicate) => ({
                cells: [courseCode(duplicate), duplicateCourseDetail(duplicate)],
                className: "summary-row--not-counted",
              })),
              "",
              "summary-table--es-duplicates",
            )}
          </section>`
        : ""}

      <section class="summary-section">
        <h3>Changes, motivations and notes</h3>
        ${renderNotes([
          ["Changes to the previously approved program", booleanValue(safeData.previous) === true ? safeData.changes : undefined],
          [
            homologationLabels?.motivation ?? "Motivation for self-chosen homologation courses",
            booleanValue(safeData.self_chosen_homologation) === true
              ? safeData.homologation_motivation
              : undefined,
          ],
          ["Additional notes for the Examination Committee", safeData.committee_notes],
        ])}
      </section>

      <section class="summary-section">
        <h3>Credits subtotals</h3>
        ${hasSeparateGraduation
          ? renderCreditSubtotalTable(safeReport.subtotals, creditSubtotalRows(safeReport))
          : renderSubtotalsTable(safeReport)}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>Validation results</h3>
        ${renderValidationList(compactIamSummaryValidations(
          visibleReportValidations(safeReport, hasSeparateGraduation),
        ), "No validation results were reported.")}
      </section>

      <section class="summary-section summary-section--committee">
        <h3>Examination Committee use</h3>
        <p class="summary-footnote">This area is intentionally left blank for committee completion.</p>
        <table class="summary-table summary-table--details summary-table--committee">
          <tbody>
            <tr><th scope="row">Approval</th><td><span class="summary-approval-line" aria-hidden="true"></span></td></tr>
            <tr><th scope="row">Date</th><td><span class="summary-approval-line" aria-hidden="true"></span></td></tr>
          </tbody>
        </table>
      </section>
    </article>
  `;
}

export function compactIamSummaryValidations(validations) {
  return asArray(validations).filter((validation) => {
    const label = String(asRecord(validation).label ?? "");
    if (validationStatus(validation) !== "success") return true;
    return SIDEBAR_ALWAYS_VISIBLE.has(label);
  });
}

function normalizeReport(report) {
  const source = asRecord(report);
  const sourceSubtotals = asRecord(source.subtotals);
  const sourceSelected = asRecord(source.selected);
  const sourceRules = asRecord(source.rules);
  const validations = asArray(source.validations);
  return {
    ...source,
    track: asRecord(source.track),
    rules: {
      programmeTarget: numericCredits(sourceRules.programmeTarget),
      coreMinimum: numericCredits(sourceRules.coreMinimum),
      qstMinimum: numericCredits(sourceRules.qstMinimum),
      coreMinimumCount: numericCredits(sourceRules.coreMinimumCount),
      coreSpecializationMinimum: numericCredits(sourceRules.coreSpecializationMinimum),
      homologationMaximum: numericCredits(sourceRules.homologationMaximum),
    },
    subtotals: {
      mandatory: numericCredits(sourceSubtotals.mandatory),
      commonMandatory: numericCredits(sourceSubtotals.commonMandatory),
      qstMandatory: numericCredits(sourceSubtotals.qstMandatory),
      professionalPortfolio: numericCredits(sourceSubtotals.professionalPortfolio),
      finalProject: numericCredits(sourceSubtotals.finalProject),
      coreElectives: numericCredits(sourceSubtotals.coreElectives),
      qstSpecialization: numericCredits(sourceSubtotals.qstSpecialization),
      listedSpecialization: numericCredits(sourceSubtotals.listedSpecialization),
      mastermathSpecialization: numericCredits(sourceSubtotals.mastermathSpecialization),
      specializationElectives: numericCredits(sourceSubtotals.specializationElectives),
      coreAndSpecialization: numericCredits(sourceSubtotals.coreAndSpecialization),
      listedFreeElectives: numericCredits(sourceSubtotals.listedFreeElectives),
      internship: numericCredits(sourceSubtotals.internship),
      assignedHomologation: numericCredits(sourceSubtotals.assignedHomologation),
      selfChosenHomologation: numericCredits(sourceSubtotals.selfChosenHomologation),
      homologation: numericCredits(sourceSubtotals.homologation),
      freeElectiveRows: numericCredits(sourceSubtotals.freeElectiveRows),
      freeElectiveSpace: numericCredits(sourceSubtotals.freeElectiveSpace),
      total: numericCredits(sourceSubtotals.total),
    },
    selected: {
      mandatoryCourses: asArray(sourceSelected.mandatoryCourses),
      commonMandatoryCourses: asArray(sourceSelected.commonMandatoryCourses),
      qstMandatoryCourses: asArray(sourceSelected.qstMandatoryCourses),
      graduationCourses: asArray(sourceSelected.graduationCourses),
      qstSpecializationCourses: asArray(sourceSelected.qstSpecializationCourses),
      invalidQstCourses: asArray(sourceSelected.invalidQstCourses),
      coreElectiveCourses: asArray(sourceSelected.coreElectiveCourses),
      invalidCoreCourses: asArray(sourceSelected.invalidCoreCourses),
      specializationElectiveCourses: asArray(sourceSelected.specializationElectiveCourses),
      invalidSpecializationCourses: asArray(sourceSelected.invalidSpecializationCourses),
      mastermathSpecializationRows: asArray(sourceSelected.mastermathSpecializationRows),
      listedFreeElectiveCourses: asArray(sourceSelected.listedFreeElectiveCourses),
      internship: asRecord(sourceSelected.internship),
      homologationRows: asArray(sourceSelected.homologationRows),
      selfChosenHomologationRows: asArray(sourceSelected.selfChosenHomologationRows),
      freeElectiveRows: asArray(sourceSelected.freeElectiveRows),
      duplicates: asArray(sourceSelected.duplicates),
    },
    validations,
  };
}

function creditSubtotalRows(report) {
  const isQst = report.track?.isQst;
  const internship = ["internship", "Internship"];
  const internshipInSpecialization = report.selected.internship.component === "Specialization electives";
  return [
    ["mandatory", "Mandatory courses", isQst ? [
      ["commonMandatory", "Common mandatory courses"],
      ["qstMandatory", "QST mandatory courses"],
    ] : []],
    ["coreAndSpecialization", isQst ? "Specialization electives" : "Core and specialization electives", [
      isQst ? ["qstSpecialization", "QST specialization electives"] : ["coreElectives", "Core electives"],
      ["listedSpecialization", isQst ? "IAM specialization electives" : "Specialization electives"],
      ["mastermathSpecialization", "Mastermath / approved specialization electives"],
      ...(internshipInSpecialization ? [internship] : []),
    ]],
    ["freeElectiveSpace", "Free-elective space", [
      ["listedFreeElectives", "Listed free electives"],
      ["homologation", "Homologation"],
      ["freeElectiveRows", "Other free electives"],
      ...(internshipInSpecialization ? [] : [internship]),
    ]],
    ["finalProject", "Graduation project"],
  ];
}

function renderSubtotalsTable(report) {
  const internshipRow = ["internship", "Internship"];
  const rows = trackSubtotalRows(SUMMARY_SUBTOTAL_ROWS, report);
  // Keep each subtotal next to the category in which it contributes.
  const beforeKey = report.selected.internship.component === "Specialization electives"
    ? "coreAndSpecialization" : "homologation";
  rows.splice(rows.findIndex(([key]) => key === beforeKey), 0, internshipRow);
  const entries = [
    ...mandatorySubtotalEntries(report),
    ...rows.map(([key, label]) => [key, label, report.subtotals[key]]),
  ];
  return `
    <table class="summary-table summary-table--subtotals">
      <tbody>
        ${entries.map(([key, label, credits]) => `
          <tr${key === "total" ? ' class="summary-row--group"' : ""}>
            <th scope="row">${escapeHtml(label)}</th>
            <td>${escapeHtml(formatCredits(credits))}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function trackSubtotalRows(rows, report) {
  if (!report.track?.isQst) return [...rows];
  return rows
    // In QST there is no core subtotal to add to the specialization total.
    .filter(([key]) => key !== "specializationElectives")
    .map(([key, label]) => {
      if (key === "coreElectives") return ["qstSpecialization", "QST specialization electives"];
      if (key === "coreAndSpecialization") return [key, "Specialization total"];
      return [key, label];
    });
}

function mandatorySubtotalEntries(report) {
  return asArray(report.selected?.mandatoryCourses).map(course => [
    `mandatory_${course.code}`,
    courseTitle(course),
    course.counted === false ? 0 : numericCredits(course.credits),
  ]);
}

function renderCourseTable(courses, emptyText, modifier = "summary-table--three-course") {
  return renderReportTable(
    ["Course code", "Course title", "Credits"],
    asArray(courses).map((course) => courseRow(course)),
    emptyText,
    `summary-table--course-data ${modifier}`,
  );
}

function courseRow(course, className = "") {
  return {
    cells: [courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)],
    className: className || (course.counted === false ? "summary-row--not-counted" : ""),
  };
}

function typedCourseRow(type, course, className = "") {
  return {
    cells: [type, courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)],
    className,
  };
}

function manualRows(type, rows, includeLink = false) {
  return asArray(rows).map((row) => ({
    cells: [
      type,
      courseReviewCell(row, courseCode(row)),
      includeLink && hasText(asRecord(row).masterCourse)
        ? `${courseTitle(row, "Not entered")} (prepares for ${displayText(asRecord(row).masterCourse)})`
        : courseTitle(row, "Not entered"),
      manualCredits(row),
    ],
    className: manualRowIsCounted(row) ? "" : "summary-row--not-counted",
  }));
}

function manualRowIsCounted(row) {
  const item = asRecord(row);
  if (item.counted === true) return true;
  if (item.counted === false || item.validCredits === false) return false;
  return null;
}

function manualCredits(row) {
  const item = asRecord(row);
  if (item.duplicate) return "Not counted (duplicate)";
  const rawValue = coalesceNonBlank(item.rawCredits, item.credits);
  if (rawValue === undefined) return "Not entered";
  const parsed = parseCreditValue(rawValue);
  return parsed === null ? displayText(rawValue) : formatCredits(parsed);
}

function courseCode(course) {
  const item = asRecord(course);
  return String(coalesce(item.displayCode, item.value, item.code, item.normalizedCode, ""))
    .trim()
    .toUpperCase();
}

function courseTitle(course, fallback = "Course title not available") {
  const item = asRecord(course);
  const directTitle = coalesceNonBlank(item.title);
  if (directTitle !== undefined) return displayText(directTitle);

  const label = String(coalesce(item.label, ""))
    .replace(/\s*\((?:\d+(?:[.,]\d+)?)\s*ECTS\)\s*$/i, "")
    .trim();
  const code = courseCode(item);
  const title = code
    ? label.replace(new RegExp(`^${escapeRegExp(code)}\\s*[-:]?\\s*`, "i"), "").trim()
    : label;
  return title || fallback;
}

function courseCredits(course) {
  const item = asRecord(course);
  if (item.duplicate) return "Not counted (duplicate)";
  if (item.counted === false) return "Not counted";
  const value = coalesceNonBlank(item.credits, item.rawCredits);
  if (value === undefined) return "Not reported";
  const parsed = parseCreditValue(value);
  return parsed === null ? displayText(value) : formatCredits(parsed);
}

function yesNo(value) {
  const state = booleanValue(value);
  if (state === true) return "Yes";
  if (state === false) return "No";
  return hasText(value) ? displayText(value) : "Not answered";
}
