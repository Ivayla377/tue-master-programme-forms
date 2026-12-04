// Defines the IAM form configuration used by the shared application shell.
import logoUrl from "../../../tue_logo.jpg";
import { programmeFormLabels } from "../../shared/form-metadata.js";
import { calculateIam, createIamChoiceLookup } from "./calculator.js";
import { IAM_SURVEY_SOURCE } from "./form-config.js";
import { renderIamEctsPanel, buildIamReport } from "./summary.js";

export const iamFormConfig = {
  slug: "iam",
  surveySource: IAM_SURVEY_SOURCE,
  logoUrl,
  logoType: "image/jpeg",
  labels: programmeFormLabels(IAM_SURVEY_SOURCE),
  createChoiceLookup: createIamChoiceLookup,
  calculateReport: calculateIam,
  renderEctsPanel: renderIamEctsPanel,
  buildReportContent: buildIamReport,
};
