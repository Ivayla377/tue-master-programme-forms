// Defines the DS&AI form configuration used by the shared application shell.
import logoUrl from "../../../tue_logo.jpg";
import { programmeFormLabels } from "../../shared/form-metadata.js";

import {
  calculateEcts,
  removeBlockedSpecializationSelections,
} from "./calculator.js";
import {
  DSAI_SURVEY_SOURCE,
  createChoiceLookup,
  markProjectCourseChoices,
  syncProjectCourseCount,
} from "./form-config.js";
import {
  renderEctsPanel,
  renderTrajectoryClassification,
  renderSpecializationAllocationNotice,
} from "./summary.js";
import { buildDsaiReport } from "./report-content.js";

const labels = programmeFormLabels(DSAI_SURVEY_SOURCE);

export const dsaiFormConfig = {
  slug: "dsai",
  surveySource: DSAI_SURVEY_SOURCE,
  logoUrl,
  logoType: "image/jpeg",
  labels,
  createChoiceLookup,
  calculateReport: calculateEcts,
  beforeCalculate: removeBlockedSpecializationSelections,
  ...(labels.year === "2026-2027" ? {
    configureSurvey: markProjectCourseChoices,
    afterCalculate: syncProjectCourseCount,
  } : {}),
  htmlQuestionRenderers: {
    trajectory_classification_html: renderTrajectoryClassification,
    ...(labels.year === "2026-2027" ? { specialization_allocation_notice: renderSpecializationAllocationNotice } : {}),
  },
  renderEctsPanel,
  buildReportContent: buildDsaiReport,
};
