import { formatCredits } from "../credit-utils.js";
import { displayText, hasText } from "../summary-rendering.js";
import { allocationDetails, courseCreditColumnLabels, validationLabels } from "./content.js";
import { reportPdfStyle } from "./pdf-style.js";

const validationHeadings = { label: "Requirement", status: "Status", detail: "Detail" };
const creditHeading = "Credits";
const courseHeadings = courseCreditColumnLabels;
const signaturePadding = 2;
const signatureRuleWidth = 0.65;
const signatureLabelIds = { signature: "ec-signature-label", date: "ec-date-label" };

export function buildReportPdf(report, { logoUrl, style = reportPdfStyle, onApprovalLayout } = {}) {
  const intro = {
    width: "*",
    stack: [
      { text: report.title, style: "title" },
      { text: report.subtitle, style: "subtitle" },
      { text: `Generated on ${report.generatedOn}`, style: "metadata" },
    ],
  };
  const sections = report.sections.flatMap((section, index) => renderSection(section, index + 1, style));
  const paginateBefore = paginate(sections, style);
  const recordApprovalLayout = approvalLayout(style, onApprovalLayout);
  const pageBreakBefore = (node, context) => {
    if (paginateBefore(node, context)) return true;
    recordApprovalLayout(node);
    return false;
  };
  const footerLabel = report.academicYear === "2026-2027"
    ? report.title.replace(/^(Form \d+): (.+) Program of Examinations$/, "$2 $1")
    : report.programme;
  return {
    pageSize: "A4",
    pageMargins: style.pageMargins,
    defaultStyle: style.defaultStyle,
    styles: style.styles,
    info: { title: report.title, subject: report.subtitle, author: "Eindhoven University of Technology" },
    header: {
      text: "Eindhoven University of Technology",
      style: "running",
      margin: style.headerMargin,
    },
    footer: (page, pages) => ({
      columns: [
        { text: `${footerLabel} · ${report.academicYear}` },
        { text: `Page ${page} of ${pages}`, alignment: "right" },
      ],
      style: "running",
      margin: style.footerMargin,
    }),
    pageBreakBefore,
    content: [
      {
        columns: logoUrl
          ? [intro, { image: logoUrl, width: style.logoWidth, margin: style.logoMargin }]
          : [intro],
      },
      ...sections,
    ],
  };
}

function renderSection({ heading, credits, selectedCredits = credits, requirement, excessCredits, subtotalLabel, blocks }, sectionNumber, style) {
  const subtotal = credits === undefined ? "" : {
    text: requirement === undefined ? formatCredits(credits)
      : `${formatCredits(selectedCredits)} / ${formatCredits(requirement)}`,
    ...(requirement === undefined ? {} : {
      color: style.statuses[selectedCredits >= requirement ? "success" : "error"].color,
    }),
    label: subtotalLabel,
    note: excessCredits > 0
      ? `The additional ${formatCredits(excessCredits)} count towards the free-elective space.` : "",
  };
  const subtotalInHeading = style.subtotalPlacement === "heading";
  const tableSubtotal = subtotalInHeading ? "" : subtotal;
  const subtotalTable = blocks.filter(({ type }) =>
    type === "courses" || type === "groupedCourses" || type === "creditAllocation").at(-1);
  const body = [
    ...blocks.flatMap((block) => renderBlock(block, style, {
      subtotal: block === subtotalTable ? tableSubtotal : "",
      sectionNumber,
    })),
    ...(tableSubtotal && !subtotalTable
      ? [table(style.layouts.subtotals, style.widths.subtotals, [sectionSubtotalRow(2, tableSubtotal)])]
      : []),
  ];
  if (!heading) return body;
  const title = sectionHeading(`${sectionNumber}. ${heading}`, subtotalInHeading ? subtotal.text : "");
  if (blocks.length === 1 && subtotalTable?.type === "creditAllocation") {
    const last = body.at(-1);
    const end = last.table?.body.at(-1).find(({ text, stack }) => text || stack) ?? last;
    end.id = `report-allocation-end-${sectionNumber}`;
    title.keepWithSectionEnd = end.id;
  }
  return [title, ...body];
}

function renderBlock(block, styles, { subtotal, sectionNumber }) {
  if (block.pdfHidden) return [];
  const heading = block.heading ? [subheading(block)] : [];
  switch (block.type) {
    case "details":
      return [...(block.declaration ? [] : heading), table(styles.layouts.details,
        styles.widths[block.declaration ? "declarations" : block.student ? "student" : "details"],
        block.rows.map(([label, value]) => [
          { ...pdfText(label), style: "tableLabel" },
          { ...pdfText(block.declaration && styles.compactDeclarationLinks ? compactLink(value) : value, "Not answered"),
            ...(value?.bold === true ? { bold: true } : {}) },
        ]),
        block.declaration ? {
          headers: [{ text: softWrap(block.heading), colSpan: 2, style: "declaration" }, { text: "" }],
          allowSplitRows: true,
        } : undefined,
      )];
    case "courses": {
      if (!block.rows.length && !subtotal) {
        return [...heading, { text: block.emptyText ?? "None selected.", style: "footnote" }];
      }
      const headers = block.categoryLabel ? [block.categoryLabel, ...courseHeadings] : courseHeadings;
      const categoryWidth = block.wideCategory ? styles.widths.wideCategory : styles.widths.category;
      const widths = block.categoryLabel ? [categoryWidth, ...styles.widths.course] : styles.widths.course;
      const rows = block.rows.map((course) => block.categoryLabel
        ? [pdfText(course.category), ...courseCells(course)] : courseCells(course));
      if (!rows.length) rows.push(emptyCourseRow(widths.length, block.emptyText));
      return [...heading, ...creditTable(styles, widths, headers, rows, subtotal, block.legend)];
    }
    case "groupedCourses":
      return renderGroupedCourses(block.groups, styles, subtotal);
    case "creditAllocation":
      return renderAllocation(block.groups, styles, subtotal);
    case "subtotals":
      return { ...table(styles.layouts.subtotals, styles.widths.subtotals,
        block.rows.map(({ label, credits, depth, total }) => {
          const labelStyle = total ? "subtotalTotal" : depth ? "subtotalComponent" : "tableLabel";
          const color = total ? styles.statuses[credits >= 120 ? "success" : "error"].color : undefined;
          return [
            { text: label, style: labelStyle, color },
            { text: formatCredits(credits), alignment: "right", style: depth ? undefined : labelStyle, color },
          ];
        })), id: "report-subtotals" };
    case "validations":
      return validationTable(block.items, styles);
    case "signature":
      return renderSignature(block, styles, sectionNumber);
    case "text":
      return [...heading, {
        text: [
          ...(block.label ? [{ text: `${block.label}: `, bold: true }] : []),
          { text: softWrap(displayText(block.text)) },
        ],
        style: block.muted ? "footnote" : "body",
        ...(["Chosen focus area", "Selected focus area", "Selected specialization", "Selected stream"].includes(block.label)
          ? { decoration: "underline" } : {}),
      }];
  }
  throw new Error(`Unknown report block type: ${block.type}`);
}

function sectionHeading(text, subtotal) {
  return {
    text: [text, ...(subtotal ? [{ text: ` (${subtotal})`, style: "sectionCredits" }] : [])],
    style: "section",
    headlineLevel: 1,
  };
}

function subheading({ heading }) {
  return { text: softWrap(heading), headlineLevel: 2, style: "subsection" };
}

function renderGroupedCourses(groups, style, subtotal) {
  if (!groups.length && !subtotal) return { text: "None selected.", style: "footnote" };
  const rows = groups.flatMap(({ category, label, credits, rows }) => [
    [
      { text: category, style: "courseGroup" },
      { ...pdfText(label), style: "courseGroup" },
      creditCell(formatCredits(credits), "courseGroup"),
    ],
    ...rows.map(({ code, title, credits, excluded }) => [
      { text: "" },
      {
        ...pdfText([code?.text ?? code, title].filter(Boolean).join(" ")),
        style: "trajectoryCourse",
      },
      creditCell(credits, excluded ? "excluded" : undefined),
    ]),
  ]);
  if (!rows.length) rows.push(emptyCourseRow(style.widths.trajectory.length));
  return creditTable(style, style.widths.trajectory, ["Type", "Trajectory / course", creditHeading],
    rows, subtotal, groups.flatMap(({ legend }) => legend), { keepWithHeaderRows: Math.min(2, rows.length) });
}

function renderAllocation(groups, style, subtotal) {
  const legend = groups.flatMap(({ courses }) => courses?.legend ?? []);
  const rows = groups.flatMap((group) => [
    [
      { ...pdfText(group.label), colSpan: 2, style: "courseGroup" },
      { text: "" },
      creditCell(formatCredits(group.credits), "courseGroup"),
    ],
    ...(group.courses?.rows ?? []).map(courseCells),
    ...allocationDetails(group).map(([label, value]) => [
      { text: "" }, allocationNote(label, value), { text: "" },
    ]),
  ]);
  return creditTable(style, style.widths.course, courseHeadings, rows, subtotal, legend, {
    keepWithHeaderRows: groups[0]?.courses?.rows.length ? 2 : 1,
  });
}

function allocationNote(label, value) {
  return {
    text: [{ text: `${label}: `, bold: true }, pdfText(value, "Not answered")],
    style: "allocationDetail",
  };
}

function courseCells({ code, title, credits, excluded }) {
  return [
    { text: softWrap(code?.text ?? code, 8) },
    pdfText(title),
    creditCell(credits, excluded ? "excluded" : undefined),
  ];
}

function creditCell(text, style) {
  return { text, alignment: "right", style };
}

function sectionSubtotalRow(columns, subtotal) {
  const { text, color, label = "Section subtotal", note } = subtotal;
  const amount = { ...creditCell(text, "sectionSubtotal"), color, noWrap: true };
  if (note) {
    return [
      {
        stack: [
          { columns: [{ text: label, width: "*" }, { ...amount, width: "auto" }] },
          { text: note, alignment: "right", style: "allocationDetail", bold: false },
        ],
        style: "sectionSubtotal", colSpan: columns,
      },
      ...Array.from({ length: columns - 1 }, () => ({ text: "" })),
    ];
  }
  return [
    { text: label, style: "sectionSubtotal", colSpan: columns - 1 },
    ...Array.from({ length: columns - 2 }, () => ({ text: "" })),
    amount,
  ];
}

function emptyCourseRow(columns, text = "None selected.") {
  return [{ text, colSpan: columns }, ...Array.from({ length: columns - 1 }, () => ({ text: "" }))];
}

function creditTable(style, widths, headers, rows, subtotal, legend, { keepWithHeaderRows = 1 } = {}) {
  const body = subtotal ? [...rows, sectionSubtotalRow(widths.length, subtotal)] : rows;
  // Keep compact credit tables together so a subtotal does not stand alone on the next page.
  // Long selections can still paginate; three-column course headers appear once.
  const keepTogether = subtotal && rows.length <= 10 && rows.every((row) =>
    row.every(({ text }, column) => {
      const value = Array.isArray(text)
        ? text.map((part) => typeof part === "string" ? part : part.text).join("") : text;
      const limit = typeof widths[column] === "number" ? widths[column] / 2 : 140;
      return !value.includes("\n") && value.length <= limit;
    }));
  const repeatHeaders = !headers.every((heading, index) => heading === courseHeadings[index])
    || headers.length !== courseHeadings.length;
  const courseTable = table(style.layouts.courses, widths, body, {
    headers: headers.map((text, index) => ({
      text, alignment: index === headers.length - 1 ? "right" : "left",
    })),
    keepWithHeaderRows: keepTogether ? body.length : keepWithHeaderRows,
    repeatHeaders,
  });
  if (!repeatHeaders && keepTogether) courseTable.unbreakable = true;
  return [
    courseTable,
    ...Array.from(new Set(legend), (text) => ({ text, style: "footnote" })),
  ];
}

function table(layout, widths, rows, { headers, allowSplitRows = false, keepWithHeaderRows = 1, repeatHeaders = true } = {}) {
  return {
    table: {
      // pdfmake replaces the width values with measured column objects.
      widths: [...widths],
      body: headers ? [headers.map((header) => ({ style: "tableHeader", ...header })), ...rows] : rows,
      ...(headers ? { headerRows: repeatHeaders ? 1 : 0,
        ...(repeatHeaders ? { keepWithHeaderRows } : {}) } : {}),
      dontBreakRows: !allowSplitRows,
    },
    layout,
    style: "table",
    ...(headers && !repeatHeaders ? { _keepWithFirstRows: keepWithHeaderRows } : {}),
  };
}

function validationTable(items, style) {
  const { validationOrder } = style;
  return table(
    style.layouts.validations,
    validationOrder.map((key) => style.widths.validation[key]),
    items.map(({ label, status, detail }) => {
      const cells = {
        label: { ...pdfText(label), style: ["validation", "tableLabel"] },
        status: { text: validationLabels[status], style: ["validation", "tableLabel"], ...style.statuses[status] },
        detail: { ...pdfText(detail), style: "validation" },
      };
      return validationOrder.map((key) => cells[key]);
    }),
    { headers: validationOrder.map((key) => ({ text: validationHeadings[key] })) },
  );
}

function renderSignature(block, style, sectionNumber) {
  return {
    // paginate() keeps the whole section together. Avoid an unbreakable fragment:
    // pdfmake reports fragment-local coordinates for its children, not page coordinates.
    stack: [
      { id: "review-signature", text: `${sectionNumber}. ${block.heading}`, style: "section" },
      { text: block.statement, style: "footnote" },
      { text: block.instruction, style: "footnote", italics: true },
      {
        layout: {
          hLineWidth: (index) => index === 1 ? signatureRuleWidth : 0,
          hLineColor: () => style.signatureRule,
          vLineWidth: () => 0,
          paddingLeft: () => 0,
          paddingRight: () => 0,
          paddingTop: () => signaturePadding,
          paddingBottom: () => signaturePadding,
        },
        table: {
          widths: [style.signatureWidths[0], style.signatureGap, style.signatureWidths[1]],
          heights: [style.signatureGap, 0],
          body: [
            [{ text: "" }, { text: "", border: [false, false, false, false] }, { text: "" }],
            [
              { id: signatureLabelIds.signature, text: block.signatureLabel, style: "signatureLabel" },
              { text: "", border: [false, false, false, false] },
              { id: signatureLabelIds.date, text: block.dateLabel, style: "signatureLabel" },
            ],
          ],
        },
      },
    ],
  };
}

function approvalLayout(style, onLayout) {
  let signature;
  return ({ id, startPosition }) => {
    if (!onLayout) return;
    if (id === signatureLabelIds.signature) signature = startPosition;
    if (id !== signatureLabelIds.date || !signature) return;
    const date = startPosition;
    // These are the last content nodes, so all preceding pagination decisions
    // have settled before this callback runs. Anchor each input to its own label;
    // a longer statement or preceding section can move them freely.
    const labelMargin = style.styles.signatureLabel.margin[1];
    const bounds = (position, width) => ({
      pageNumber: position.pageNumber,
      x: position.left,
      y: position.top - labelMargin - signaturePadding - signatureRuleWidth - style.signatureGap,
      width,
      height: style.signatureGap,
    });
    onLayout([
      { name: "ec_signature", tooltip: "Signature (typed name)",
        ...bounds(signature, date.left - signature.left - style.signatureGap) },
      { name: "ec_date", tooltip: "Date", ...bounds(date, style.signatureWidths[1]) },
    ]);
  };
}

function pdfText(value, empty = "") {
  if (value?.href) {
    return { text: softWrap(value.text), link: value.href, style: "link" };
  }
  return { text: softWrap(hasText(value) ? displayText(value) : empty) };
}

function compactLink(value) {
  return value?.href
    ? { ...value, text: new URL(value.href).hostname }
    : value;
}

function softWrap(text, chunkLength = 18) {
  return text.replace(/\r\n?/g, "\n")
    .replace(new RegExp(`(\\S{${chunkLength}})(?=\\S)`, "gu"), "$1\u200b");
}

function paginate(nodes, style) {
  const anchors = new Map([["review-signature", signatureLabelIds.date]]);
  const sectionEnds = new Map();
  let subtotalHeading;
  for (const [index, node] of nodes.entries()) {
    if (node._keepWithFirstRows && !node.unbreakable) {
      // The first header is an ordinary row, so keep its initial course rows
      // together without turning the header into a repeatable PDF table row.
      const first = node.table.body[0][0];
      const row = node.table.body[Math.min(node._keepWithFirstRows, node.table.body.length - 1)];
      const following = row.find(cell => cell.text) ?? row[0];
      first.id ??= `report-table-start-${index}`;
      following.id ??= `report-table-first-rows-${index}`;
      anchors.set(first.id, following.id);
    }
    if (!node.headlineLevel) continue;
    const next = nodes.slice(index + 1).find((entry) => !entry.headlineLevel);
    const body = next?.table?.body[next.table.headerRows ?? 0]?.[0] ?? next;
    if (!body) continue;
    // A table can begin layout on a page even when its first row moves to the next page.
    body.id ??= `report-body-${index}`;
    node.id = `report-heading-${index}`;
    anchors.set(node.id, body.id);
    if (node.keepWithSectionEnd) sectionEnds.set(node.id, node.keepWithSectionEnd);
    if (next.id === "report-subtotals") subtotalHeading = node.id;
  }

  return (node, context) => {
    const anchor = anchors.get(node.id);
    if (!anchor) return false;
    const following = context.getFollowingNodesOnPage();
    if (!following.some(({ id }) => id === anchor)) return true;
    const sectionEnd = sectionEnds.get(node.id);
    if (sectionEnd && !following.some(({ id }) => id === sectionEnd)) {
      const endOnNextPage = context.getNodesOnNextPage().find(({ id }) => id === sectionEnd);
      // A short allocation that straddles the page break can start on the next page.
      if (endOnNextPage?.startPosition.verticalRatio < node.startPosition.verticalRatio) return true;
    }
    // Move the review together when it would otherwise leave the signature on a sparse final page.
    return node.id === subtotalHeading
      && node.startPosition.verticalRatio > style.reviewBreakThreshold
      && !following.some(({ id }) => id === "review-signature")
      && context.getNodesOnNextPage().some(({ id }) => id === "review-signature");
  };
}
