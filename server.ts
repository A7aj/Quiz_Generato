import express from 'express';
import { GoogleGenAI } from '@google/genai';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = 3000;

// Middleware for JSON bodies with generous limit for multimodal content / images
app.use(express.json({ limit: '50mb' }));

// Helper to retrieve books catalog (used by Books Library feature)
function getBooksCatalog() {
  const publicBookRoot = path.resolve(__dirname, 'public', 'Book');
  const bookRoot = fs.existsSync(publicBookRoot) ? publicBookRoot : path.resolve(__dirname, 'Book');
  if (!fs.existsSync(bookRoot)) {
    return { grades: [] };
  }
  const entries = fs.readdirSync(bookRoot, { withFileTypes: true });
  const grades = entries
    .filter(e => e.isDirectory())
    .map(dir => {
      const dirPath = path.join(bookRoot, dir.name);
      let files: any[] = [];
      try {
        files = fs.readdirSync(dirPath)
          .filter(f => f.toLowerCase().endsWith('.pdf'))
          .map(file => {
            const filePath = path.join(dirPath, file);
            const stats = fs.statSync(filePath);
            return {
              filename: file,
              title: file.replace(/\.pdf$/i, ''),
              size: stats.size,
              url: `/Book/${encodeURIComponent(dir.name)}/${encodeURIComponent(file)}`,
              grade: dir.name,
            };
          });
      } catch (e) {
        files = [];
      }
      return {
        grade: dir.name,
        gradeTitle: dir.name === '5' ? 'الصف الخامس' : dir.name === '8' ? 'الصف الثامن' : `الصف ${dir.name}`,
        books: files,
      };
    })
    .sort((a, b) => (parseInt(a.grade) || 0) - (parseInt(b.grade) || 0));
  return { grades };
}

// 1. Books API route
app.get('/api/books', (req, res) => {
  try {
    const data = getBooksCatalog();
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read books' });
  }
});

// Candidate models in fallback order (preferring latest flash models with separate quotas)
const CANDIDATE_MODELS = [
  'gemini-flash-latest',
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
];

// 2. Server-side Gemini API route
app.post('/api/gemini/generate', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
  }

  const { contents, config, preferredModel } = req.body || {};
  if (!contents) {
    return res.status(400).json({ error: 'Missing "contents" payload.' });
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const models = preferredModel
    ? [preferredModel, ...CANDIDATE_MODELS.filter(m => m !== preferredModel)]
    : CANDIDATE_MODELS;

  let lastError: any = null;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config,
      });

      return res.json({
        text: response.text || '',
        candidates: response.candidates,
      });
    } catch (err: any) {
      console.warn(`[Server Gemini API] Model "${model}" failed:`, err?.message || err);
      lastError = err;

      // Automatically try the next candidate model if available (e.g. on 429 quota exhaustion, 404, or 503)
      if (i < models.length - 1) {
        continue;
      }
    }
  }

  const rawErrMsg = String(lastError?.message || lastError?.error?.message || '');
  const isQuotaExceeded =
    rawErrMsg.includes('quota') ||
    rawErrMsg.includes('RESOURCE_EXHAUSTED') ||
    rawErrMsg.includes('rate-limits') ||
    lastError?.status === 429;

  const errMsg = isQuotaExceeded
    ? 'تم تجاوز حد الاستخدام المجاني لنماذج الذكاء الاصطناعي مؤقتاً. يرجى الانتظار قليلاً أو إعادة المحاولة لاحقاً.'
    : (rawErrMsg || 'فشل الاتصال بالذكاء الاصطناعي.');

  const errStatus = lastError?.status || lastError?.error?.code || 500;
  return res.status(typeof errStatus === 'number' && errStatus >= 400 && errStatus < 600 ? errStatus : 500).json({
    error: errMsg,
  });
});

// Serve Book files statically from public/Book or Book
const publicBookPath = path.resolve(__dirname, 'public', 'Book');
const directBookPath = path.resolve(__dirname, 'Book');
if (fs.existsSync(publicBookPath)) {
  app.use('/Book', express.static(publicBookPath));
} else if (fs.existsSync(directBookPath)) {
  app.use('/Book', express.static(directBookPath));
}

// In development, mount Vite middleware. In production, serve dist folder.
const isProduction = process.env.NODE_ENV === 'production';

if (!isProduction) {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  const distDir = path.resolve(__dirname, 'dist');
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    res.sendFile(path.resolve(distDir, 'index.html'));
  });
}

app.listen(port, '0.0.0.0', () => {
  console.log(`Quiz Generator server running at http://localhost:${port}`);
});
