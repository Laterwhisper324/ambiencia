import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { isValidHostAuth, requireHostAuth } from '../middleware/auth';
import {
  computeCurrentPosition,
  createNewRoom,
  executeHostCommandAsync,
  findRoomState,
  getOrLoadRoomState,
  persistRoomState,
  touchRoomClient,
} from '../socket/roomManager';

export const roomsRouter = Router();

// Strict anti-brute-force rate limiter for master password login
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // max 20 login attempts per 15 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: {
    valid: false,
    error: 'Muitas tentativas de autenticação. Aguarde alguns minutos antes de tentar novamente.',
  },
});

// POST /api/rooms/auth - Verify universal master password (or room-specific hostToken)
roomsRouter.post('/auth', authRateLimiter, async (req: Request, res: Response) => {
  try {
    const { password, hostToken, code } = req.body || {};
    const roomCode = typeof code === 'string' && code.trim() ? code.trim().toUpperCase() : 'AB12CD';
    const valid = isValidHostAuth(password, hostToken, roomCode);
    if (!valid) {
      res.status(401).json({
        valid: false,
        error: 'Senha universal de mestre incorreta.',
      });
      return;
    }

    const existing = await findRoomState(roomCode);
    const { state, hostToken: roomToken } = existing
      ? existing
      : await getOrLoadRoomState(roomCode);
    const now = Date.now();

    res.json({
      valid: true,
      roomCode: state.code,
      hostToken: roomToken,
      state: {
        ...state,
        positionSec: computeCurrentPosition(state, now),
        updatedAt: now,
        serverNow: now,
      },
    });
  } catch (err) {
    console.error('[Rooms /auth Error]:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao autenticar sala.' });
  }
});

// POST /api/rooms - Create a new room (strictly requires universal master password)
roomsRouter.post('/', requireHostAuth, async (req: Request, res: Response) => {
  try {
    const customCode =
      typeof req.body?.code === 'string' && /^[A-Za-z0-9]{4,10}$/.test(req.body.code.trim())
        ? req.body.code.trim().toUpperCase()
        : undefined;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;

    if (customCode) {
      const { state, hostToken } = await getOrLoadRoomState(customCode, name);
      res.status(201).json({
        state,
        hostToken,
        sharePath: `/sala/${state.code}`,
      });
      return;
    }

    const { state, hostToken } = createNewRoom(name);
    persistRoomState(state);
    res.status(201).json({
      state,
      hostToken,
      sharePath: `/sala/${state.code}`,
    });
  } catch (err) {
    console.error('[Rooms POST Error]:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao criar sala.' });
  }
});

// GET /api/rooms/:code - Fetch existing room state (returns 404 for unknown rooms; never creates phantom rooms)
roomsRouter.get('/:code', async (req: Request, res: Response) => {
  try {
    const code = req.params.code.trim().toUpperCase();
    const clientId = typeof req.query.clientId === 'string' ? req.query.clientId : undefined;
    const rawDisplayName =
      typeof req.query.displayName === 'string'
        ? req.query.displayName
        : (req.headers['x-listener-name'] as string | undefined);
    const password = req.headers['x-host-password'] as string | undefined;
    const token = req.headers['x-host-token'] as string | undefined;

    const found = await findRoomState(code);
    if (!found) {
      res.status(404).json({
        error: `Sala "${code}" não encontrada. Verifique o código com o mestre.`,
        notFound: true,
      });
      return;
    }

    const { state, hostToken } = found;
    const isHost = isValidHostAuth(password, token, code);
    const presence = touchRoomClient(code, clientId, isHost, rawDisplayName);
    state.listenerCount = presence.listenerCount;
    state.hostOnline = presence.hostOnline;
    state.listeners = presence.listeners;
    const now = Date.now();

    res.json({
      state: {
        ...state,
        listenerCount: presence.listenerCount,
        hostOnline: presence.hostOnline,
        listeners: presence.listeners,
        positionSec: computeCurrentPosition(state, now),
        updatedAt: now,
        serverNow: now,
      },
      isHost,
      hostToken: isHost ? hostToken : undefined,
    });
  } catch (err) {
    console.error('[Rooms GET /:code Error]:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao carregar sala.' });
  }
});

// POST /api/rooms/:code/command - Execute host playback command via HTTP (for serverless / fallback)
roomsRouter.post('/:code/command', async (req: Request, res: Response) => {
  try {
    const code = req.params.code.trim().toUpperCase();
    const password = (req.headers['x-host-password'] as string) || req.body?.password;
    const hostToken = (req.headers['x-host-token'] as string) || req.body?.hostToken;

    const result = await executeHostCommandAsync(
      {
        ...req.body,
        code,
        password,
        hostToken,
      },
      code
    );

    if (!result.ok) {
      res.status(result.notFound ? 404 : 401).json(result);
      return;
    }

    res.json(result);
  } catch (err) {
    console.error('[Rooms command Error]:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao executar comando.' });
  }
});
