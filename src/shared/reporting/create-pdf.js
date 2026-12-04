import pdfMake from "pdfmake/build/pdfmake.js";
import pdfFonts from "pdfmake/build/vfs_fonts.js";
import helvetica from "pdfmake/build/standard-fonts/Helvetica.js";
import { reportPdfFonts } from "./pdf-style.js";
import { buildReportPdf } from "./render-pdf.js";

pdfMake.addVirtualFileSystem(pdfFonts);
pdfMake.addFonts(reportPdfFonts);
pdfMake.addFontContainer(helvetica);

export async function createReportPdf(report, options = {}) {
  const { restrictEditing = true, ...layoutOptions } = options;
  let approvalFields;
  const definition = {
    ...buildReportPdf(report, {
      ...layoutOptions,
      onApprovalLayout: (fields) => { approvalFields = fields; },
    }),
    ...(restrictEditing ? {
      version: "1.7",
      // An owner password enables PDF permissions without an opening password.
      // Reports can be regenerated from the form when their contents change.
      ownerPassword: crypto.randomUUID().replaceAll("-", ""),
      permissions: {
        printing: "highResolution",
        copying: true,
        contentAccessibility: true,
        fillingForms: true,
        modifying: false,
        annotating: true,
        documentAssembly: false,
      },
    } : {}),
  };
  // Keep the laid-out pages available until the form widgets have been added.
  const output = pdfMake.createPdf(definition, { bufferPages: true });
  const document = await output.getStream();
  if (approvalFields) {
    // A standard PDF font supports new input without relying on the subset of
    // Roboto glyphs used by this particular student's report.
    document.initForm();
    document.font("Helvetica");
    for (const { name, tooltip, pageNumber, x, y, width, height } of approvalFields) {
      document.switchToPage(pageNumber - 1);
      document.formText(name, x, y, width, height, {
        fontSize: 10,
        TU: new String(tooltip),
        BS: { W: 0 },
      });
    }
  }
  return output;
}
