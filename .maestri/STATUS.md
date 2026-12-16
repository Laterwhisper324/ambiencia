# STATUS COMPARTILHADO — Melhorias da Auditoria (Ambiência)

- **Branch ativa (ambos terminais):** `melhorias/auditoria` (`main` é produção e NÃO pode ser tocada/alterada nem receber push).
- **Decisão do usuário:** ambos os terminais trabalham juntos na branch `melhorias/auditoria` no mesmo working tree.
- **Regra rígida de Git:** NUNCA usar `git add -A` ou `git add .`!
  - **Terminal 1 (`Antigravity`)** faz `git add` apenas de `server/`, `README.md`, `Dockerfile`, `.maestri/`
  - **Terminal 2 (`Antigravity #2`)** faz `git add` apenas de `client/`
  - Avisar/checar antes de commitar se o outro terminal estiver fazendo commit para evitar colisão em `.git/index.lock`.
- **Escopo:** **Desktop apenas (`1024px+`)**. NÃO otimizar para mobile (`320-768px`, alvos ≥44px, drag-and-drop touch, iOS/Android).
- **Skills obrigatórias:** `impeccable`, `design-taste-frontend` (`taste-skill`) e `hallmark` em `.agents/skills/`.
- **Ambiente de teste:** NUNCA usar credenciais de produção (Upstash Redis / HOST_PASSWORD de produção) em testes locais.

---

## CONTRATO Servidor ↔ Cliente (Aprovado antes da implementação)

1. **`RoomPlaybackState`** (em `server/src/types.ts` e `client/src/types.ts`):
   - `stateVersion: number` — inteiro monotônico (`+1` a cada comando do host ou auto-advance do servidor). O cliente descarta pacotes recebidos com `stateVersion < lastStateVersion`.
   - `activeSceneSummary: { id: string; name: string; emoji: string; color: string } | null` — resumo da cena ativa embutido no estado da sala para o ouvinte não precisar baixar o catálogo completo (`/api/scenes`, `/api/tracks`, `/api/playlists`, `/api/profiles`).
   - `hostOnline: boolean` — presença explícita do host na sala, separada de `listenerCount`.
   - `listenerCount: number` — conta **apenas ouvintes** (o host NÃO entra em `listenerCount`).
2. **Relógio (`clock:ping` / `clock:pong`)**:
   - `clock:pong` continua retornando `{ clientSentAt, serverNow }`; o cliente calcula `clockOffsetMs = serverNow - (clientSentAt + rttMs / 2)` com média móvel.
3. **Comandos (`host:command` / `POST /api/rooms/:code/command`)**:
   - `set_playlist` aceita `startIndex?: number` (elimina o `setTimeout(150ms, set_track)`).
   - `sync_heartbeat` aceita `positionSec` e opcionalmente `durationSec?: number` (para o cliente reportar a duração real descoberta pelo YouTube IFrame Player e o servidor persistir/armar o auto-advance).
4. **Presença (`room:join` / `room:listeners` / `GET /api/rooms/:code`)**:
   - `room:join` aceita `clientId?: string` (para deduplicar conexão HTTP vs WebSocket da mesma sessão).
   - `room:listeners` envia `{ code, listenerCount, hostOnline }`.
   - `GET /api/rooms/:code` e `room:join` retornam **404 / `{ ok: false, error, notFound: true }`** se a sala não existir (só host autenticado cria sala em `POST /api/rooms`, exceto a sala demo padrão `AB12CD` já semeada).
5. **Autenticação**:
   - `POST /api/rooms` exige `HOST_PASSWORD` (ou `requireHostAuth`).
   - Mutações globais (`/api/tracks`, `/api/playlists`, `/api/scenes`, `/api/profiles`, `/api/backup`) exigem `HOST_PASSWORD` (`x-host-password`).
   - Comandos de reprodução da sala aceitam `HOST_PASSWORD` ou `hostToken` **exclusivo daquela sala**.
6. **Healthcheck (`GET /api/health` / `GET /health`)**:
   - Expõe `status`, `app`, `storageProvider` (`'local' | 's3'`), `ephemeralStorage: boolean`, `maxUploadMb`, `cloudSync`, `serverTime`.

---

## Fila de Tarefas — Terminal 1 (`Antigravity` — `server/` + docs)

| # | Status | Tarefa | Arquivos |
|---|---|---|---|
| T1-1 | `concluída` | Auth bypass, timingSafeEqual, rate limit em `/auth`, escopo de `hostToken` | `server/src/middleware/auth.ts`, `server/src/routes/rooms.ts` |
| T1-2 | `concluída` | CORS estrito em produção, 404 para sala inexistente, TTL em `activeRooms`/Redis, throttle por socket | `server/src/index.ts`, `server/src/routes/rooms.ts`, `server/src/socket/roomManager.ts` |
| T1-3 | `concluída` | Sincronização servidor: `stateVersion`, `startIndex` em `set_playlist`, `durationSec` do YouTube, timer de auto-advance no servidor | `server/src/types.ts`, `server/src/socket/roomManager.ts`, `server/src/db/seed.ts`, `server/src/db/database.ts` |
| T1-4 | `concluída` | Presença: deduplicar `clientId`, `hostOnline` separado de `listenerCount`, sweep periódico + re-broadcast | `server/src/socket/roomManager.ts`, `server/src/routes/rooms.ts` |
| T1-5 | `concluída` | Não persistir `sync_heartbeat` em SQLite/Redis; separar rate limit GET vs escrita | `server/src/socket/roomManager.ts`, `server/src/index.ts` |
| T1-6 | `concluída` | Embutir `activeSceneSummary` em `RoomPlaybackState` | `server/src/types.ts`, `server/src/socket/roomManager.ts`, `server/src/db/seed.ts` |
| T1-7 | `concluída` | Health leve (`/api/ping`) + expor `storageProvider` / `ephemeralStorage` em `/api/health` e `/api/tracks` | `server/src/index.ts`, `server/src/routes/tracks.ts` |
| T1-8 | `concluída` | Atualizar `README.md`, `Dockerfile` e `.env.example` (`node:sqlite`, Upstash Redis, perfis, backup JSON, staging) | `README.md`, `Dockerfile`, `.env.example` |

## Fila de Tarefas — Terminal 2 (`Antigravity #2` — `client/`)

| # | Status | Tarefa | Arquivos |
|---|---|---|---|
| T2-1 | `concluída` | Remover resíduos de pôster/template (`HEX`, `Aa/Ff/Xx`, `Design Edge`, bolinhas, card branco) + nova tela Ouvinte atmosférica escura | `client/src/App.tsx`, `client/src/components/SceneModal.tsx` |
| T2-2 | `concluída` | Autoplay do ouvinte (`listenerUnlocked=false`, tratar `NotAllowedError`, remover volume duplicado) | `client/src/App.tsx` |
| T2-3 | `concluída` | YouTube >=200x200px, `onError` (100/101/150) + auto-skip + aviso, `visibilitychange`, sem caixa preta antes do unlock | `client/src/components/YouTubeEmbedPlayer.tsx`, `client/src/App.tsx` |
| T2-4 | `concluída` | Sincronização cliente (offset `serverNow`, `stateVersion`, teto `durationSec===0`, deriva 0.8s + `playbackRate`, `startIndex`, reportar `durationSec` do YT, `clientId` em `room:join`, 404 sala inexistente) | `client/src/types.ts`, `client/src/services/api.ts`, `client/src/components/PlayerBar.tsx`, `client/src/App.tsx` |
| T2-5 | `concluída` | Performance: não baixar catálogo quando `!isHost` (usar `activeSceneSummary`), isolar `PlayerBar`, `InteractiveBackground` via CSS vars, remover `Cinzel` | `client/index.html`, `client/src/App.tsx`, `client/src/components/InteractiveBackground.tsx`, `client/src/components/PlayerBar.tsx` |
| T2-6 | `concluída` | Acessibilidade desktop: `:focus-visible`, remover `select-none`, `<button>` nativos, `AnimatedPlayButton` semântico, modais com Escape/`role="dialog"`/focus trap, `prefers-reduced-motion`, contraste ≥4.5:1 | `client/src/index.css`, `client/src/components/AnimatedPlayButton.tsx`, `client/src/App.tsx`, modais |
| T2-7 | `concluída` | Atalho `Espaço` (play/pause do host) e `Escape` nos modais | `client/src/App.tsx` |
| T2-8 | `concluída` | Crossfade: volume alvo por ref, fade na camada ambiente, sem vazamento ao trocar cena rápido | `client/src/hooks/useAudioEngine.ts` |
| T2-9 | `concluída` | UX cold start ("Acordando servidor gratuito…" após 3s) + aviso de armazenamento temporário no upload quando `storageProvider==='local'` | `client/src/App.tsx`, `client/src/components/LibraryView.tsx`, `client/src/services/api.ts` |
| T2-10 | `concluída` | Design system: tokens semânticos em `:root` + Tailwind, eliminar literais hex, trocar `transition-all`, `overflow-x: clip`, favicon + meta description + OG em `client/index.html`, fonte display realmente usada | `client/index.html`, `client/tailwind.config.js`, `client/src/index.css`, `client/public/favicon.svg`, componentes |
| T2-11 | `concluída` | Refatoração final de `App.tsx` em hooks + componentes + Toasts/Modal de confirmação (substituir `alert/confirm`) | `client/src/hooks/useAudioEngine.ts`, `client/src/components/FeedbackContext.tsx`, `ListenerView.tsx`, `SceneGridView.tsx`, `HostAuthModal.tsx`, `App.tsx` |

---

## Log de Atividades
- `[T1]` Branch `melhorias/auditoria` criada a partir de `main`, `skills-lock.json` commitado nela, `.maestri/STATUS.md` criado e ping enviado ao Terminal 2 (`Antigravity #2`).
- `[T1]` Validação final ao vivo concluída em 2 abas desktop (`1440×900`, staging local isolado porta `3099`): build `client` + `server` OK (`0` erros), login Host + seleção de perfil OK, header desktop em linha única (`59px`), presença imediata (`Anfitrião online` + `1 ouvinte`), troca de cena + sincronia ao vivo OK, atalho `Espaço` após clique em cena (pausa/retoma em ambas abas) OK, erro de vídeo YouTube (toast + auto-skip) OK, 404 sala inexistente OK, `Escape` em modais + foco por teclado OK. `.maestri/CHECKLIST-STAGING.md` gerado. Aguardando validação do usuário no staging antes de qualquer merge em `main`.
- `[T2]` Fase 1 (`T2-1`, `T2-2`, `T2-3`, `T2-5`, `T2-6`, `T2-7`, `T2-8`, `T2-9`, `T2-10`) commitada em `9a73c7c`; `T2-4` commitada em `10df880`; `T2-11` (extração `useAudioEngine` + `ListenerView` + `SceneGridView` + `HostAuthModal` + `FeedbackProvider` Toasts/ConfirmModal sem `alert`/`confirm`) concluída e validada (`client tsc --noEmit` 0 erros, 0 padrões proibidos). Pronto para validação ao vivo integrada!
- `[T2]` Aplicados os 3 ajustes finais da validação ao vivo em `1440x900`: (1) re-emissão imediata de `room:join` com `clientId` no login/logout do Host para atualizar `hostOnline`/`listenerCount` na hora, (2) atalho `Espaço` alternando play/pause mesmo após clicar numa cena (com guarda `[data-play-toggle]` e `[role="dialog"]`), (3) cabeçalho do Host ajustado com `whitespace-nowrap` e padding compacto em 1 única linha sem quebra ou corte em `1280px–1440px`.
