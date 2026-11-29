// Reads programme headings and academic-year metadata from standard SurveyJS questions.
import {
  createChoiceLookup,
  defaultQuestionValue,
} from "./course-catalog.js";

export const PROGRAMME_METADATA_QUESTIONS = Object.freeze({
  academicYear: "programme_academic_year",
  headerKicker: "programme_header_kicker",
  versionNotice: "programme_version_notice",
});

export function programmeAcademicYear(lookup) {
  return String(defaultQuestionValue(lookup, PROGRAMME_METADATA_QUESTIONS.academicYear)).trim();
}

export function readProgrammeFormMetadata(surveySource) {
  const lookup = createChoiceLookup(surveySource);
  const summaryTitle = String(
    surveySource?.title ?? "Form summary",
  ).trim();
  const pageTitle = summaryTitle
    .replace(/^Form\s+\d+:\s*/i, "")
    .trim();
  const academicYear = programmeAcademicYear(lookup);
  const versionNotice = String(defaultQuestionValue(
    lookup,
    PROGRAMME_METADATA_QUESTIONS.versionNotice,
  )).trim();
  const headerKicker = String(defaultQuestionValue(
    lookup,
    PROGRAMME_METADATA_QUESTIONS.headerKicker,
    pageTitle,
  )).trim();
  const reportingPageTitle = String(
    surveySource?.pages?.find(({ name }) => name === "reporting")?.title
      ?? "Review and print",
  ).trim();

  return Object.freeze({
    academicYear,
    versionNotice,
    headerKicker,
    pageTitle,
    reportingPageTitle,
    summaryEyebrow: [pageTitle, academicYear].filter(Boolean).join(" "),
    summaryTitle,
  });
}

export function programmeFormLabels(surveySource) {
  const metadata = readProgrammeFormMetadata(surveySource);
  return Object.freeze({
    pageTitle: metadata.pageTitle,
    kicker: metadata.headerKicker,
    heading: "Program of Examinations",
    year: metadata.academicYear,
    versionNotice: metadata.versionNotice,
    ariaLabel: `${metadata.pageTitle} form`,
    summaryEyebrow: metadata.summaryEyebrow,
    summaryTitle: metadata.summaryTitle,
    reportingPageTitle: metadata.reportingPageTitle,
  });
}
