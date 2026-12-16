import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from '../config';
import { db } from '../db/database';

function safeTimingEqual(input: string, expected: string): boolean {
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    // Perform a dummy comparison to keep timing uniform across mismatched lengths
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Validates the universal master password using constant-time comparison.
 * Required for global mutations (profiles, tracks, playlists, scenes, backups, creating rooms).
 */
export function isValidMasterPassword(password?: string | null): boolean {
  if (typeof password !== 'string' || !password.trim()) {
    return false;
  }
  return safeTimingEqual(password.trim(), config.hostPassword.trim());
}

/**
 * Validates host authorization:
 * - Universal master password is valid everywhere.
 * - A room's hostToken is ONLY valid when an explicit `roomCode` is provided and matches that exact room.
 *   This prevents a room-scoped token from bypassing universal master auth on global routes.
 */
export function isValidHostAuth(
  password?: string | null,
  token?: string | null,
  roomCode?: string
): boolean {
  if (isValidMasterPassword(password)) {
    return true;
  }

  if (typeof token === 'string' && token.trim() && typeof roomCode === 'string' && roomCode.trim()) {
    const cleanToken = token.trim();
    const upperCode = roomCode.trim().toUpperCase();
    const room = db
      .prepare('SELECT host_token FROM rooms WHERE code = ?')
      .get(upperCode) as { host_token: string } | undefined;

    if (room && room.host_token && safeTimingEqual(cleanToken, room.host_token)) {
      return true;
    }
  }

  return false;
}

/**
 * Middleware protecting global administrative endpoints (tracks, playlists, scenes, profiles, backups, room creation).
 * Strictly requires the universal master password — room-scoped host tokens cannot bypass this guard.
 */
export function requireHostAuth(req: Request, res: Response, next: NextFunction): void {
  const password = (req.headers['x-host-password'] as string) || undefined;

  if (isValidMasterPassword(password)) {
    next();
    return;
  }

  res.status(401).json({
    error: 'Acesso restrito ao mestre. Informe a senha universal de mestre para continuar.',
  });
}
