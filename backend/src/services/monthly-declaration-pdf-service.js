/**
 * Read-only inspection kept separate from PDF rendering. The declaration PDF
 * itself is produced by monthly-declaration-official-pdf-service.js, directly
 * on top of the official DGI pages.
 */
export async function inspectPdf(pdfData) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: new Uint8Array(pdfData), disableWorker: true }).promise;
  const pages = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const page = await document.getPage(number);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str).join(" "));
  }
  return { pageCount: document.numPages, text: pages.join("\n"), pages };
}
