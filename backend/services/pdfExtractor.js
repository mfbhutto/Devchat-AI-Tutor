import { PDFParse } from "pdf-parse";

/**
 * extractPdfText()
 * Extracts plain text from a PDF buffer.
 */
export async function extractPdfText(buffer) {
  if (!buffer?.length) {
    throw new Error("PDF file is empty");
  }

  const parser = new PDFParse({ data: buffer });

  try {
    const result = await parser.getText();
    const text = (result.text || "").replace(/\r\n/g, "\n").trim();

    if (text.length < 50) {
      throw new Error(
        "Could not extract enough text from this PDF. It may be scanned/image-only — OCR is not supported yet."
      );
    }

    return text;
  } finally {
    await parser.destroy();
  }
}
