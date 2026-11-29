// Renders CYBR credit panels and printable programme summaries.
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
  graduationClusterDetails,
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
  ["mandatory", "Mandatory components"],
  ["cybrElectives", "Cybersecurity electives (required)"],
  ["mcsElectives", "M&CS / internship"],
  ["homologation", "Homologation"],
  ["freeElectiveSpace", "Free-elective space"],
  ["total", "Total credits"],
];

const SUMMARY_SUBTOTAL_ROWS = [
  ["mandatoryFixed", "Fixed mandatory courses"],
  ["graduation", "Graduation courses"],
  ["cybrElectives", "Cybersecurity electives (required)"],
  ["cybrElectivesExcess", "Additional Cybersecurity electives in free space"],
  ["mcsCourseElectives", "IAM/CSE courses"],
  ["manualMcsElectives", "Other M&CS courses"],
  ["internship", "Internship"],
  ["manualFreeElectives", "Free electives"],
  ["homologationCourses", "Homologation courses"],
  ["total", "Overall program total"],
];

const CREDIT_SUBTOTALS = [
  ["mandatory", "Mandatory components", [
    ["mandatoryFixed", "Fixed mandatory courses"],
    ["graduation", "Graduation courses"],
  ]],
  ["cybrElectives", "Cybersecurity electives"],
  ["mcsElectivesRequired", "IAM/CSE courses", [
    ["mcsAllocatedWithoutInternship", "IAM/CSE electives"],
    ["internshipAllocated", "Internship"],
  ]],
  ["freeElectiveSpace", "Free-elective space", [
    ["cybrElectivesExcess", "Additional Cybersecurity electives"],
    ["mcsElectivesExcess", "Additional IAM/CSE electives"],
    ["manualFreeElectives", "Other free electives"],
    ["homologation", "Homologation"],
  ]],
];

const SIDEBAR_ALWAYS_VISIBLE = new Set([
  "Cybersecurity electives",
  "M&CS electives",
  "IAM/CSE courses",
  "Free-elective space",
  "Total credits",
]);

const SIDEBAR_EXCEPTION_LABELS = new Set([
  "Form version",
  "Mandatory components",
  "Homologation credits",
  "Homologation courses",
  "Cybersecurity elective eligibility",
  "M&CS-elective eligibility",
  "Other M&CS courses",
  "IAM/CSE course eligibility",
  "Other IAM/CSE courses",
  "Manual course rows",
  "Double counting",
]);

export function renderCybrEctsPanel(report) {
  const hierarchical = report.separateMcsAllocation === true;
  const validations = selectCybrSidebarValidations(visibleReportValidations(report, hierarchical), hierarchical);
  return renderSharedEctsPanel(
    {
      ...report,
      validations,
      hasWarnings: validations.some(
        (validation) => validation.status === "warning",
      ),
    },
    hierarchical ? CREDIT_SUBTOTALS : PANEL_SUBTOTAL_ROWS,
    { hierarchical },
  );
}

export function selectCybrSidebarValidations(validations, hierarchical = false) {
  return asArray(validations).filter((validation) => {
    const label = String(asRecord(validation).label ?? "");
    if (hierarchical && label === "External course information") return validationStatus(validation) === "error";
    if (SIDEBAR_ALWAYS_VISIBLE.has(label) || (hierarchical && label === "Mandatory components")) return true;
    if (!SIDEBAR_EXCEPTION_LABELS.has(label)) return false;
    return validationStatus(validation) !== "success";
  });
}

export function renderCybrSummary(report, data, choiceLookup, labels = {}) {
  const safeReport = normalizeReport(report);
  const hierarchical = safeReport.separateMcsAllocation === true;
  const homologationLabels = hierarchical ? selfChosenHomologationLabels(choiceLookup) : null;
  const credits = safeReport.subtotals;
  const safeData = asRecord(data);
  const selected = safeReport.selected;
  const personalInfo = asRecord(safeData.personal_info);
  const graduation = asRecord(selected.graduation);
  const internship = asRecord(selected.internship);
  const internshipSelected = booleanValue(
    coalesce(internship.selected, safeData.internship),
  );
  const externalActive = booleanValue(safeData.external_courses) === true;
  const summaryEyebrow =
    labels.summaryEyebrow ?? "CYBR Program of Examinations";
  const summaryTitle =
    labels.summaryTitle ?? "Form 1: CYBR Program of Examinations";

  const mcsRows = [
    ...selected.mcsElectiveCourses.map((course) =>
      typedCourseRow("IAM/CSE course", course),
    ),
    ...manualRows(hierarchical ? "Other IAM/CSE course" : "Other M&CS course", selected.mcsRows),
    ...selected.invalidMcsCourses.map((course) =>
      typedCourseRow("Not counted", course, "summary-row--not-counted"),
    ),
  ];
  const freeRows = [
    ...manualRows("Free elective", selected.freeElectiveRows),
    ...(hierarchical ? [] : manualRows("Homologation", selected.homologationRows)),
  ];
  const internshipDetails = `
    ${renderDetailsTable([
      ["Included", yesNo(coalesce(internship.selected, safeData.internship))],
      ...(internshipSelected ? [["Supervisor", coalesce(internship.supervisor, safeData.internship_supervisor)]] : []),
    ])}
    ${internshipSelected && internship.course ? renderCourseTable([internship.course], "") : ""}
  `;

  return `
    <article class="summary-report summary-report--cybr">
      <header class="summary-header">
        <div>
          <p class="eyebrow">${escapeHtml(summaryEyebrow)}</p>
          <h2>${escapeHtml(summaryTitle)}</h2>
          <p class="summary-generated-on">Generated on ${escapeHtml(formatCurrentDate())}</p>
        </div>
        <div class="summary-actions">
          <button type="button" class="print-button" data-print-report>Print / Save as PDF</button>
        </div>
      </header>

      <section class="summary-section">
        <h3>Student and graduation information</h3>
        ${renderDetailsTable([
          ["Name", personalInfo.name],
          ["Student ID", personalInfo.id],
          ["Month and year of enrollment", formatMonthYear(personalInfo.enrollment)],
          ...graduationClusterDetails(safeData, choiceLookup),
          ["Updates a previously approved program", yesNo(safeData.previous)],
        ])}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>Mandatory components</h3>
        ${renderCourseTable(
          selected.mandatoryFixedCourses,
          "No mandatory components were reported.",
        )}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>Graduation courses</h3>
        ${hierarchical ? "" : '<p class="summary-footnote">The applicable course code depends on whether the graduation project is carried out through M&amp;CS or Electrical Engineering.</p>'}
        ${renderCourseTable(
          graduation.courses,
          "No fixed graduation courses were reported.",
        )}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>Cybersecurity electives</h3>
        ${hierarchical ? renderAllocationNote(credits.cybrElectives, credits.cybrElectivesExcess, "Cybersecurity electives") : ""}
        ${renderCourseTable(
          hierarchical
            ? [...selected.requiredCybrElectiveCourses, ...selected.invalidCybrCourses]
            : selected.requiredCybrElectiveCourses,
          "No Cybersecurity electives selected.",
        )}
      </section>

      ${hierarchical ? "" : `<section class="summary-section summary-section--allow-break">
        <h3>Additional Cybersecurity electives in free-elective space</h3>
        ${renderCourseTable(
          selected.excessCybrElectiveCourses,
          "No additional Cybersecurity electives selected.",
        )}
      </section>`}

      <section class="summary-section summary-section--allow-break">
        <h3>${hierarchical ? "IAM/CSE courses" : "Mathematics &amp; Computer Science electives"}</h3>
        ${hierarchical ? renderAllocationNote(credits.mcsElectivesRequired, credits.mcsElectivesExcess, "IAM/CSE courses") : ""}
        ${renderReportTable(
          ["Type", "Course code", "Course title", "Credits"],
          mcsRows,
          hierarchical ? "No listed or manually entered IAM/CSE courses." : "No M&CS courses selected.",
          "summary-table--course-data summary-table--completion",
        )}
        ${hierarchical ? `<h4>Internship</h4>${internshipDetails}` : ""}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>Free electives and homologation</h3>
        ${renderDetailsTable([
          ["Homologation included", yesNo(safeData.homologation)],
          ...(booleanValue(safeData.homologation) === true
            ? [[homologationLabels?.choice ?? "Self-chosen homologation included", yesNo(safeData.self_chosen_homologation)]]
            : []),
        ])}
        ${renderReportTable(
          ["Type", "Course code", "Course title", "Credits"],
          freeRows,
          hierarchical ? "No other free electives entered." : "No free electives or homologation courses entered.",
          "summary-table--course-data summary-table--completion",
        )}
        ${hierarchical ? renderHomologationTable(selected.homologationRows) : ""}
      </section>

      ${hierarchical ? "" : `<section class="summary-section">
        <h3>Internship</h3>
        ${internshipDetails}
      </section>`}

      ${report.externalCourses ? renderExternalCourseSection(report.externalCourses) : `
        <section class="summary-section">
          <h3>External university courses</h3>
          ${renderDetailsTable([
            ["External university courses declared", yesNo(safeData.external_courses)],
            ...(externalActive
              ? [
                  ["University / institution", safeData.external_course_institutions],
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
          [
            "Changes to the previously approved program",
            booleanValue(safeData.previous) === true
              ? safeData.changes
              : undefined,
          ],
          [
            homologationLabels?.motivation ?? "Motivation for self-chosen homologation courses",
            booleanValue(safeData.self_chosen_homologation) === true
              ? safeData.homologation_motivation
              : undefined,
          ],
          [
            "Additional notes for the Examination Committee",
            safeData.committee_notes,
          ],
        ])}
      </section>

      <section class="summary-section">
        <h3>Credits subtotals</h3>
        ${hierarchical
          ? renderCreditSubtotalTable(credits, CREDIT_SUBTOTALS)
          : renderCreditSubtotalTable(credits, SUMMARY_SUBTOTAL_ROWS, { hierarchical: false })}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>Validation results</h3>
        ${renderValidationList(
          compactCybrSummaryValidations(
            visibleReportValidations(safeReport, hierarchical),
            hierarchical,
          ),
          "No validation results were reported.",
        )}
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

export function compactCybrSummaryValidations(validations, hierarchical = false) {
  return asArray(validations).filter((validation) => {
    if (validationStatus(validation) !== "success") return true;
    const label = String(asRecord(validation).label ?? "");
    return SIDEBAR_ALWAYS_VISIBLE.has(label) || (hierarchical && label === "Mandatory components");
  });
}

function normalizeReport(report) {
  const source = asRecord(report);
  const sourceSubtotals = asRecord(source.subtotals);
  const sourceSelected = asRecord(source.selected);
  const sourceRules = asRecord(source.rules);

  return {
    ...source,
    rules: {
      programmeTarget: numericCredits(sourceRules.programmeTarget),
      mandatoryCredits: numericCredits(sourceRules.mandatoryCredits),
      cybrElectiveMinimum: numericCredits(sourceRules.cybrElectiveMinimum),
      mcsMinimum: numericCredits(sourceRules.mcsMinimum),
      freeElectiveSpaceMinimum: numericCredits(
        sourceRules.freeElectiveSpaceMinimum,
      ),
      homologationMaximum: numericCredits(
        sourceRules.homologationMaximum,
      ),
    },
    subtotals: Object.fromEntries(
      [...Object.keys(sourceSubtotals), ...SUMMARY_SUBTOTAL_ROWS.map(([key]) => key)].map(key => [
        key,
        numericCredits(sourceSubtotals[key]),
      ]),
    ),
    selected: {
      mandatoryFixedCourses: asArray(sourceSelected.mandatoryFixedCourses),
      graduation: asRecord(sourceSelected.graduation),
      cybrElectiveCourses: asArray(sourceSelected.cybrElectiveCourses),
      requiredCybrElectiveCourses: asArray(
        sourceSelected.requiredCybrElectiveCourses,
      ),
      excessCybrElectiveCourses: asArray(
        sourceSelected.excessCybrElectiveCourses,
      ),
      invalidCybrCourses: asArray(sourceSelected.invalidCybrCourses),
      mcsElectiveCourses: asArray(sourceSelected.mcsElectiveCourses),
      invalidMcsCourses: asArray(sourceSelected.invalidMcsCourses),
      mcsRows: asArray(sourceSelected.mcsRows),
      homologationRows: asArray(sourceSelected.homologationRows),
      freeElectiveRows: asArray(sourceSelected.freeElectiveRows),
      internship: asRecord(sourceSelected.internship),
      duplicates: asArray(sourceSelected.duplicates),
    },
    validations: asArray(source.validations),
  };
}

function renderAllocationNote(allocated, excess, category) {
  if (!(excess > 0)) return "";
  return `<p class="summary-inline-detail">${escapeHtml(formatCredits(allocated))} count towards ${escapeHtml(category)}. The additional ${escapeHtml(formatCredits(excess))} count towards the free-elective space.</p>`;
}

function renderCourseTable(
  courses,
  emptyText,
  modifier = "summary-table--three-course",
) {
  return renderReportTable(
    ["Course code", "Course title", "Credits"],
    asArray(courses).map(course => courseRow(
      course,
      course.counted === false ? "summary-row--not-counted" : "",
    )),
    emptyText,
    `summary-table--course-data ${modifier}`,
  );
}

function courseRow(course, className = "") {
  return {
    cells: [courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)],
    className,
  };
}

function typedCourseRow(type, course, className = "") {
  return {
    cells: [
      type,
      courseReviewCell(course, courseCode(course)),
      courseTitle(course),
      courseCredits(course),
    ],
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
    className: manualRowIsCounted(row)
      ? ""
      : "summary-row--not-counted",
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
  if (item.validCredits === false) {
    return parsed === null ? "Not counted" : `${formatCredits(parsed)} (not counted)`;
  }
  return parsed === null ? displayText(rawValue) : formatCredits(parsed);
}

function courseCode(course) {
  const item = asRecord(course);
  return String(
    coalesce(
      item.displayCode,
      item.value,
      item.code,
      item.normalizedCode,
      "",
    ),
  )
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
    ? label.replace(
        new RegExp(`^${escapeRegExp(code)}\\s*[-:]?\\s*`, "i"),
        "",
      ).trim()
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
