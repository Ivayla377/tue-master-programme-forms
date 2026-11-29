// Renders ES credit panels and printable programme summaries.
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
  formatReportCell,
  formatText,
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
import {
  DEFAULT_ES_CONFIG,
  esSectionLabels,
  resolveEsRoute,
  resolveEsRules,
} from "./form-config.js";

const PANEL_SUBTOTAL_ROWS = [
  ["commonMandatory", "Common mandatory courses"],
  ["streamMandatory", "Stream mandatory courses"],
  ["streamElectivesRequired", "Stream electives (required)"],
  ["freeElectiveRows", "Entered free electives"],
  ["homologation", "Homologation"],
  ["internship", "Internship"],
  ["freeElectiveSpace", "Free-elective space total"],
  ["graduationPhase", "Graduation phase"],
  ["total", "Total credits"],
];

const SUMMARY_SUBTOTAL_ROWS = [
  ["commonMandatory", "Common mandatory courses"],
  ["streamMandatory", "Selected-stream mandatory courses"],
  ["streamElectivesRequired", "Stream electives (required)"],
  ["streamElectivesExcess", "Additional stream electives in free space"],
  ["freeElectiveRows", "Entered free electives"],
  ["homologation", "Homologation courses"],
  ["internship", "Internship"],
  ["preparationProject", "Preparation graduation project"],
  ["graduationProject", "Graduation project"],
  ["total", "Overall program total"],
];

const SUBTOTAL_ALIASES = {
  commonMandatory: ["commonMandatory", "common", "commonMandatoryCredits"],
  streamMandatory: ["streamMandatory", "streamMandatoryCredits"],
  streamElectivesSelected: [
    "streamElectivesSelected",
    "selectedStreamElectiveCredits",
    "streamElectiveCredits",
  ],
  streamElectivesRequired: [
    "streamElectivesRequired",
    "requiredStreamElectiveCredits",
  ],
  streamElectivesExcess: [
    "streamElectivesExcess",
    "excessStreamElectiveCredits",
  ],
  freeElectiveRows: ["freeElectiveRows", "manualFreeElectiveCredits", "freeRows"],
  assignedHomologation: ["assignedHomologation", "assignedHomologationCredits"],
  selfChosenHomologation: ["selfChosenHomologation", "selfChosenHomologationCredits"],
  homologation: ["homologation", "homologationCredits"],
  internship: ["internship", "internshipCredits"],
  freeElectiveSpace: ["freeElectiveSpace", "freeElectiveSpaceCredits", "freeSpace"],
  preparationProject: ["preparationProject", "preparationProjectCredits"],
  graduationProject: ["graduationProject", "graduationProjectCredits"],
  graduationPhase: ["graduationPhase", "graduationPhaseCredits"],
  mandatoryAndGraduation: ["mandatoryAndGraduation", "mandatoryAndGraduationCredits"],
  total: ["total", "totalCredits"],
};

const STREAM_LABELS = Object.fromEntries(
  DEFAULT_ES_CONFIG.streams.map(({ value, label }) => [value, label]),
);

function creditSubtotalRows(report, academicYear, { showGraduationBreakdown = true } = {}) {
  const labels = esSectionLabels(report.route, academicYear);
  return [
    ["commonMandatory", labels.mandatory],
    ...(report.route?.usesStreams === false ? [] : [["streamMandatory", labels.specializationMandatory]]),
    ["streamElectivesRequired", labels.electives],
    ["freeElectiveSpace", "Free-elective space", [
      ["streamElectivesExcess", labels.excessElectives],
      ["freeElectiveRows", "Free electives"],
      ["homologation", "Homologation"],
      ["internship", "Internship"],
    ]],
    ["graduationPhase", "Graduation phase", showGraduationBreakdown ? [
      ["preparationProject", "Preparation graduation project"],
      ["graduationProject", "Graduation project"],
      ["additionalGraduation", "Other graduation components"],
    ] : []],
  ];
}

export function renderEsEctsPanel(report, labels = {}) {
  const safeReport = normalizeReport(report);
  const academicYear = labels.year ?? safeReport.academicYear;
  const hierarchical = academicYear === "2026-2027";
  const validations = selectEsSidebarValidations(visibleReportValidations(safeReport, hierarchical), hierarchical);
  return renderSharedEctsPanel(
    {
      ...safeReport,
      validations,
      hasWarnings: validations.some((validation) => validationStatus(validation) === "warning"),
    },
    hierarchical
      ? creditSubtotalRows(safeReport, academicYear, { showGraduationBreakdown: false })
      : visibleSubtotalRows(PANEL_SUBTOTAL_ROWS, safeReport),
    { hierarchical },
  );
}

const SIDEBAR_ALWAYS_VISIBLE = new Set([
  "Study track",
  "Specialization electives",
  "Specialization selection",
  "Stream selection",
  "Stream electives",
  "Free elective space",
  "Total credits",
]);

const SIDEBAR_ERROR_ONLY = new Set([
  "Specialization-elective eligibility",
  "Course incompatibilities",
  "Stream-elective eligibility",
]);

const SIDEBAR_EXCEPTION_ONLY = new Set([
  "Form version",
  "Double counting",
  "Stale stream selections",
  "Stale specialization selections",
  "University of Twente secondary enrollment",
  "Seminar scheduling",
]);

const GRADUATION_LABELS = new Set(["Preparation project", "Graduation project", "Graduation phase"]);
const CURRENT_SIDEBAR_ERROR_ONLY = new Set([
  "Common mandatory courses",
  "Edge Intelligence mandatory courses",
  "Manual elective rows",
  "Internship selection",
  "External course information",
]);

export function selectEsSidebarValidations(validations, current = false) {
  const items = asArray(validations);
  const homologationErrors = items.filter((validation) => {
    const label = String(asRecord(validation).label ?? "");
    return validationStatus(validation) === "error"
      && (current ? label === "Homologation maximum" : !label.endsWith("choice")
        && (label.startsWith("Homologation") || label.startsWith("Self-chosen homologation")));
  });

  const visible = items.filter((validation) => {
    const label = String(asRecord(validation).label ?? "");
    if (label.startsWith("Homologation") || label.startsWith("Self-chosen homologation")) {
      return false;
    }
    if (SIDEBAR_ALWAYS_VISIBLE.has(label)) return true;
    if (SIDEBAR_ERROR_ONLY.has(label) || (current && CURRENT_SIDEBAR_ERROR_ONLY.has(label))) {
      return validationStatus(validation) === "error";
    }
    return SIDEBAR_EXCEPTION_ONLY.has(label);
  });

  if (homologationErrors.length > 0) {
    visible.push({
      label: "Homologation",
      status: "error",
      detail: [...new Set(homologationErrors.map((validation) =>
        String(asRecord(validation).detail ?? "").trim()).filter(Boolean))].join(" "),
    });
  }
  if (current) {
    const graduation = items.filter((item) => GRADUATION_LABELS.has(item.label));
    if (graduation.some((item) => validationStatus(item) === "error")) {
      visible.push(compactGraduationValidation(graduation, { current }));
    }
  }

  return visible;
}

export function renderEsSummary(report, data, choiceLookup, labels = {}) {
  const config = choiceLookup?.esConfig ?? DEFAULT_ES_CONFIG;
  const safeReport = normalizeReport(report);
  const safeData = asRecord(data);
  const route = safeReport.route ?? resolveEsRoute(safeData, config);
  const rules = safeReport.rules ?? resolveEsRules(safeData, config);
  const academicYear = labels.year ?? safeReport.academicYear ?? config.academicYear;
  const current = academicYear === "2026-2027";
  const homologationLabels = current ? selfChosenHomologationLabels(choiceLookup) : null;
  const sectionLabels = esSectionLabels(route, academicYear);
  const selected = safeReport.selected;
  const personalInfo = asRecord(safeData.personal_info);
  const summaryEyebrow = labels.summaryEyebrow ?? "ES Program of Examinations";
  const summaryTitle = labels.summaryTitle ?? "Form 1: ES Program of Examinations";
  const generatedOn = formatCurrentDate();

  const streamSelection = selected.stream ?? (current ? undefined : safeData.stream);
  const streamLabel = choiceLabel(
    choiceLookup,
    "stream",
    streamSelection,
    STREAM_LABELS,
    "Not selected",
  );
  const streamElectiveRows = [
    ...selected.requiredStreamElectiveCourses.map((course) => ({
      cells: [courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)],
    })),
    ...selected.invalidStreamElectiveCourses.map((course) => ({
      cells: [courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)],
      className: "summary-row--not-counted",
    })),
    ...selected.staleStreamElectiveCourses.map((course) => ({
      cells: [courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)],
      className: "summary-row--not-counted",
    })),
  ];

  const homologationState = booleanValue(safeData.homologation);
  const selfChosenState = booleanValue(safeData.self_chosen_homologation);
  const freeElectiveRows = reportRowsOrEnteredRows(
    selected.freeElectiveRows,
    safeData.free_electives,
  );
  const homologationRows = homologationState === false
    ? []
    : reportRowsOrEnteredRows(
      selected.homologationRows,
      safeData.homologation_courses,
    );
  const freeSpaceRows = [
    ...selected.excessStreamElectiveCourses.map((course) => ({
      cells: [
        sectionLabels.additionalElective,
        courseReviewCell(course, courseCode(course)),
        courseTitle(course),
        courseCredits(course),
      ],
    })),
    ...manualSummaryRows("Free elective", freeElectiveRows),
    ...(current ? [] : manualSummaryRows("Homologation", homologationRows)),
  ];
  const hasHomologationCourses = homologationRows.length > 0;
  const hasSelfChosenHomologationCourses = selfChosenState === true
    && homologationRows.length > 0;

  const internship = asRecord(selected.internship);
  const internshipSelected = booleanValue(coalesce(internship.selected, safeData.internship));
  const internshipSupervisor = coalesce(internship.supervisor, safeData.internship_supervisor);

  const preparationCourses = courseArray(selected.preparationProject);
  const graduationCourses = courseArray(selected.graduationProject);
  if (preparationCourses.length === 0) {
    preparationCourses.push(...fallbackProjectCourses(
      "preparation",
      config,
    ));
  }
  if (graduationCourses.length === 0) {
    graduationCourses.push(...fallbackProjectCourses(
      "graduation",
      config,
    ));
  }
  const previousState = booleanValue(safeData.previous);
  const externalState = booleanValue(safeData.external_courses);
  const selectedExternalCourse = selected.streamElectiveCourses.some(
    (course) => config.externalCourseCodes.has(normalizeCourseCode(course)),
  );
  const externalCourseDisplayCodes =
    config.externalCourseDisplayCodes.join(", ");
  const externalDetailsEntered = hasAnyText([
    safeData.external_course_institutions,
    safeData.external_course_links,
    safeData.external_course_motivation,
    safeData.external_course_overlap,
  ]);
  const externalDetailsActive = externalState === true
    || selectedExternalCourse
    || (externalState === null && externalDetailsEntered);
  const selfChosenDetailsActive = selfChosenState === true;
  const updateDetailsActive = previousState === true
    || (previousState === null && hasText(safeData.changes));
  return `
    <article class="summary-report summary-report--es">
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
        <h3>Student and graduation information</h3>
        ${current && route.usesStreams ? `
          <p class="summary-inline-detail">Selected specialization: <b>${formatText(streamLabel)}</b></p>
        ` : ""}
        ${renderDetailsTable([
          ["Name", personalInfo.name],
          ["Student ID", personalInfo.id],
          ["Month and year of enrollment", formatMonthYear(personalInfo.enrollment)],
          ...(config.routes.length > 1 ? [["Study track", route.label]] : []),
          ...graduationClusterDetails(safeData, choiceLookup),
          ["Updates a previously approved program", yesNo(safeData.previous)],
        ])}
      </section>

      <section class="summary-section">
        <h3>${escapeHtml(sectionLabels.mandatory)}</h3>
        ${renderCourseTable(selected.commonMandatoryCourses, "No common mandatory courses were reported.")}
      </section>

      ${route.usesStreams ? `<section class="summary-section">
        <h3>${current ? sectionLabels.specializationMandatory : "Selected stream and mandatory courses"}</h3>
        ${current ? "" : `<p class="summary-inline-detail"><strong>Selected stream:</strong> ${formatText(streamLabel)}</p>`}
        ${renderCourseTable(selected.streamMandatoryCourses, `No ${sectionLabels.specializationMandatory.toLowerCase()} were reported.`)}
      </section>` : ""}

      <section class="summary-section summary-section--allow-break">
        <h3>${escapeHtml(sectionLabels.electives)}</h3>
        <p class="summary-inline-detail">
          <strong>Allocated:</strong> ${escapeHtml(formatCredits(safeReport.subtotals.streamElectivesRequired))} / ${escapeHtml(formatCredits(rules.streamElectiveTarget))}
        </p>
        ${renderReportTable(
          ["Course code", "Course title", "Credits"],
          streamElectiveRows,
          `No ${sectionLabels.electives.toLowerCase()} selected.`,
          "summary-table--course-data summary-table--three-course",
        )}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>Free electives and homologation</h3>
        ${renderDetailsTable([
          ["Homologation included", yesNo(safeData.homologation)],
          ...(homologationState === true
            ? [[homologationLabels?.choice ?? "Self-chosen homologation included", yesNo(safeData.self_chosen_homologation)]]
            : []),
        ])}
        ${renderReportTable(
          ["Type", "Course code", "Course title", "Credits"],
          freeSpaceRows,
          current ? "No other free electives entered." : "No free-elective or homologation rows entered.",
          "summary-table--course-data summary-table--es-free-space",
        )}
        ${current ? renderHomologationTable(homologationRows) : ""}
      </section>

      <section class="summary-section">
        <h3>Internship</h3>
        ${renderDetailsTable([
          ["Included", yesNo(coalesce(internship.selected, safeData.internship))],
          ...(internshipSelected === true
            ? [
                ["Supervisor (if known)", internshipSupervisor],
              ]
            : []),
        ])}
      </section>

      <section class="summary-section">
        <h3>Preparation and graduation projects</h3>
        ${renderReportTable(
          ["Component", "Course code", "Course title", "Credits"],
          [
            ...preparationCourses.map((course) => ({ cells: ["Preparation graduation project", courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)] })),
            ...graduationCourses.map((course) => ({ cells: ["Graduation project", courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)] })),
            ...selected.additionalGraduationCourses.map((course) => ({ cells: ["Mandatory graduation course", courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)] })),
          ],
          "No valid fixed graduation courses were reported.",
          "summary-table--course-data summary-table--completion",
        )}
        ${renderInvalidGraduationSelections(selected.invalidGraduationSelections)}
      </section>

      ${report.externalCourses ? renderExternalCourseSection(report.externalCourses) : `
        <section class="summary-section">
          <h3>External university courses</h3>
          ${renderDetailsTable([
            ["External university courses declared", yesNo(safeData.external_courses)],
            ...(selectedExternalCourse
              ? [[`External-course evidence required by selected ${externalCourseDisplayCodes}`, "Yes"]]
              : []),
            ...(externalDetailsActive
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

      <section class="summary-section">
        <h3>Changes, motivations and notes</h3>
        ${renderNotes([
          ...(updateDetailsActive ? [["Changes to the previously approved program", safeData.changes]] : []),
          ...(selfChosenDetailsActive ? [[homologationLabels?.motivation
            ?? "Motivation for self-chosen homologation courses", safeData.homologation_motivation]] : []),
          ["Additional notes for the Examination Committee", safeData.committee_notes],
        ])}
      </section>

      <section class="summary-section">
        <h3>Credits subtotals</h3>
        ${current
          ? renderCreditSubtotalTable(safeReport.subtotals, creditSubtotalRows(safeReport, academicYear))
          : renderSubtotalsTable(safeReport)}
      </section>

      <section class="summary-section summary-section--allow-break">
        <h3>Validation results</h3>
        ${renderValidationList(compactEsSummaryValidations(visibleReportValidations(safeReport, current), {
          current,
          hasHomologation: hasHomologationCourses,
          hasSelfChosenHomologation: hasSelfChosenHomologationCourses,
          hasExternalCourses: report.externalCourses?.active ?? externalDetailsActive,
          graduationCredits: config.rules.graduationPhaseCredits,
          homologationMaximum: config.rules.homologationMaximum,
        }), "No validation results were reported.")}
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

export function compactEsSummaryValidations(validations, options = {}) {
  const items = asArray(validations);
  const ordinary = [];
  const homologation = [];
  const selfChosen = [];
  const graduation = [];

  for (const validation of items) {
    const label = String(asRecord(validation).label ?? "");
    if (label.startsWith("Self-chosen homologation")) {
      selfChosen.push(validation);
    } else if (label.startsWith("Homologation")) {
      homologation.push(validation);
    } else if (GRADUATION_LABELS.has(label)) {
      graduation.push(validation);
    } else if (label === "Stream mandatory courses" || label === "Specialization mandatory courses") {
      continue;
    } else if ([
      "Manual elective rows",
      "Internship selection",
    ].includes(label) && (!options.current || validationStatus(validation) === "success")) {
      continue;
    } else if (label === "Program coherence review") {
      continue;
    } else if (label === "Course incompatibilities"
      && validationStatus(validation) !== "error") {
      continue;
    } else if (label === "External course information"
      && !options.hasExternalCourses
      && validationStatus(validation) !== "error") {
      continue;
    } else {
      ordinary.push(validation);
    }
  }

  if (graduation.length > 0) {
    const graduationValidation = compactGraduationValidation(
      graduation,
      options,
    );
    const totalIndex = ordinary.findIndex((validation) =>
      String(asRecord(validation).label ?? "") === "Total credits");
    ordinary.splice(totalIndex < 0 ? ordinary.length : totalIndex, 0, graduationValidation);
  }
  if (options.current) {
    const limit = homologation.find((item) =>
      item.label === "Homologation maximum" && validationStatus(item) === "error");
    if (limit) ordinary.push({ ...limit, label: "Homologation" });
  } else if (options.hasHomologation && homologation.length > 0) {
    ordinary.push(compactValidationGroup(
      "Homologation",
      homologation,
      `Selection, course entries and the limit of ${formatCredits(
        options.homologationMaximum
          ?? DEFAULT_ES_CONFIG.rules.homologationMaximum,
        "credits",
      )} are valid.`,
    ));
  }
  if (!options.current && options.hasSelfChosenHomologation && selfChosen.length > 0) {
    ordinary.push(compactValidationGroup(
      "Self-chosen homologation",
      selfChosen,
      "Selection, course entries, motivation and course-count limit are valid.",
    ));
  }

  return ordinary;
}

function compactGraduationValidation(
  validations,
  { current = false, graduationCredits = DEFAULT_ES_CONFIG.rules.graduationPhaseCredits } = {},
) {
  if (current) {
    const phase = validations.find((item) => item.label === "Graduation phase");
    const issues = validations.filter((item) => item !== phase && validationStatus(item) === "error")
      .map((item) => `${item.label}: ${item.detail}`);
    const detail = [phase?.detail, ...issues].filter(Boolean);
    return {
      label: "Graduation phase",
      status: issues.length ? "error" : validationStatus(phase),
      detail: detail.reduce((message, part) =>
        message ? `${message}${message.endsWith(".") ? " " : ". "}${part}` : part, ""),
    };
  }
  return compactValidationGroup(
    "Graduation phase",
    validations,
    `The two fixed graduation courses total ${formatCredits(graduationCredits, "credits")}.`,
  );
}

function compactValidationGroup(label, validations, successDetail) {
  const statuses = validations.map(validationStatus);
  const status = statuses.includes("error")
    ? "error"
    : statuses.includes("warning")
      ? "warning"
      : "success";
  const relevant = validations.filter((validation) => validationStatus(validation) === status);
  const detail = status === "success"
    ? successDetail
    : [...new Set(relevant.map((validation) =>
      String(asRecord(validation).detail ?? "").trim()).filter(Boolean))].join(" ");
  return { label, status, detail };
}

function normalizeReport(report) {
  const source = asRecord(report);
  const sourceSubtotals = asRecord(source.subtotals);
  const subtotals = Object.fromEntries(
    Object.entries(SUBTOTAL_ALIASES).map(([key, aliases]) => [
      key,
      numericCredits(coalesce(...aliases.map((alias) => sourceSubtotals[alias]))),
    ]),
  );
  const sourceSelected = asRecord(source.selected);
  subtotals.additionalGraduation = subtotals.graduationPhase - subtotals.preparationProject - subtotals.graduationProject;
  const validations = asArray(source.validations);
  const hasErrors = typeof source.hasErrors === "boolean"
    ? source.hasErrors
    : validations.some((validation) => validationStatus(validation) === "error");
  const hasWarnings = typeof source.hasWarnings === "boolean"
    ? source.hasWarnings
    : validations.some((validation) => validationStatus(validation) === "warning");

  return {
    ...source,
    subtotals,
    selected: {
      ...sourceSelected,
      commonMandatoryCourses: arrayFromAliases(sourceSelected, ["commonMandatoryCourses", "commonCourses", "coreCourses"]),
      stream: coalesce(sourceSelected.stream, sourceSelected.selectedStream),
      streamMandatoryCourses: arrayFromAliases(sourceSelected, ["streamMandatoryCourses", "mandatoryStreamCourses"]),
      streamElectiveCourses: arrayFromAliases(sourceSelected, ["streamElectiveCourses", "streamElectives"]),
      requiredStreamElectiveCourses: arrayFromAliases(
        sourceSelected,
        ["requiredStreamElectiveCourses", "streamElectiveCourses", "streamElectives"],
      ),
      excessStreamElectiveCourses: arrayFromAliases(
        sourceSelected,
        ["excessStreamElectiveCourses", "additionalStreamElectiveCourses"],
      ),
      invalidStreamElectiveCourses: arrayFromAliases(sourceSelected, ["invalidStreamElectiveCourses", "invalidStreamElectives"]),
      staleStreamElectiveCourses: arrayFromAliases(sourceSelected, ["staleStreamElectiveCourses", "ignoredStreamElectiveCourses"]),
      freeElectiveRows: arrayFromAliases(sourceSelected, ["freeElectiveRows", "freeRows"]),
      assignedHomologationRows: arrayFromAliases(sourceSelected, ["assignedHomologationRows", "assignedHomologationCourses"]),
      selfChosenHomologationRows: arrayFromAliases(sourceSelected, ["selfChosenHomologationRows", "selfChosenHomologationCourses"]),
      homologationRows: arrayFromAliases(sourceSelected, ["homologationRows", "homologationCourses"]),
      internship: coalesce(sourceSelected.internship, {}),
      preparationProject: coalesce(sourceSelected.preparationProject, sourceSelected.preparationCourse),
      graduationProject: coalesce(sourceSelected.graduationProject, sourceSelected.masterProject),
      additionalGraduationCourses: arrayFromAliases(sourceSelected, ["additionalGraduationCourses"]),
      invalidGraduationSelections: arrayFromAliases(sourceSelected, ["invalidGraduationSelections"]),
    },
    validations,
    hasErrors,
    hasWarnings,
  };
}

function renderSubtotalsTable(report) {
  return `
    <table class="summary-table summary-table--subtotals">
      <tbody>
        ${visibleSubtotalRows(SUMMARY_SUBTOTAL_ROWS, report).map(([key, label]) => `
          <tr${key === "total" ? ' class="summary-row--group"' : ""}>
            <th scope="row">${escapeHtml(label)}</th>
            <td>${escapeHtml(formatCredits(report.subtotals[key]))}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function visibleSubtotalRows(rows, report) {
  const sectionLabels = esSectionLabels(report.route);
  return rows.filter(
    ([key]) => (key !== "streamElectivesExcess" || report.subtotals.streamElectivesExcess > 0)
      && (key !== "streamMandatory" || report.route?.usesStreams !== false),
  ).map(([key, label]) => [key, {
    commonMandatory: sectionLabels.mandatory,
    streamElectivesRequired: `${sectionLabels.electives} (required)`,
    streamElectivesExcess: sectionLabels.excessElectives,
  }[key] ?? label]);
}

function renderCourseTable(courses, emptyText, modifier = "summary-table--three-course") {
  return renderReportTable(
    ["Course code", "Course title", "Credits"],
    asArray(courses).map((course) => ({
      cells: [courseReviewCell(course, courseCode(course)), courseTitle(course), courseCredits(course)],
    })),
    emptyText,
    `summary-table--course-data ${modifier}`,
  );
}

function manualSummaryRows(type, rows) {
  return asArray(rows).map((row) => ({
    cells: [type, courseReviewCell(row, courseCode(row)), courseTitle(row, "Not entered"), manualCredits(row)],
    className: manualRowIsValid(row) ? "" : "summary-row--not-counted",
  }));
}

function reportRowsOrEnteredRows(reportRows, enteredRows) {
  const reported = asArray(reportRows);
  if (reported.length > 0) return reported;
  return asArray(enteredRows)
    .filter(hasEnteredManualRow)
    .map((row) => ({ ...asRecord(row), summaryOnly: true }));
}

function hasEnteredManualRow(row) {
  const item = asRecord(row);
  return hasAnyText([item.code, item.title, item.credits]);
}

function manualRowIsValid(row) {
  const item = asRecord(row);
  if (
    item.counted === false
    || item.validCredits === false
    || item.valid === false
    || item.isValid === false
    || item.complete === false
  ) return false;
  return true;
}

function manualCredits(row) {
  const item = asRecord(row);
  if (item.duplicate) return "Not counted (duplicate)";
  const rawValue = coalesceNonBlank(item.rawCredits, item.enteredCredits, item.credits);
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
  const value = coalesceNonBlank(item.credits, item.rawCredits);
  if (value === undefined) return "Not reported";
  const parsed = parseCreditValue(value);
  return parsed === null ? displayText(value) : formatCredits(parsed);
}

function fallbackProjectCourses(component, config) {
  const definition = config.graduationCourses;
  const code = component === "preparation"
    ? definition?.preparationCode
    : definition?.graduationCode;
  const metadata = config.courseCatalog[normalizeChoiceValue(code)];
  return metadata ? [{
    code: metadata.code,
    title: metadata.title,
    credits: metadata.credits,
  }] : [];
}

function normalizeCourseCode(course) {
  return courseCode(course).replace(/\s+/g, "").toLowerCase();
}

function renderInvalidGraduationSelections(selections) {
  const items = asArray(selections);
  if (items.length === 0) return "";
  const detail = items.map((selection) => {
    const item = asRecord(selection);
    const component = coalesce(item.pair, item.component, "project");
    const value = coalesce(item.value, item.code, selection);
    return `${displayText(component)}: ${displayText(value)}`;
  }).join("; ");
  return `<p class="summary-footnote"><strong>Ignored malformed project selections:</strong> ${escapeHtml(detail)}</p>`;
}

function choiceLabel(choiceLookup, questionName, value, fallbackLabels = {}, emptyLabel = "Not answered") {
  if (Array.isArray(value)) {
    if (value.length === 0) return emptyLabel;
    return value.map((entry) => choiceLabel(choiceLookup, questionName, entry, fallbackLabels, emptyLabel)).join(", ");
  }
  const item = asRecord(value);
  if (hasText(item.label)) return displayText(item.label);
  const rawValue = choiceValue(value);
  if (!hasText(rawValue)) return emptyLabel;
  const fallback = fallbackLabels[normalizeChoiceValue(rawValue)];
  if (fallback) return fallback;
  try {
    return choiceLookup?.getLabel?.(questionName, rawValue) ?? displayText(rawValue);
  } catch {
    return displayText(rawValue);
  }
}

function choiceValue(value) {
  if (Array.isArray(value)) return value;
  const item = asRecord(value);
  return coalesce(item.value, item.code, value);
}

function normalizeChoiceValue(value) {
  return String(value ?? "").trim().toLowerCase();
}

function yesNo(value) {
  const state = booleanValue(value);
  if (state === true) return "Yes";
  if (state === false) return "No";
  return hasText(value) ? displayText(value) : "Not answered";
}

function arrayFromAliases(record, aliases) {
  for (const alias of aliases) {
    if (Array.isArray(record[alias])) return record[alias];
  }
  return [];
}

function courseArray(value) {
  if (value === undefined || value === null || value === "") return [];
  return Array.isArray(value) ? [...value] : [value];
}

function hasAnyText(values) {
  return values.some(hasText);
}
