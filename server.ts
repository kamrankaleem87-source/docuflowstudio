import express from "express";
import type { Request, Response, NextFunction } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { createServer as createViteServer } from "vite";

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES },
});

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in the server environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeBaseFilename(name: string, fallback: string): string {
  const base = path.parse(name || fallback).name;
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned.slice(0, 80) || fallback;
}

function normalizeAudioMimeType(rawMime: string, filename: string): string | null {
  const lowerMime = (rawMime || "").toLowerCase().split(";")[0].trim();
  const ext = path.extname(filename || "").toLowerCase();

  const mimeMap: Record<string, string> = {
    "audio/mpeg": "audio/mpeg",
    "audio/mp3": "audio/mpeg",
    "audio/wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/x-wav": "audio/wav",
    "audio/webm": "audio/webm",
    "video/webm": "audio/webm",
    "audio/ogg": "audio/ogg",
    "audio/opus": "audio/ogg",
    "audio/mp4": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "audio/x-m4a": "audio/mp4",
    "audio/aac": "audio/aac",
    "audio/flac": "audio/flac",
    "audio/x-flac": "audio/flac",
  };

  if (mimeMap[lowerMime]) {
    return mimeMap[lowerMime];
  }

  const extMap: Record<string, string> = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
    ".opus": "audio/ogg",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".aac": "audio/aac",
    ".flac": "audio/flac",
  };

  return extMap[ext] ?? null;
}

async function buildDocxBuffer(title: string, content: string): Promise<Buffer> {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const paragraphs: Paragraph[] = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 240 },
    }),
  ];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      paragraphs.push(new Paragraph({ text: "", spacing: { after: 120 } }));
      continue;
    }

    if (line.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          text: line.slice(4).trim(),
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 100 },
        })
      );
    } else if (line.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          text: line.slice(3).trim(),
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120 },
        })
      );
    } else if (line.startsWith("# ")) {
      paragraphs.push(
        new Paragraph({
          text: line.slice(2).trim(),
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 280, after: 140 },
        })
      );
    } else if (/^[-*•]\s+/.test(line)) {
      paragraphs.push(
        new Paragraph({
          children: [new TextRun({ text: line.replace(/^[-*•]\s+/, ""), size: 22 })],
          bullet: { level: 0 },
          spacing: { after: 80 },
        })
      );
    } else {
      paragraphs.push(
        new Paragraph({
          children: [new TextRun({ text: line, size: 22 })],
          spacing: { after: 140 },
        })
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: paragraphs,
      },
    ],
  });

  return await Packer.toBuffer(doc);
}

function buildHtmlDocument(title: string, markdownOrText: string): string {
  const lines = markdownOrText.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let inList = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (inList) {
        blocks.push("</ul>");
        inList = false;
      }
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      if (!inList) {
        blocks.push("<ul>");
        inList = true;
      }
      blocks.push(`  <li>${escapeHtml(trimmed.replace(/^[-*•]\s+/, ""))}</li>`);
      continue;
    }
    if (inList) {
      blocks.push("</ul>");
      inList = false;
    }
    if (trimmed.startsWith("### ")) blocks.push(`<h3>${escapeHtml(trimmed.slice(4))}</h3>`);
    else if (trimmed.startsWith("## ")) blocks.push(`<h2>${escapeHtml(trimmed.slice(3))}</h2>`);
    else if (trimmed.startsWith("# ")) blocks.push(`<h1>${escapeHtml(trimmed.slice(2))}</h1>`);
    else blocks.push(`<p>${escapeHtml(trimmed)}</p>`);
  }
  if (inList) blocks.push("</ul>");
  const bodyBlocks = blocks.join("\n    ");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 780px; margin: 48px auto; padding: 0 24px; color: #0f172a; line-height: 1.65; }
    h1, h2, h3 { color: #020617; margin-top: 1.6em; }
    p { margin: 0.9em 0; }
    li { margin: 0.4em 0; }
  </style>
</head>
<body>
  <article>
    ${bodyBlocks}
  </article>
</body>
</html>`;
}

function formatSrtTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},000`;
}

function buildSrtFromTranscript(transcript: string): string {
  const lines = transcript
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return "";

  const timestampedEntries: Array<{ seconds: number; text: string }> = [];
  const tsRegex = /^\[?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\]?\s*(.*)$/;

  for (const line of lines) {
    const match = line.match(tsRegex);
    if (match) {
      const h = match[1] ? Number(match[1]) : 0;
      const m = Number(match[2]);
      const s = Number(match[3]);
      const text = match[4].trim();
      if (text) {
        timestampedEntries.push({ seconds: h * 3600 + m * 60 + s, text });
      }
    }
  }

  if (timestampedEntries.length >= 2) {
    return timestampedEntries
      .map((entry, idx) => {
        const start = entry.seconds;
        const end =
          idx < timestampedEntries.length - 1
            ? Math.max(start + 1, timestampedEntries[idx + 1].seconds)
            : start + 5;
        return `${idx + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${entry.text}\n`;
      })
      .join("\n");
  }

  // Fallback: split sentences cleanly into 5-second cues
  const sentences = transcript
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?।۔])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks = sentences.length > 0 ? sentences : [transcript.trim()];
  return chunks
    .map((text, idx) => {
      const start = idx * 5;
      const end = start + 5;
      return `${idx + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${text}\n`;
    })
    .join("\n");
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post("/api/audio/transcribe", upload.single("audio"), async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: "No audio file uploaded." });
        return;
      }

      const mimeType = normalizeAudioMimeType(file.mimetype, file.originalname);
      if (!mimeType) {
        res.status(400).json({
          error: "Unsupported audio format. Please upload MP3, WAV, M4A, WebM, OGG, AAC, or FLAC.",
        });
        return;
      }

      const mode = typeof req.body?.mode === "string" ? req.body.mode : "clean";
      const language = typeof req.body?.language === "string" ? req.body.language : "auto";
      const translateTo = typeof req.body?.translateTo === "string" ? req.body.translateTo : "original";

      const languageInstruction =
        language && language !== "auto"
          ? `The primary spoken language is ${language}.`
          : "Automatically detect the spoken language (keep Roman/native script naturally as spoken).";

      let transcriptionPrompt = "Transcribe this audio accurately.";
      if (mode === "verbatim") {
        transcriptionPrompt = `Transcribe this audio verbatim, preserving every spoken word accurately. ${languageInstruction} Return only the transcript text.`;
      } else if (mode === "timestamps") {
        transcriptionPrompt = `Transcribe this audio with [MM:SS] timestamps and speaker labels (if multiple speakers are heard) at the start of each turn. ${languageInstruction} Return only the timestamped transcript.`;
      } else {
        transcriptionPrompt = `Transcribe this audio cleanly with proper punctuation and natural paragraph breaks. ${languageInstruction} Return only the transcript.`;
      }

      const ai = getGeminiClient();
      const base64Audio = file.buffer.toString("base64");

      const transcribeResponse = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Audio,
              },
            },
            { text: transcriptionPrompt },
          ],
        },
      });

      const transcript = (transcribeResponse.text ?? "").trim();
      if (!transcript) {
        res.status(422).json({ error: "No speech was detected in the uploaded audio." });
        return;
      }

      let summary: string | null = null;
      let translatedText: string | null = null;

      if (mode === "summary") {
        const summaryRes = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: `Summarize the following audio transcript into a concise overview followed by clear bulleted key takeaways and action items:\n\n${transcript}`,
        });
        summary = (summaryRes.text ?? "").trim() || null;
      }

      if (translateTo && translateTo !== "original") {
        const translateRes = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: `Translate the following transcript faithfully into ${translateTo}, preserving paragraph structure and any [MM:SS] timestamps if present. Return only the translated text:\n\n${transcript}`,
        });
        translatedText = (translateRes.text ?? "").trim() || null;
      }

      const srt = buildSrtFromTranscript(translatedText || transcript);

      res.json({
        transcript,
        summary,
        translatedText,
        srt,
        detectedMimeType: mimeType,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Audio transcription failed.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/convert/pdf-extract", upload.single("file"), async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: "No PDF file uploaded." });
        return;
      }

      const isPdfMagic = file.buffer.subarray(0, 1024).toString("latin1").includes("%PDF-");
      if (!isPdfMagic) {
        res.status(400).json({ error: "Invalid PDF file. Please upload a genuine PDF document." });
        return;
      }

      const targetFormat =
        typeof req.body?.targetFormat === "string"
          ? req.body.targetFormat.toLowerCase()
          : "txt";

      const allowedFormats = new Set(["txt", "md", "docx", "html", "json"]);
      if (!allowedFormats.has(targetFormat)) {
        res.status(400).json({ error: "Unsupported PDF target format." });
        return;
      }

      const ai = getGeminiClient();
      const base64Pdf = file.buffer.toString("base64");
      const baseName = sanitizeBaseFilename(file.originalname, "document");

      if (targetFormat === "json") {
        const jsonResponse = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: {
            parts: [
              { inlineData: { mimeType: "application/pdf", data: base64Pdf } },
              { text: "Extract the document structure, title, summary, and sections faithfully from this PDF." },
            ],
          },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                sections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      heading: { type: Type.STRING },
                      content: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        });
        const content = (jsonResponse.text ?? "{}").trim();
        res.json({
          content,
          base64: Buffer.from(content, "utf-8").toString("base64"),
          mimeType: "application/json",
          filename: `${baseName}.json`,
        });
        return;
      }

      const prompt =
        targetFormat === "txt"
          ? "Extract all readable text faithfully from this PDF in natural reading order. Preserve paragraphs and lists without adding markdown syntax or extra commentary."
          : "Extract all content from this PDF into clean Markdown, faithfully preserving headings (#, ##, ###), bullet lists, numbered lists, and tables. Do not add commentary or code fences around the entire document.";

      const extractResponse = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            { inlineData: { mimeType: "application/pdf", data: base64Pdf } },
            { text: prompt },
          ],
        },
      });

      const extractedText = (extractResponse.text ?? "").trim();
      if (!extractedText) {
        res.status(422).json({ error: "Could not extract readable content from this PDF." });
        return;
      }

      if (targetFormat === "docx") {
        const docxBuffer = await buildDocxBuffer(baseName.replace(/[_-]+/g, " "), extractedText);
        res.json({
          content: extractedText,
          base64: docxBuffer.toString("base64"),
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          filename: `${baseName}.docx`,
        });
        return;
      }

      if (targetFormat === "html") {
        const htmlContent = buildHtmlDocument(baseName, extractedText);
        res.json({
          content: extractedText,
          base64: Buffer.from(htmlContent, "utf-8").toString("base64"),
          mimeType: "text/html",
          filename: `${baseName}.html`,
        });
        return;
      }

      const mimeType = targetFormat === "md" ? "text/markdown" : "text/plain";
      res.json({
        content: extractedText,
        base64: Buffer.from(extractedText, "utf-8").toString("base64"),
        mimeType,
        filename: `${baseName}.${targetFormat}`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "PDF extraction failed.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/convert/export-docx", async (req: Request, res: Response) => {
    try {
      const rawTitle = typeof req.body?.title === "string" ? req.body.title : "Document";
      const content = typeof req.body?.content === "string" ? req.body.content : "";
      if (!content.trim()) {
        res.status(400).json({ error: "Document content is empty." });
        return;
      }

      const safeTitle = sanitizeBaseFilename(rawTitle, "document");
      const buffer = await buildDocxBuffer(rawTitle.slice(0, 120), content);

      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      res.setHeader("Content-Disposition", `attachment; filename="${safeTitle}.docx"`);
      res.send(buffer);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Word document export failed.";
      res.status(500).json({ error: message });
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({ error: "File exceeds the 15 MB upload limit." });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    res.status(500).json({ error: message });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`DocuFlow Studio running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
