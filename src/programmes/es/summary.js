// Builds ES report content and renders its live credit panel.
import { formatCredits } from "../../shared/credit-utils.js";
import {
  asArray, asRecord, booleanValue, coalesce, displayText, graduationClusterDetails, hasText, numericCredits,
  renderEctsPanel as renderSharedEctsPanel, validationStatus, visibleReportValidations,
} from "../../shared/summary-rendering.js";
import {
  allocationGroup, allocationSection, courseCode, courseEntries, courseSection,
  excessCreditNote, externalCourseSection, generalInformationSection, homologationGroup, internshipGroup, legacyHomologationDetails,
  notesSection, reportDocument, reviewSections,
} from "../../shared/reporting/content.js";
import { renderReportHtml } from "../../shared/reporting/render-html.js";
import { DEFAULT_ES_CONFIG, esSectionLabels, resolveEsRoute, resolveEsRules } from "./form-config.js";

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
  "Listed homologation courses",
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

export function renderEsSummary(report, data, lookup, labels) {
  return renderReportHtml(buildEsReport(report, data, lookup, labels));
}

export function buildEsReport(report, data, lookup, labels = {}) {
  const config = lookup?.esConfig ?? DEFAULT_ES_CONFIG;
  const safe = normalizeReport(report);
  const { selected, subtotals: credits } = safe;
  const route = safe.route ?? resolveEsRoute(data, config);
  const rules = safe.rules ?? resolveEsRules(data, config);
  const year = labels.year ?? safe.academicYear ?? config.academicYear;
  const current = year === "2026-2027";
  const legacyHomologation = legacyHomologationDetails(data, lookup);
  const names = esSectionLabels(route, year);
  const stream = selected.stream ?? (current ? undefined : data.stream);
  const streamLabel = choiceLabel(lookup, "stream", stream, STREAM_LABELS, "Not selected");
  const homologationState = booleanValue(data.homologation);
  const homologation = homologationState === false ? [] : selected.homologationCourses
    ?? reportRowsOrEnteredRows(selected.homologationRows, data.homologation_courses);
  const freeRows = reportRowsOrEnteredRows(selected.freeElectiveRows, data.free_electives);
  const internship = {
    ...selected.internship,
    selected: coalesce(selected.internship.selected, data.internship),
    supervisor: coalesce(selected.internship.supervisor, data.internship_supervisor),
  };
  const preparation = courseArray(selected.preparationProject);
  const graduation = courseArray(selected.graduationProject);
  if (!preparation.length) preparation.push(...fallbackProjectCourses("preparation", config));
  if (!graduation.length) graduation.push(...fallbackProjectCourses("graduation", config));
  const externalState = booleanValue(data.external_courses);
  const externalRequired = selected.streamElectiveCourses.some((course) =>
    config.externalCourseCodes.has(normalizeCourseCode(course)));
  const externalDetails = externalState === true || externalRequired
    || (externalState === null && hasAnyText([
      data.external_course_institutions, data.external_course_links, data.external_course_motivation, data.external_course_overlap,
    ]));
  const previous = booleanValue(data.previous);
  const graduationSection = courseSection("Preparation and graduation projects", credits.graduationPhase, [
    ...courseEntries(preparation, "Preparation graduation project"),
    ...courseEntries(graduation, "Graduation project"),
    ...courseEntries(selected.additionalGraduationCourses, "Mandatory graduation course"),
  ], { categoryLabel: "Component", emptyText: "No valid fixed graduation courses were reported.",
    requirement: current ? rules.graduationPhaseCredits : undefined });
  graduationSection.blocks.push(...invalidGraduationSelections(selected.invalidGraduationSelections));

  return reportDocument({ ...labels, year }, "Form 1: ES Program of Examinations", [
    generalInformationSection(data, [
      ...(config.routes.length > 1 ? [["Study track", route.label]] : []),
      ...graduationClusterDetails(data, lookup),
    ], current && route.usesStreams ? [{ type: "text", label: "Selected specialization", text: streamLabel, valueBold: true }] : []),
    courseSection(names.mandatory, credits.commonMandatory, courseEntries(selected.commonMandatoryCourses), {
      requirement: current ? rules.commonMandatoryCredits : undefined,
    }),
    route.usesStreams ? courseSection(current ? names.specializationMandatory : "Selected stream and mandatory courses",
      credits.streamMandatory, courseEntries(selected.streamMandatoryCourses), {
        requirement: current ? rules.streamMandatoryCredits : undefined,
        before: current ? [] : [{ type: "text", label: "Selected stream", text: streamLabel }],
      }) : null,
    courseSection(names.electives, credits.streamElectivesRequired, courseEntries([
      ...selected.requiredStreamElectiveCourses, ...selected.invalidStreamElectiveCourses, ...selected.staleStreamElectiveCourses,
    ]), {
      requirement: current ? rules.streamElectiveTarget : undefined,
      selectedCredits: current ? credits.streamElectivesSelected : undefined,
      excessCredits: current ? credits.streamElectivesExcess : undefined,
      before: current ? [] : [
        { type: "text", label: "Allocated", text: `${formatCredits(credits.streamElectivesRequired)} / ${formatCredits(rules.streamElectiveTarget)}` },
      ],
    }),
    allocationSection("Free electives and homologation", credits.freeElectiveSpace, [
      allocationGroup(current ? names.excessElectives : names.additionalElective,
        credits.streamElectivesExcess, selected.excessStreamElectiveCourses, { omitWhenEmpty: year === "2026-2027" }),
      allocationGroup("Free electives", credits.freeElectiveRows, freeRows, { heading: "Free electives" }),
      homologationGroup(credits.homologation, homologation, data, { legacyRows: legacyHomologation.rows }),
      internshipGroup(credits.internship, internship, { supervisorLabel: current ? "Supervisor" : "Supervisor (if known)" }),
    ], current ? excessCreditNote("specialization electives", credits.streamElectivesExcess) : [], {
      requirement: current ? rules.freeElectiveSpaceTarget : undefined,
    }),
    graduationSection,
    externalCourseSection(report.externalCourses, data, {
      institutionLabel: "University / institution",
      evidence: externalRequired ? `External-course evidence required by selected ${config.externalCourseDisplayCodes.join(", ")}` : undefined,
      detailsActive: externalDetails,
    }),
    notesSection("Changes, motivations and notes", [
      ["Changes to the previously approved program", previous === true || (previous === null && hasText(data.changes)) ? data.changes : undefined],
      ...legacyHomologation.notes,
      ["Additional notes for the Examination Committee", data.committee_notes],
    ]),
    ...reviewSections(credits, current ? creditSubtotalRows(safe, year) : visibleSubtotalRows(SUMMARY_SUBTOTAL_ROWS, safe),
      compactEsSummaryValidations(visibleReportValidations(safe, current), {
        current,
        hasHomologation: homologation.length > 0,
        hasSelfChosenHomologation: legacyHomologation.selected && homologation.length > 0,
        hasExternalCourses: report.externalCourses?.active ?? externalDetails,
        graduationCredits: config.rules.graduationPhaseCredits,
        homologationMaximum: config.rules.homologationMaximum,
      }), { hierarchical: current, internshipSelected: current && internship.selected }),
  ]);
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

function invalidGraduationSelections(selections) {
  const items = asArray(selections);
  if (items.length === 0) return [];
  const detail = items.map((selection) => {
    const item = asRecord(selection);
    const component = coalesce(item.pair, item.component, "project");
    const value = coalesce(item.value, item.code, selection);
    return `${displayText(component)}: ${displayText(value)}`;
  }).join("; ");
  return [{ type: "text", label: "Ignored malformed project selections", text: detail, muted: true }];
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
