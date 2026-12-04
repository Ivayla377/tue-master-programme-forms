import { createReportPdf } from "./create-pdf.js";

export async function downloadReportPdf(report, { logoUrl, filename }) {
  const output = await createReportPdf(report, { logoUrl });
  return output.download(filename);
}
