// Builds CYBR report content and renders its live credit panel.
import { formatCredits } from "../../shared/credit-utils.js";
import { programmeAcademicYear } from "../../shared/form-metadata.js";
import {
  asArray, asRecord, coalesce, graduationClusterDetails, numericCredits,
  renderEctsPanel as renderSharedEctsPanel, validationStatus, visibleReportValidations,
} from "../../shared/summary-rendering.js";
import {
  allocationGroup, allocationSection, courseEntries, courseSection, duplicateSection,
  externalCourseSection, generalInformationSection, homologationGroup, internshipGroup, legacyHomologationDetails, notesSection,
  reportDocument, reviewSections, yesNo,
} from "../../shared/reporting/content.js";
import { renderReportHtml } from "../../shared/reporting/render-html.js";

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

export function renderCybrSummary(report, data, lookup, labels) {
  return renderReportHtml(buildCybrReport(report, data, lookup, labels));
}

export function buildCybrReport(report, data, lookup, labels = {}) {
  const safe = normalizeReport(report);
  const current = safe.separateMcsAllocation === true;
  const homologation = legacyHomologationDetails(data, lookup);
  const year = labels.year ?? programmeAcademicYear(lookup);
  const { selected, subtotals: credits } = safe;
  const rules = report.rules ?? safe.rules;
  const mcsLabel = current ? "IAM/CSE courses" : "Mathematics & Computer Science electives";
  const cyberExcessLabel = current ? "Additional Cybersecurity electives" : "Additional Cybersecurity electives in free-elective space";
  const optionalGroup = { omitWhenEmpty: year === "2026-2027" };
  const internship = {
    ...selected.internship,
    selected: coalesce(selected.internship.selected, data.internship),
    supervisor: coalesce(selected.internship.supervisor, data.internship_supervisor),
  };
  const internshipDetails = internshipGroup(credits.internship, internship);
  const mcsGroups = [
    allocationGroup(current ? "Listed IAM/CSE courses" : "Listed M&CS courses", credits.mcsCourseElectives,
      [...selected.mcsElectiveCourses, ...selected.invalidMcsCourses], { heading: mcsLabel }),
    allocationGroup(current ? "Other IAM/CSE courses" : "Other M&CS courses", credits.manualMcsElectives, selected.mcsRows, optionalGroup),
  ];

  return reportDocument({ ...labels, year }, "Form 1: CYBR Program of Examinations", [
    generalInformationSection(data, graduationClusterDetails(data, lookup)),
    courseSection("Mandatory components", credits.mandatoryFixed, courseEntries(selected.mandatoryFixedCourses), {
      requirement: current ? rules.mandatoryCredits - rules.graduationCredits : undefined,
    }),
    courseSection("Graduation courses", credits.graduation, courseEntries(asArray(selected.graduation.courses)), {
      requirement: current ? rules.graduationCredits : undefined,
      before: current ? [] : [{ type: "text", muted: true, text: "The applicable course code depends on whether the graduation project is carried out through M&CS or Electrical Engineering." }],
    }),
    courseSection("Cybersecurity electives", credits.cybrElectives, courseEntries([
      ...selected.requiredCybrElectiveCourses, ...(current ? selected.invalidCybrCourses : []),
    ]), {
      before: current ? allocationNote(credits.cybrElectives, credits.cybrElectivesExcess, "Cybersecurity electives") : [],
      requirement: current ? rules.cybrElectiveMinimum : undefined,
      selectedCredits: current ? credits.cybrElectivesSelected : undefined,
      excessCredits: current ? credits.cybrElectivesExcess : undefined,
    }),
    current ? allocationSection(mcsLabel, credits.mcsElectivesRequired, [...mcsGroups, internshipDetails],
      allocationNote(credits.mcsElectivesRequired, credits.mcsElectivesExcess, mcsLabel), {
        requirement: rules.mcsMinimum, selectedCredits: credits.mcsElectives, excessCredits: credits.mcsElectivesExcess,
      }) : null,
    allocationSection("Free electives and homologation", credits.freeElectiveSpace, [
      allocationGroup(cyberExcessLabel, credits.cybrElectivesExcess, selected.excessCybrElectiveCourses, optionalGroup),
      ...(current
        ? [allocationGroup("Additional IAM/CSE electives", credits.mcsElectivesExcess, [], optionalGroup)]
        : [...mcsGroups, internshipDetails]),
      allocationGroup("Free electives", credits.manualFreeElectives, selected.freeElectiveRows, { heading: "Free electives" }),
      homologationGroup(credits.homologation, selected.homologationRows, data, { legacyRows: homologation.rows }),
    ], [], { requirement: current ? rules.freeElectiveSpaceMinimum : undefined }),
    externalCourseSection(report.externalCourses, data, { institutionLabel: "University / institution" }),
    duplicateSection(selected.duplicates),
    notesSection("Changes, motivations and notes", [
      ["Changes to the previously approved program", yesNo(data.previous) === "Yes" ? data.changes : undefined],
      ...homologation.notes,
      ["Additional notes for the Examination Committee", data.committee_notes],
    ]),
    ...reviewSections(credits, current ? CREDIT_SUBTOTALS : SUMMARY_SUBTOTAL_ROWS, compactCybrSummaryValidations(
      visibleReportValidations(safe, current), current,
    ), { hierarchical: current, internshipSelected: year === "2026-2027" && internship.selected }),
  ]);
}

function allocationNote(allocated, excess, category) {
  return excess > 0 ? [{
    type: "text",
    pdfHidden: true,
    text: `${formatCredits(allocated)} count towards ${category}. The additional ${formatCredits(excess)} count towards the free-elective space.`,
  }] : [];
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
