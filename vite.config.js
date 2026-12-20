import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { execSync } from 'child_process'
import path from 'path'

const LOCAL_API_ROUTES = {
  '/api/generate-bug-from-note': './api/generate-bug-from-note.js',
  '/api/generate-test-cases': './api/generate-test-cases.js',
  '/api/suggest-similar-bugs': './api/suggest-similar-bugs.js',
};

function localApiPlugin() {
  return {
    name: 'local-vercel-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0];
        const modulePath = LOCAL_API_ROUTES[cleanUrl];
        if (!modulePath) return next();

        try {
          if (req.method === 'POST' && req.body === undefined) {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            req.body = raw ? JSON.parse(raw) : {};
          }

          const wrappedRes = {
            setHeader: (k, v) => res.setHeader(k, v),
            status(code) {
              res.statusCode = code;
              return this;
            },
            json(payload) {
              if (!res.getHeader('Content-Type')) {
                res.setHeader('Content-Type', 'application/json');
              }
              res.end(JSON.stringify(payload));
              return this;
            },
            end(body) {
              res.end(body);
              return this;
            },
          };

          const mod = await server.ssrLoadModule(path.resolve(process.cwd(), modulePath));
          await mod.default(req, wrappedRes);
        } catch (err) {
          console.error(`[local-api] ${cleanUrl} error:`, err);
          if (!res.writableEnded) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err.message || 'Local API error' }));
          }
        }
      });
    },
  };
}

// ── Auto-detect APP_ENV from git branch ──────────────────────────────────
// Branch mapping:  stage → stage,  pre-prod → pre-prod,  * → production
// The .env VITE_APP_ENV value overrides this if explicitly set.
function detectAppEnv(mode) {
  if (mode === 'development') return 'development';
  try {
    const branch = execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf-8' }).trim();
    const branchEnvMap = {
      'stage': 'stage',
      'pre-prod': 'pre-prod',
      'main': 'production',
    };
    return branchEnvMap[branch] || 'production';
  } catch {
    return 'production';
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const [k, v] of Object.entries(env)) {
    if (process.env[k] === undefined) process.env[k] = v;
  }

  const detectedEnv = detectAppEnv(mode);

  // Log which environment is active (visible in terminal on npm run dev)
  console.log(`\n  🔧 Branch-detected APP_ENV: ${detectedEnv}\n`);

  return {
    plugins: [react(), localApiPlugin()],
    // Inject VITE_APP_ENV so paymentService.js picks it up via import.meta.env
    // .env value takes priority if set; otherwise branch detection kicks in
    define: {
      'import.meta.env.VITE_APP_ENV': JSON.stringify(
        process.env.VITE_APP_ENV || detectedEnv
      ),
    },
    server: {
      proxy: {
        // Proxy /api/* to local Vercel dev server (run: npx vercel dev --listen 3005)
        // ⚠️  NEVER point this to production (qualia-hq.vercel.app)
        '/api': {
          target: 'http://localhost:3005',
          changeOrigin: true,
        }
      }
    }
  };
})

