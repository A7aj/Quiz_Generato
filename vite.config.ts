import path from 'path';
import fs from 'fs';
import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function booksLibraryPlugin(): Plugin {
  const getBooksData = () => {
    const publicBookRoot = path.resolve(process.cwd(), 'public', 'Book');
    const bookRoot = fs.existsSync(publicBookRoot) ? publicBookRoot : path.resolve(process.cwd(), 'Book');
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
                grade: dir.name
              };
            });
        } catch (e) {
          files = [];
        }
        return {
          grade: dir.name,
          gradeTitle: dir.name === '5' ? 'الصف الخامس' : dir.name === '8' ? 'الصف الثامن' : `الصف ${dir.name}`,
          books: files
        };
      })
      .sort((a, b) => (parseInt(a.grade) || 0) - (parseInt(b.grade) || 0));
    return { grades };
  };

  return {
    name: 'books-library-plugin',
    configureServer(server) {
      server.middlewares.use('/api/books', (req, res) => {
        try {
          const data = getBooksData();
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(data));
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(err) }));
        }
      });
    },
    buildStart() {
      try {
        const publicDir = path.resolve(process.cwd(), 'public');
        if (!fs.existsSync(publicDir)) {
          fs.mkdirSync(publicDir, { recursive: true });
        }
        const data = getBooksData();
        fs.writeFileSync(path.join(publicDir, 'books.json'), JSON.stringify(data, null, 2), 'utf-8');
      } catch (err) {
        console.warn('Could not write books.json on build start:', err);
      }
    }
  };
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        fs: {
          allow: ['.']
        }
      },
      plugins: [react(), booksLibraryPlugin()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
