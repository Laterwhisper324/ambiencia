import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config';
import { ensureSeedData } from './db/seed';
import { getCloudSyncStatus } from './db/cloudPersistence';
import { tracksRouter } from './routes/tracks';
import { playlistsRouter } from './routes/playlists';
import { scenesRouter } from './routes/scenes';
import { roomsRouter } from './routes/rooms';
import { profilesRouter } from './routes/profiles';
import { backupRouter } from './routes/backup';
import { setupSocketServer } from './socket/roomManager';

export const app = express();

// Prepare app to run behind HTTPS reverse proxies (Vercel, Render, Railway, Nginx, Cloudflare)
app.set('trust proxy', 1);

// Security headers configured to allow official YouTube IFrame API & audio streaming
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  })
);

// Strict CORS configuration in production (no silent fallback to true)
const allowWildcardCors = config.corsOrigins.includes('*');
const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin || config.nodeEnv !== 'production') {
      callback(null, true);
      return;
    }
    if (allowWildcardCors || config.corsOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: !allowWildcardCors,
};
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '5mb' }));

// Ultra-lightweight ping & health endpoints (BEFORE seedReadyPromise so Render port scan & healthcheck ALWAYS pass in <1s)
let seedReady = false;

const pingHandler: express.RequestHandler = (_req, res) => {
  res.json({
    ok: true,
    ready: seedReady,
    app: 'Ambiência',
    serverTime: Date.now(),
  });
};
app.get('/api/ping', pingHandler);
app.get('/ping', pingHandler);

const healthHandler: express.RequestHandler = (_req, res) => {
  const isEphemeralDisk =
    config.storageProvider === 'local' &&
    Boolean(process.env.RENDER || process.env.VERCEL || config.nodeEnv === 'production');

  let cloudSync: ReturnType<typeof getCloudSyncStatus> | null = null;
  if (seedReady) {
    try {
      cloudSync = getCloudSyncStatus();
    } catch {
      cloudSync = null;
    }
  }

  res.json({
    status: 'ok',
    ready: seedReady,
    app: 'Ambiência',
    storageProvider: config.storageProvider,
    ephemeralStorage: isEphemeralDisk,
    maxUploadMb: config.maxUploadMb,
    cloudSync,
    serverTime: Date.now(),
  });
};
app.get('/api/health', healthHandler);
app.get('/health', healthHandler);

// Lazy background seed/hydration initializer so server.listen() ALWAYS binds the port first
let seedReadyPromise: Promise<void> | null = null;

function getSeedReadyPromise(): Promise<void> {
  if (!seedReadyPromise) {
    seedReadyPromise = ensureSeedData()
      .catch((err) => {
        console.error('[Seed] Erro ao inicializar dados:', err);
      })
      .finally(() => {
        seedReady = true;
      });
  }
  return seedReadyPromise;
}

const waitForSeedReady: express.RequestHandler = async (req, _res, next) => {
  if (
    req.path === '/health' ||
    req.path === '/api/health' ||
    req.path === '/ping' ||
    req.path === '/api/ping'
  ) {
    next();
    return;
  }
  try {
    await getSeedReadyPromise();
  } catch (err) {
    console.error('[Seed Middleware] Erro:', err);
  }
  next();
};

// Separate read vs write rate limiters so shared NAT/Wi-Fi events don't hit 429 on reads
const readApiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  skip: (req) => req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS',
});

const writeApiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  skip: (req) => req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS',
  message: {
    error: 'Muitas alterações em sequência. Aguarde alguns segundos antes de tentar novamente.',
  },
});

app.use('/api', readApiLimiter);
app.use('/api', writeApiLimiter);

// Wait for DB/cloud hydration ONLY on API endpoints (never block /, /health, /ping, or static assets)
app.use(
  ['/api', '/profiles', '/tracks', '/playlists', '/scenes', '/rooms', '/backup'],
  waitForSeedReady
);

// Mount API routes (both with and without /api prefix for Vercel Services compatibility)
app.use('/api/profiles', profilesRouter);
app.use('/profiles', profilesRouter);
app.use('/api/tracks', tracksRouter);
app.use('/tracks', tracksRouter);
app.use('/api/playlists', playlistsRouter);
app.use('/playlists', playlistsRouter);
app.use('/api/scenes', scenesRouter);
app.use('/scenes', scenesRouter);
app.use('/api/rooms', roomsRouter);
app.use('/rooms', roomsRouter);
app.use('/api/backup', backupRouter);
app.use('/backup', backupRouter);

// Serve static frontend in standalone production (when client/dist exists)
if (!process.env.VERCEL) {
  const candidateDistPaths = [
    path.resolve(process.cwd(), 'client/dist'),
    path.resolve(process.cwd(), '../client/dist'),
    path.resolve(__dirname, '../../client/dist'),
    path.resolve(__dirname, '../client/dist'),
  ];
  const clientDistPath = candidateDistPaths.find((p) => fs.existsSync(p));

  if (clientDistPath) {
    console.log(`[Frontend] Servindo arquivos estáticos de: ${clientDistPath}`);
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  } else {
    console.warn('[Frontend] Pasta client/dist não encontrada. Inicie após npm run build.');
  }
}

// Global error boundary to prevent unhandled serverless invocation crashes
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error('[Server Error]:', err);
    if (!res.headersSent) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro interno do servidor.',
      });
    }
  }
);

// Start HTTP + Socket.IO server when running as a continuous process (local / Docker / Render / Railway)
if (!process.env.VERCEL) {
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: allowWildcardCors || config.nodeEnv !== 'production' ? '*' : config.corsOrigins,
      methods: ['GET', 'POST'],
    },
    pingInterval: 20000,
    pingTimeout: 20000,
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000,
      skipMiddlewares: true,
    },
    perMessageDeflate: false,
  });

  setupSocketServer(io);

  // Bind port IMMEDIATELY so Render port scanner & health checks succeed in <1s
  server.listen(config.port, '0.0.0.0', () => {
    console.log(`========================================================`);
    console.log(`[server] Ambiência Server escutando em 0.0.0.0:${config.port}`);
    console.log(`[storage] Upload Dir: ${config.uploadDir} (Provider: ${config.storageProvider})`);
    console.log(`[db] SQLite DB: ${config.databasePath}`);
    console.log(`[auth] Senha Anfitrião: [Protegida]`);
    console.log(`========================================================`);

    // Start DB schema migration, demo WAV generation & Upstash Redis hydration AFTER port is open
    setImmediate(() => {
      void getSeedReadyPromise().then(() => {
        try {
          const syncStatus = getCloudSyncStatus();
          console.log(
            `[cloud] Cloud Sync: ${
              syncStatus.enabled
                ? `Upstash Redis (Ativo${syncStatus.hydratedFromCloud ? ' - Restaurado da nuvem' : ''})`
                : 'Desativado (apenas local + backup JSON manual)'
            }`
          );
        } catch (err) {
          console.error('[cloud] Erro ao consultar status de Cloud Sync:', err);
        }
      });
    });
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = app;
  (module.exports as any).default = app;
  (module.exports as any).app = app;
}

export default app;
