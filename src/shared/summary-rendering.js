// Renders shared sidebar and printable-summary HTML for every programme.
import { formatCredits } from "./credit-utils.js";
import { EXTERNAL_REVIEW_REASON } from "./external-courses.js";

const courseReviewMarkers = {
  [EXTERNAL_REVIEW_REASON]: {
    symbol: "*",
    explanation: "External course requiring Examination Committee review.",
  },
};

export function renderEctsPanel(report, subtotalRows, { hierarchical = false } = {}) {
  const state = report.hasErrors
    ? { label: "Review needed", status: "error" }
    : report.hasWarnings
      ? { label: "Check", status: "warning" }
      : { label: "Complete", status: "success" };

  return `
    <section class="ects-card">
      <div class="ects-card__header">
        <div>
          <p class="eyebrow">Credits overview</p>
          <h2>${escapeHtml(formatCredits(report.subtotals.total))}</h2>
        </div>
        <span class="status-pill status-pill--${state.status}">${state.label}</span>
      </div>
      <dl class="ects-list">
        ${creditSubtotalRows(report.subtotals, subtotalRows, hierarchical).map(
          ({ label, credits, className }) => renderSidebarSubtotal(label, credits, className),
        ).join("")}
      </dl>
      ${renderSidebarValidations(report.validations)}
    </section>
  `;
}

export function renderCreditSubtotalTable(subtotals, rows, { hierarchical = true } = {}) {
  const entries = hierarchical ? [...rows, ["total", "Overall program total"]] : rows;
  return `
    <table class="summary-table summary-table--subtotals">
      <tbody>
        ${creditSubtotalRows(subtotals, entries, hierarchical, true).map(
          ({ label, credits, className }) => `
            <tr${className ? ` class="${className}"` : ""}>
              <th scope="row">${escapeHtml(label)}</th>
              <td>${escapeHtml(formatCredits(credits))}</td>
            </tr>
          `,
        ).join("")}
      </tbody>
    </table>
  `;
}

function creditSubtotalRows(subtotals, rows, hierarchical, printable = false) {
  const result = [];
  for (const [key, label, children = []] of rows) {
    if (hierarchical && key === "total" && !printable) continue;
    const className = printable && key === "total" ? "summary-row--group"
      : hierarchical ? "credit-subtotal" : "";
    result.push({ label, credits: subtotals[key], className });
    if (!hierarchical) continue;
    for (const [childKey, childLabel] of children) {
      const credits = subtotals[childKey];
      if (credits > 0) result.push({ label: childLabel, credits, className: "credit-subtotal__component" });
    }
  }
  return result;
}
export function renderDetailsTable(rows, renderValue = formatText) {
  return `
    <table class="summary-table summary-table--details">
      <tbody>
        ${rows.map(([label, value]) => `
          <tr><th scope="row">${escapeHtml(label)}</th><td>${renderValue(value, label)}</td></tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

export function renderExternalCourseSection({ active, declarations }) {
  return `
    <section class="summary-section summary-section--external-courses">
      <h3>External university courses</h3>
      ${declarations.length ? declarations.map((course) => `
        <section class="summary-external-course">
          <h4>${escapeHtml(`${course.code} ${course.title}`)}</h4>
          ${renderDetailsTable([
            ["University", course.institution],
            ["Course-description link", course.url],
            ["Motivation", course.motivation],
            ["Explanation of non-overlap", course.nonOverlap],
          ], (value, label) => label === "Course-description link"
            ? `<a href="${escapeHtml(value)}">${escapeHtml(value)}</a>`
            : formatText(value))}
        </section>`).join("") : `
        <p class="summary-footnote">${active
          ? "No external course has a complete declaration."
          : "No external university courses are included."}</p>`}
    </section>
  `;
}

export function courseReviewCell(course, code, title) {
  const reviewReasons = course?.reviewReasons ?? [];
  const symbols = reviewReasons.map((reason) => courseReviewMarkers[reason]?.symbol).join("");
  const text = [`${code ?? ""}${symbols}`, title].filter(Boolean).join(" ");
  return symbols ? { text, reviewReasons } : text;
}

export function graduationClusterDetails(data, choiceLookup) {
  const source = asRecord(data);
  const clusterQuestionName = "intended_graduation_cluster";
  const matchedQuestionName = "matched_to_graduation_cluster";
  const matched = booleanValue(source[matchedQuestionName]);
  const rows = [
    [
      questionTitle(choiceLookup, clusterQuestionName, "Intended graduation cluster"),
      choiceLabel(choiceLookup, clusterQuestionName, source[clusterQuestionName]),
    ],
    [
      questionTitle(
        choiceLookup,
        matchedQuestionName,
        "Have you already been matched to your intended graduation cluster?",
      ),
      matched === true ? "Yes" : matched === false ? "No" : "",
    ],
  ];

  const advisorNameQuestion = matched === false
    ? "mentor_name"
    : matched === true
      ? "graduation_cluster_representative_name"
      : "";
  if (advisorNameQuestion) {
    rows.push([
      questionTitle(
        choiceLookup,
        advisorNameQuestion,
        advisorNameQuestion === "mentor_name"
          ? "Who is your mentor?"
          : "Who is the representative of your intended graduation cluster?",
      ),
      source[advisorNameQuestion],
    ]);
  }

  return rows;
}

export function renderReportTable(
  headers,
  rows,
  emptyText = "None selected.",
  modifier = "",
) {
  if (!rows.length) {
    return `<p class="summary-footnote">${escapeHtml(emptyText)}</p>`;
  }
  const reviewReasons = new Set(rows.flatMap(({ cells }) =>
    cells.flatMap((cell) => cell?.reviewReasons ?? [])));
  return `
    <table class="summary-table summary-table--report${modifier ? ` ${modifier}` : ""}">
      <thead><tr>${headers.map(
        (header) => `<th>${escapeHtml(header)}</th>`,
      ).join("")}</tr></thead>
      <tbody>
        ${rows.map((row) => `
          <tr${row.className ? ` class="${escapeHtml(row.className)}"` : ""}>
            ${row.cells.map(
              (cell) => `<td>${formatReportCell(cell?.reviewReasons ? cell.text : cell)}</td>`,
            ).join("")}
          </tr>
        `).join("")}
      </tbody>
    </table>
    ${[...reviewReasons].map((reason) => {
      const marker = courseReviewMarkers[reason];
      return marker ? `<p class="summary-footnote">${marker.symbol} ${marker.explanation}</p>` : "";
    }).join("")}
  `;
}

export function selfChosenHomologationLabels(
  choiceLookup,
  choiceName = "self_chosen_homologation",
  motivationName = "homologation_motivation",
) {
  return {
    choice: questionTitle(choiceLookup, choiceName,
      "Are any homologation courses self-chosen rather than assigned in the admission letter?"),
    motivation: questionTitle(choiceLookup, motivationName, "Motivation self-chosen homologation courses"),
  };
}

export function renderHomologationTable(courses) {
  return `
    <h4>Homologation courses</h4>
    ${renderReportTable(
      ["Course code", "Course name", "ECTS"],
      courses.map(course => {
        const status = course.duplicate ? "Not counted (duplicate)"
          : course.counted === false || course.validCredits === false ? "Not counted" : "";
        return {
          cells: [courseReviewCell(course, String(course.displayCode ?? course.code ?? "").toUpperCase()),
            course.title, status || formatCredits(course.credits)],
          className: status ? "summary-row--not-counted" : "",
        };
      }),
      "No homologation courses selected.",
      "summary-table--course-data summary-table--three-course",
    )}
  `;
}

export function renderNotes(notes) {
  const visibleNotes = notes.filter(([, value]) => hasText(value));
  if (visibleNotes.length === 0) {
    return '<p class="empty-state">No changes, motivations or additional notes entered.</p>';
  }
  return visibleNotes.map(([label, value]) => `
    <div class="note-block"><h4>${escapeHtml(label)}</h4><p>${formatText(value)}</p></div>
  `).join("");
}

export function visibleReportValidations(report, current) {
  if (!current) return report.validations;

  const invalidTables = Object.entries(report.manualCourseTables ?? {})
    .filter(([, rows]) => rows.some((row) => !row.validCredits));
  const onlyInvalidHomologation = invalidTables.length > 0
    && invalidTables.every(([name]) => name === "homologation_courses" || name === "bachelor_free_electives");
  return report.validations.filter((item) => {
    const label = item.label ?? "";
    if (/^(?:Self-chosen )?Homologation\b/i.test(label)) {
      const isCreditLimit = ["Homologation limit", "Homologation credits", "Homologation maximum"].includes(label);
      return isCreditLimit && item.status === "error";
    }
    return !onlyInvalidHomologation || !["Manual course rows", "Manual elective rows"].includes(label);
  });
}

export function renderValidationList(validations, emptyText = "") {
  const items = asArray(validations);
  if (items.length === 0) {
    return `<p class="empty-state">${escapeHtml(emptyText)}</p>`;
  }
  return `<ul class="validation-list">${items.map(renderValidationItem).join("")}</ul>`;
}

export function renderValidationItem(validation) {
  const item = asRecord(validation);
  const label = typeof validation === "string"
    ? "Review item"
    : coalesce(item.label, item.title, "Validation result");
  const detail = typeof validation === "string"
    ? validation
    : coalesce(item.detail, item.message, item.reason, "No detail reported.");
  return `
    <li class="validation-item validation-item--${validationStatus(validation)}">
      <strong>${escapeHtml(displayText(label))}</strong>
      <span>${renderValidationDetail(item, detail)}</span>
    </li>
  `;
}

function renderValidationDetail(item, detail) {
  const code = item.duplicateCode;
  const prefix = `Duplicate course detected: ${code}.`;
  if (code && String(detail).startsWith(prefix)) {
    return `Duplicate course detected: <strong>${escapeHtml(code)}.</strong>`
      + escapeHtml(String(detail).slice(prefix.length));
  }
  return escapeHtml(displayText(detail));
}

export function booleanValue(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  const normalized = String(value ?? "").trim().toLowerCase();
  if (["true", "1", "yes", "y", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "n", "off"].includes(normalized)) return false;
  return null;
}

export function validationStatus(validation) {
  const status = String(asRecord(validation).status ?? "").trim().toLowerCase();
  return ["success", "warning", "error"].includes(status)
    ? status
    : "warning";
}

export function numericCredits(value) {
  return parseCreditValue(value) ?? 0;
}

export function parseCreditValue(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const normalized = String(value ?? "").trim().replace(",", ".");
  if (normalized === "") return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatText(value) {
  if (!hasText(value)) return '<span class="muted">Not answered</span>';
  return escapeHtml(displayText(value)).replace(/\r?\n/g, "<br>");
}

export function formatReportCell(value) {
  if (value === undefined || value === null || value === "") return "";
  return escapeHtml(displayText(value)).replace(/\r?\n/g, "<br>");
}

export function displayText(value) {
  if (Array.isArray(value)) {
    return value.map(displayText).filter(Boolean).join("\n");
  }
  if (value && typeof value === "object") {
    const item = asRecord(value);
    const preferred = coalesceNonBlank(
      item.label,
      item.title,
      item.name,
      item.value,
      item.code,
    );
    if (preferred !== undefined) return displayText(preferred);
    try {
      return JSON.stringify(value);
    } catch {
      return "Unprintable value";
    }
  }
  return String(value ?? "");
}

export function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

export function coalesce(...values) {
  return values.find((value) => value !== undefined && value !== null);
}

export function coalesceNonBlank(...values) {
  return values.find(
    (value) =>
      value !== undefined
      && value !== null
      && String(value).trim() !== "",
  );
}

export function hasText(value) {
  if (Array.isArray(value)) return value.some(hasText);
  return value !== undefined
    && value !== null
    && displayText(value).trim() !== "";
}

export function formatCurrentDate() {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date());
}

export function formatMonthYear(value) {
  const normalized = String(value ?? "").trim();
  const match = normalized.match(/^(\d{4})-(0[1-9]|1[0-2])(?:-\d{2})?$/);
  if (!match) return normalized;

  const [, year, month] = match;
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(Number(year), Number(month) - 1, 1)));
}

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function choiceLabel(choiceLookup, questionName, value) {
  return choiceLookup?.getLabel?.(questionName, value) ?? displayText(value);
}

function questionTitle(choiceLookup, questionName, fallback) {
  return coalesceNonBlank(
    choiceLookup?.getQuestion?.(questionName)?.title,
    fallback,
  );
}

function renderSidebarSubtotal(label, value, className) {
  return `
    <div${className ? ` class="${className}"` : ""}>
      <dt>${escapeHtml(label)}</dt>
      <dd>${escapeHtml(formatCredits(value))}</dd>
    </div>
  `;
}

function renderSidebarValidations(validations) {
  return `
    <ul class="validation-list validation-list--compact">
      ${validations.filter((validation) => validation.showInSidebar !== false)
        .map(renderSidebarValidation).join("")}
    </ul>
  `;
}

function renderSidebarValidation(validation) {
  return `
    <li class="validation-item validation-item--${escapeHtml(validation.status)}">
      <strong>${escapeHtml(validation.label)}</strong>
      <span>${renderValidationDetail(validation, validation.detail)}</span>
    </li>
  `;
}
