const ink = "#20252a";
const muted = "#555d65";
const rule = "#d7dcdf";
const accent = "#9c1649";
const horizontalMargin = 42;

// pdfmake uses its bold slots for the embedded Roboto Medium faces.
export const reportPdfFonts = {
  Roboto: {
    normal: "Roboto-Regular.ttf",
    bold: "Roboto-Medium.ttf",
    italics: "Roboto-Italic.ttf",
    bolditalics: "Roboto-MediumItalic.ttf",
  },
};

function tableLayout({ padding = 4, headerFill, grid = false } = {}) {
  const headerRows = ({ table }) => table.headerRows
    || (table.body[0]?.every(cell => cell.style === "tableHeader") ? 1 : 0);
  return {
    hLineWidth: (index, { table }) => index === 0 && !grid ? 0
      : index === headerRows({ table }) ? 0.8 : 0.45,
    vLineWidth: () => grid ? 0.45 : 0,
    hLineColor: () => rule,
    vLineColor: () => rule,
    fillColor: (index, node) => index < headerRows(node) ? headerFill : null,
    paddingLeft: () => 6,
    paddingRight: () => 6,
    paddingTop: () => padding,
    paddingBottom: () => padding,
  };
}

export function createReportPdfStyle({
  grid = false, headerFill, sectionColor = ink, padding = 3.2,
  validationOrder = ["label", "status", "detail"], statusFill = {},
} = {}) {
  return {
    pageMargins: [horizontalMargin, 46, horizontalMargin, 45],
    headerMargin: [horizontalMargin, 19, horizontalMargin, 0],
    footerMargin: [horizontalMargin, 9, horizontalMargin, 0],
    logoWidth: 54,
    logoMargin: [0, -14, 0, 0],
    subtotalPlacement: "table",
    compactDeclarationLinks: false,
    signatureGap: 26,
    signatureWidths: ["*", 150],
    signatureRule: "#858c92",
    reviewBreakThreshold: 0.35,
    defaultStyle: { font: "Roboto", fontSize: 9.3, lineHeight: 1.14, color: ink },
    styles: {
      title: { fontSize: 18.5, bold: true, margin: [0, 0, 0, 3] },
      subtitle: { fontSize: 10, bold: true, margin: [0, 0, 0, 3] },
      metadata: { fontSize: 8, color: muted },
      running: { fontSize: 8, color: muted },
      section: { fontSize: 12, bold: true, color: sectionColor, margin: [0, 13, 0, 4] },
      sectionCredits: { fontSize: 10, bold: false, color: muted },
      subsection: { fontSize: 10, bold: true, color: ink, margin: [0, 6, 0, 3] },
      declaration: { fontSize: 10, bold: true, color: accent, margin: [0, 4, 0, 1] },
      body: { margin: [0, 6, 0, 9] },
      footnote: { fontSize: 8.5, color: muted, margin: [0, 3, 0, 3] },
      table: { margin: [0, 0, 0, 4] },
      tableHeader: { fontSize: 8.3, bold: true, color: muted },
      tableLabel: { bold: true },
      excluded: { color: muted, fontSize: 8.2 },
      courseGroup: { bold: true, fillColor: "#f3f4f5" },
      trajectoryCourse: { margin: [8, 0, 0, 0] },
      allocationDetail: { color: muted, fontSize: 8.7 },
      sectionSubtotal: { bold: true, color: ink },
      subtotalComponent: { margin: [14, 0, 0, 0], color: muted },
      subtotalTotal: { bold: true, color: ink, fillColor: "#e2e7eb" },
      validation: { fontSize: 8.7 },
      link: { color: "#245777", decoration: "underline" },
      signatureLabel: { fontSize: 8.5, color: muted, margin: [0, 3, 0, 0] },
    },
    layouts: {
      courses: tableLayout({ padding, grid, headerFill }),
      details: tableLayout({ padding: 2.8 }),
      subtotals: tableLayout({ padding: 2.6 }),
      validations: tableLayout({ padding, grid, headerFill }),
    },
    widths: {
      course: [69, "*", "auto"],
      trajectory: [84, "*", "auto"],
      category: 84,
      wideCategory: 122,
      student: [195, "*"],
      details: [160, "*"],
      declarations: [120, "*"],
      subtotals: ["*", "auto"],
      validation: { label: 115, detail: "*", status: 78 },
    },
    validationOrder,
    statuses: {
      success: { color: "#305e4e", fillColor: statusFill.success },
      warning: { color: "#76550d", fillColor: statusFill.warning },
      error: { color: "#932b37", fillColor: statusFill.error },
    },
  };
}

export const reportPdfStyle = createReportPdfStyle({
  headerFill: "#f3f4f5",
  validationOrder: ["label", "detail", "status"],
  statusFill: {
    success: "#edf4f0",
    warning: "#faf3e2",
    error: "#f9ecee",
  },
});
