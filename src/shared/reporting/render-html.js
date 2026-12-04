import { formatCredits } from "../credit-utils.js";
import { isHttpUrl } from "../external-courses.js";
import {
  displayText,
  escapeHtml,
  formatReportCell,
  formatText,
  hasText,
  renderDetailsTable,
  renderReportTable,
  renderValidationItem,
} from "../summary-rendering.js";
import { allocationDetails, courseColumnLabels, courseCreditColumnLabels } from "./content.js";

export function renderReportHtml(report) {
  const groupedAllocations = report.academicYear === "2026-2027";
  return `
    <article class="summary-report">
      <header class="summary-header">
        <div>
          <p class="eyebrow">${escapeHtml(report.subtitle)}</p>
          <h2>${escapeHtml(report.title)}</h2>
          <p class="summary-generated-on">Generated on ${escapeHtml(report.generatedOn)}</p>
        </div>
        <div class="summary-actions">
          <button type="button" class="print-button" data-download-report>Download PDF</button>
          <p role="status" data-report-download-status hidden></p>
        </div>
      </header>
      ${report.sections.filter(section => section.blocks.some(block => block.type !== "signature"))
        .map((section, index) => renderSection(section, groupedAllocations, index + 1)).join("")}
    </article>
  `;
}

function renderSection({ heading, blocks }, groupedAllocations, sectionNumber) {
  return `
    <section class="summary-section">
      ${heading ? `<h3>${sectionNumber}. ${escapeHtml(heading)}</h3>` : ""}
      ${blocks.map((block) => renderBlock(block, groupedAllocations)).join("")}
    </section>
  `;
}

function renderBlock(block, groupedAllocations) {
  const credits = block.groupCredits
    ? ` <span class="summary-trajectory-credits">(${escapeHtml(block.groupCredits)})</span>` : "";
  const heading = block.heading ? `<h4>${escapeHtml(block.heading)}${credits}</h4>` : "";
  switch (block.type) {
    case "details": {
      const body = renderDetailsTable(block.rows, (value, label) => {
        if (value?.href) return renderCourseLink(value.text, value.href);
        if (label === block.linksLabel && hasText(value)) {
          return displayText(value).split(/(\s+)/).map((part) => renderCourseLink(part)).join("");
        }
        return value?.bold === true ? `<strong>${formatText(value)}</strong>` : formatText(value);
      }, block.student ? "summary-table--general-information" : "");
      return block.declaration ? `<section class="summary-external-course">${heading}${body}</section>` : heading + body;
    }
    case "courses": {
      const headers = block.combineCode ? ["Course", "Credits"] : courseColumnLabels;
      return heading + renderReportTable(
        block.categoryLabel ? [block.categoryLabel, ...headers] : headers,
        block.rows.map(({ category, code, title, credits, excluded }) => {
          const text = [code?.text ?? code, title].filter(Boolean).join(" ");
          const cells = block.combineCode ? [code?.reviewReasons ? { ...code, text } : text, credits] : [code, title, credits];
          return {
            cells: block.categoryLabel ? [category, ...cells] : cells,
            className: excluded ? "summary-row--not-counted" : "",
          };
        }),
        block.emptyText,
        `summary-table--course-data ${block.categoryLabel ? "summary-table--categorized" : "summary-table--three-course"}`,
      );
    }
    case "groupedCourses":
      if (groupedAllocations) return renderGroupedCourses(block.groups);
      return block.groups.length ? block.groups.map((group) => renderBlock({
        ...group,
        heading: `${group.category} · ${group.label}`,
        groupCredits: formatCredits(group.credits),
      })).join("") : renderReportTable(courseColumnLabels, []);
    case "creditAllocation":
      if (groupedAllocations) return renderAllocation(block.groups);
      return block.groups.map(({ courses, details }) => [
        ...(details ? [renderBlock({
          type: "details", heading: details.heading, rows: [...(details.inclusion ? [details.inclusion] : []), ...details.rows],
        })] : []),
        ...(courses ? [renderBlock(courses)] : []),
      ].join("")).join("");
    case "subtotals":
      return `<table class="summary-table summary-table--subtotals"><tbody>${block.rows
        .map(({ label, credits, depth, total }) => `<tr class="${total ? "summary-row--group"
          : depth ? "credit-subtotal__component" : block.hierarchical ? "credit-subtotal" : ""}">
          <th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(formatCredits(credits))}</td>
        </tr>`).join("")}</tbody></table>`;
    case "validations":
      return `<ul class="validation-list">${block.items.map(renderValidationItem).join("")}</ul>`;
    case "signature":
      return "";
    case "text":
      return `<div class="${heading ? "note-block" : ""}">${heading}
        <p class="${block.muted ? "summary-footnote" : "summary-inline-detail"}">
          ${block.valueBold ? `${escapeHtml(block.label)}: <b>${formatReportCell(block.text)}</b>`
          : `${block.label ? `<strong>${escapeHtml(block.label)}:</strong> ` : ""}${formatReportCell(block.text)}`}
        </p></div>`;
  }
  throw new Error(`Unknown report block type: ${block.type}`);
}

function renderGroupedCourses(groups) {
  const rows = groups.flatMap((group) => [
    {
      label: group.category,
      cells: [group.label, formatCredits(group.credits)],
      className: "summary-trajectory-group",
    },
    ...group.rows.map(({ code, title, credits, excluded }) => {
      const text = [code?.text ?? code, title].filter(Boolean).join(" ");
      return {
        cells: ["", code?.reviewReasons ? { ...code, text } : text, credits],
        className: `summary-trajectory-course${excluded ? " summary-row--not-counted" : ""}`,
      };
    }),
  ]);
  return renderReportTable(["Type", "Trajectory / course", "Credits"], rows, undefined,
    "summary-table--course-data summary-table--trajectories");
}

function renderAllocation(groups) {
  const rows = groups.flatMap((group) => [
    { label: group.label, cells: [formatCredits(group.credits)], className: "summary-allocation-group" },
    ...(group.courses?.rows ?? []).map(({ code, title, credits, excluded }) => ({
      cells: [code, title, credits],
      className: excluded ? "summary-row--not-counted" : "",
    })),
    ...allocationDetails(group).map(([label, value]) => ({
      cells: ["", { label, text: hasText(value) ? displayText(value) : "Not answered" }, ""],
      className: "summary-allocation-detail",
    })),
  ]);
  return renderReportTable(courseCreditColumnLabels, rows, undefined,
    "summary-table--course-data summary-table--three-course summary-table--allocation");
}

function renderCourseLink(text, href = text) {
  const label = formatReportCell(text);
  return typeof href === "string" && isHttpUrl(href)
    ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
    : label;
}
