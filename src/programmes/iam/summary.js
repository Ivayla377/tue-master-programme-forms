// Builds IAM report content and renders its live credit panel.
import { formatCredits } from "../../shared/credit-utils.js";
import { roundCredits } from "../../shared/course-selection.js";
import { programmeAcademicYear } from "../../shared/form-metadata.js";
import {
  asArray, asRecord, coalesce, numericCredits,
  renderEctsPanel as renderSharedEctsPanel, validationStatus, visibleReportValidations,
} from "../../shared/summary-rendering.js";
import {
  allocationGroup, allocationSection, courseEntries, courseSection, courseTable, courseTitle, duplicateSection,
  excessCreditNote, externalCourseSection, generalInformationSection, homologationGroup, internshipGroup, legacyHomologationDetails, notesSection,
  reportDocument, reviewSections, yesNo,
} from "../../shared/reporting/content.js";
import { renderReportHtml } from "../../shared/reporting/render-html.js";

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

export function renderIamSummary(report, data, lookup, labels) {
  return renderReportHtml(buildIamReport(report, data, lookup, labels));
}

export function buildIamReport(report, data, lookup, labels = {}) {
  const safe = normalizeReport(report);
  const { selected, subtotals: credits } = safe;
  const isQst = safe.track.isQst;
  const current = Boolean(report.selected?.graduationCourses);
  const homologation = legacyHomologationDetails(data, lookup);
  const year = labels.year ?? programmeAcademicYear(lookup);
  const grouped = year === "2026-2027";
  const internshipInSpecialization = report.rules?.internshipInSpecialization === 1;
  const internship = {
    ...selected.internship,
    selected: coalesce(selected.internship.selected, data.internship),
    supervisor: coalesce(selected.internship.supervisor, data.internship_supervisor),
  };
  const internshipDetails = internshipGroup(credits.internship, internship, {
    component: !grouped && internshipInSpecialization ? "Specialization electives" : undefined,
  });
  const mandatory = current && isQst
    ? allocationSection("Mandatory courses", credits.mandatory, [
        allocationGroup("Common mandatory courses", credits.commonMandatory, selected.commonMandatoryCourses, { heading: "Common mandatory courses" }),
        allocationGroup("QST mandatory courses", credits.qstMandatory, selected.qstMandatoryCourses, { heading: "QST mandatory courses" }),
      ])
    : courseSection(current ? "Mandatory courses" : "Mandatory components", credits.mandatory, courseEntries(selected.mandatoryCourses));
  if (grouped) mandatory.requirement = ["mandatory_components_display", ...(isQst ? ["qst_mandatory_components_display"] : [])]
    .flatMap(name => lookup.getChoices(name)).reduce((total, course) => total + course.credits, 0);
  const electiveLabel = isQst ? "QST specialization electives" : "Core electives";
  const electives = isQst ? credits.qstSpecialization : credits.coreElectives;
  const minimum = isQst ? safe.rules.qstMinimum : safe.rules.coreMinimum;

  const specializationHeading = "Specialization electives";
  const specializationCredits = roundCredits(credits.specializationElectives - credits.qstSpecialization);
  const specializationNotes = isQst && !grouped
    ? [{ type: "text", label: "Total including QST electives", text: formatCredits(credits.specializationElectives) }]
    : [];
  const specializationGroups = [
    { label: "Listed specialization", credits: credits.listedSpecialization, courses: selected.specializationElectiveCourses },
    { label: "Mastermath / approved", credits: credits.mastermathSpecialization, courses: selected.mastermathSpecializationRows, omitWhenEmpty: true },
    { label: "Not counted", credits: 0, courses: selected.invalidSpecializationCourses, omitWhenEmpty: true },
  ];
  const specialization = grouped
    ? allocationSection(specializationHeading, specializationCredits, [
        ...specializationGroups.map(({ label, credits, courses, omitWhenEmpty }) =>
          allocationGroup(label, credits, courses, { omitWhenEmpty })),
        ...(internshipInSpecialization ? [internshipDetails] : []),
      ], specializationNotes)
    : {
        heading: specializationHeading,
        credits: specializationCredits,
        blocks: [
          ...specializationNotes,
          ...(internshipInSpecialization ? [{ type: "creditAllocation", groups: [internshipDetails] }] : []),
          courseTable(specializationGroups.flatMap(({ label, courses }) => courseEntries(courses, label)), { categoryLabel: "Type" }),
        ],
      };
  if (grouped) Object.assign(specialization, {
    requirement: safe.rules.coreSpecializationMinimum,
    selectedCredits: credits.coreAndSpecialization,
    excessCredits: credits.coreAndSpecializationExcess,
    subtotalLabel: isQst ? "Specialization total (including QST)" : "Core and specialization total",
  });

  const legacyRows = trackSubtotalRows(SUMMARY_SUBTOTAL_ROWS, safe);
  const internshipBefore = internshipInSpecialization ? "coreAndSpecialization" : "homologation";
  legacyRows.splice(legacyRows.findIndex(([key]) => key === internshipBefore), 0, ["internship", "Internship"]);
  const mandatoryEntries = mandatorySubtotalEntries(safe);
  const legacyCredits = { ...credits, ...Object.fromEntries(mandatoryEntries.map(([key, , value]) => [key, value])) };

  return reportDocument({ ...labels, year }, "Form 1: IAM Program of Examinations", [
    generalInformationSection(data, [
      ["Mentor", data.mentor],
      ...(safe.track.label ? [["Program track", { value: safe.track.label, bold: true }]] : []),
    ]),
    mandatory,
    courseSection(electiveLabel, electives, courseEntries(isQst
      ? [...selected.qstSpecializationCourses, ...selected.invalidQstCourses]
      : [...selected.coreElectiveCourses, ...selected.invalidCoreCourses]), {
      requirement: grouped ? minimum : undefined,
      before: grouped ? [] : [{ type: "text", label: "Selected", text: `${formatCredits(electives)} / at least ${formatCredits(minimum)}` }],
    }),
    specialization,
    allocationSection(internshipInSpecialization ? "Free electives and homologation" : "Free electives, homologation and internship",
      credits.freeElectiveSpace, [
        ...(current ? [allocationGroup(isQst ? "Additional specialization electives" : "Additional core and specialization electives",
          credits.coreAndSpecializationExcess, [], { omitWhenEmpty: true })] : []),
        allocationGroup("Listed free electives", credits.listedFreeElectives,
          [...selected.listedFreeElectiveCourses, ...asArray(report.selected?.invalidListedFreeCourses)], { heading: "Listed free electives" }),
        allocationGroup("Other free electives", credits.freeElectiveRows, selected.freeElectiveRows, {
          heading: "Other free electives",
          omitWhenEmpty: grouped,
        }),
        homologationGroup(credits.homologation, [
          ...selected.homologationRows, ...(homologation.selected ? selected.selfChosenHomologationRows : []),
        ], data, { legacyRows: homologation.rows }),
        ...(internshipInSpecialization ? [] : [internshipDetails]),
      ], current ? excessCreditNote(isQst ? "specialization electives" : "core and specialization electives",
        credits.coreAndSpecializationExcess) : [], {
        requirement: grouped ? report.rules.freeElectiveSpaceMaximum : undefined,
      }),
    current ? courseSection("Graduation project", credits.finalProject, courseEntries(selected.graduationCourses), {
      requirement: grouped ? lookup.getChoices("graduation_project_display").reduce((total, course) => total + course.credits, 0) : undefined,
    }) : null,
    externalCourseSection(report.externalCourses, data),
    duplicateSection(selected.duplicates),
    notesSection("Changes, motivations and notes", [
      ["Changes to the previously approved program", yesNo(data.previous) === "Yes" ? data.changes : undefined],
      ...homologation.notes,
      ["Additional notes for the Examination Committee", data.committee_notes],
    ]),
    ...reviewSections(current ? credits : legacyCredits, current ? creditSubtotalRows(safe)
      : [...mandatoryEntries.map(([key, label]) => [key, label]), ...legacyRows],
      compactIamSummaryValidations(visibleReportValidations(safe, current)), {
        hierarchical: current, internshipSelected: grouped && internship.selected,
      }),
  ]);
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
      coreAndSpecializationAllocated: numericCredits(sourceSubtotals.coreAndSpecializationAllocated),
      coreAndSpecializationExcess: numericCredits(sourceSubtotals.coreAndSpecializationExcess),
      directFreeElectiveSpace: numericCredits(sourceSubtotals.directFreeElectiveSpace),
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
    ["coreAndSpecializationAllocated", isQst ? "Specialization electives" : "Core and specialization electives", report.subtotals.coreAndSpecializationExcess > 0 ? [] : [
      isQst ? ["qstSpecialization", "QST specialization electives"] : ["coreElectives", "Core electives"],
      ["listedSpecialization", isQst ? "IAM specialization electives" : "Specialization electives"],
      ["mastermathSpecialization", "Mastermath / approved specialization electives"],
      ...(internshipInSpecialization ? [internship] : []),
    ]],
    ["freeElectiveSpace", "Free-elective space", [
      ["coreAndSpecializationExcess", isQst ? "Additional specialization electives" : "Additional core and specialization electives"],
      ["listedFreeElectives", "Listed free electives"],
      ["homologation", "Homologation"],
      ["freeElectiveRows", "Other free electives"],
      ...(internshipInSpecialization ? [] : [internship]),
    ]],
    ["finalProject", "Graduation project"],
  ];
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
