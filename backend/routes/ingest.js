import { Router } from "express";

import multer from "multer";

import { addDocuments, getCollectionStats } from "../services/retriever.js";
import { extractPdfText } from "../services/pdfExtractor.js";
import { resolveOwner } from "../middleware/auth.js";

const router = Router();

router.use(resolveOwner);



const PDF_MAX_BYTES = 10 * 1024 * 1024;

const TEXT_MAX_CHARS = 500000;



const pdfUpload = multer({

  storage: multer.memoryStorage(),

  limits: { fileSize: PDF_MAX_BYTES },

  fileFilter(_req, file, cb) {

    const isPdf =

      file.mimetype === "application/pdf" ||

      file.originalname.toLowerCase().endsWith(".pdf");

    if (isPdf) cb(null, true);

    else cb(new Error("Only PDF files are allowed"));

  },

});



/**

 * POST /api/ingest

 * Body: { filename: string, content: string }

 * Text files (.md, .txt) — chunks and adds to ChromaDB

 */

router.post("/", async (req, res) => {

  const { filename, content } = req.body;



  if (!filename || !content) {

    return res.status(400).json({ error: "filename and content are required" });

  }



  if (content.length > TEXT_MAX_CHARS) {

    return res.status(400).json({ error: "File too large (max 500KB text)" });

  }



  try {

    const result = await ingestTextContent(filename, content, req.ownerId);

    res.json(result);

  } catch (err) {

    console.error("[Ingest Route Error]", err);

    res.status(err.status || 500).json({ error: err.message || "Ingestion failed" });

  }

});



/**

 * POST /api/ingest/pdf

 * multipart/form-data, field: file

 * PDF files — extract text, chunk, add to ChromaDB

 */

router.post("/pdf", pdfUpload.single("file"), async (req, res) => {

  if (!req.file) {

    return res.status(400).json({ error: "PDF file is required" });

  }



  try {

    const text = await extractPdfText(req.file.buffer);

    const result = await ingestTextContent(req.file.originalname, text, req.ownerId, {
      sourceType: "pdf",
    });

    res.json({ ...result, extractedChars: text.length });

  } catch (err) {

    console.error("[Ingest PDF Error]", err);

    if (err instanceof multer.MulterError) {

      if (err.code === "LIMIT_FILE_SIZE") {

        return res.status(400).json({ error: "PDF too large (max 10MB)" });

      }

      return res.status(400).json({ error: err.message });

    }

    res.status(err.status || 500).json({ error: err.message || "PDF ingestion failed" });

  }

});



/**

 * GET /api/ingest/stats

 */

router.get("/stats", async (_req, res) => {

  try {

    const stats = await getCollectionStats(req.ownerId);

    res.json(stats);

  } catch (err) {

    res.status(500).json({ error: err.message });

  }

});



async function ingestTextContent(filename, content, ownerId, extraMetadata = {}) {

  const chunks = chunkText(content);



  if (chunks.length === 0) {

    const err = new Error("File appears to be empty or too short");

    err.status = 400;

    throw err;

  }



  const documents = chunks.map((chunk, i) => ({

    id: `${filename}-chunk-${i}-${Date.now()}`,

    text: chunk,

    metadata: {
      source: filename,
      chunkIndex: i,
      totalChunks: chunks.length,
      uploadedAt: new Date().toISOString(),
      userId: ownerId || "guest-shared",
      ...extraMetadata,
    },

  }));



  await addDocuments(documents);

  const stats = await getCollectionStats(ownerId);



  return {

    success: true,

    filename,

    chunksAdded: chunks.length,

    totalInDB: stats.documentCount,

  };

}



function chunkText(text, size = 500, overlap = 50) {

  const chunks = [];

  let start = 0;

  while (start < text.length) {

    const end = Math.min(start + size, text.length);

    const chunk = text.slice(start, end).trim();

    if (chunk.length > 50) chunks.push(chunk);

    start += size - overlap;

  }

  return chunks;

}



export default router;

