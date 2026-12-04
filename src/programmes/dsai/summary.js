// Renders DS&AI's live panels and exposes its HTML review.
import { formatCredits } from "../../shared/credit-utils.js";
import { renderReportHtml } from "../../shared/reporting/render-html.js";
import { escapeHtml, renderEctsPanel as renderSharedEctsPanel, visibleReportValidations } from "../../shared/summary-rendering.js";
import { buildDsaiReport, creditSubtotals, CREDIT_SUBTOTALS, SUBTOTAL_ROWS, validationsInFormOrder } from "./report-content.js";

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

export function renderSpecializationAllocationNotice(report, _data, lookup) {
  return report.subtotals.specializationTotal > report.rules.specializationMinimumCredits
    ? lookup.getQuestion("specialization_allocation_notice").html : "";
}

export function renderSummary(report, data, lookup, labels) {
  return renderReportHtml(buildDsaiReport(report, data, lookup, labels));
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
