# Ambiência — Trilhas Sonoras Sincronizadas por Cenas (RPG, Streams & Eventos)

**Ambiência** é uma aplicação web full-stack projetada para mestres de RPG, streamers e organizadores de eventos. O mestre controla trilhas sonoras por **botões de situação (cenas)** com **crossfade**, **camada independente de som ambiente em loop** (chuva, lareira, mar), **perfis de mestre com playlists e cenas separadas** e **sincronização em tempo real via Socket.IO** para que qualquer ouvinte escute pelo navegador através de um link curto (`/sala/AB12CD`) sem criar conta.

---

## Arquitetura e Stack

```text
ambiencia/
├── client/                              # Frontend React 18 + Vite + TypeScript + Tailwind CSS
│   ├── src/
│   │   ├── components/
│   │   │   ├── YouTubeEmbedPlayer.tsx   # Ponte oficial da YouTube IFrame Player API
│   │   │   ├── SceneModal.tsx           # Criação/edição de botões de cena
│   │   │   ├── ProfileManagerModal.tsx  # Perfis de mestre (playlists e cenas separadas)
│   │   │   ├── CloudBackupPanel.tsx     # Status do Upstash Redis + Exportar/Importar JSON
│   │   │   ├── LibraryView.tsx          # Upload MP3/M4A + links YouTube/YT Music + busca/tags
│   │   │   └── PlaylistEditorView.tsx   # Reordenação, duplicação e gestão de playlists
│   │   ├── services/api.ts              # Cliente HTTP tipado com autenticação de mestre
│   │   └── App.tsx                      # Engine de áudio, sincronia Socket.IO e painel desktop
├── server/                              # Backend Node.js 22+ + Express + Socket.IO
│   ├── src/
│   │   ├── db/
│   │   │   ├── database.ts              # SQLite nativo (node:sqlite) + fallback JSON puro
│   │   │   ├── cloudPersistence.ts      # Snapshot automático no Upstash Redis (links, perfis, playlists, cenas)
│   │   │   └── seed.ts                  # Seed automático + hidratação do Upstash Redis no boot
│   │   ├── middleware/auth.ts           # Senha universal (timingSafeEqual) + token por sala
│   │   ├── routes/                      # /profiles, /tracks, /playlists, /scenes, /rooms, /backup
│   │   ├── socket/roomManager.ts        # Salas em tempo real, stateVersion, presença e auto-advance
│   │   ├── storage/StorageProvider.ts   # LocalDiskStorageProvider + S3StorageProvider (R2/S3)
│   │   └── utils/youtube.ts             # Metadados oficiais via oEmbed / feed XML
├── .env.example                         # Variáveis de ambiente documentadas
├── render.yaml                          # Blueprint de deploy unificado no Render
├── Dockerfile                           # Build multi-stage Node 22
└── package.json                         # Scripts na raiz
```

---

## Como Rodar Localmente

### Pré-requisitos
- **Node.js 22.5+** (usa `node:sqlite` nativo, sem dependências nativas externas).

### 1. Instalar dependências e configurar ambiente
```bash
npm run install:all
cp .env.example server/.env
```
Edite `server/.env` com uma `HOST_PASSWORD` local. **Nunca use credenciais de produção em ambiente local ou de testes.**

### 2. Rodar em desenvolvimento (Hot Reload)
Em dois terminais:
```bash
npm run dev:server   # API + Socket.IO na porta 3001
npm run dev:client   # Vite em http://localhost:5173 (com proxy para 3001)
```

### 3. Build e execução unificada (Produção local)
```bash
npm run build
npm run start        # Serve API + Socket.IO + SPA compilada em http://localhost:3001
```

### 4. Verificação automatizada contra emojis
```bash
npm run lint:emoji   # Falha se qualquer emoji Unicode ou símbolo-ícone de texto voltar ao repositório
```

---

## Funcionalidades Principais

- **Cenas iniciais de exemplo:** Floresta, Batalha, Taverna, Mar, Suspense e Chuva (identificadas por ícones SVG monocromáticos e atalhos numéricos `1`–`6`).
- **Perfis de Mestre + Senha Universal:** uma senha universal (`HOST_PASSWORD`) libera o modo Mestre; dentro dele, cada mestre cria e alterna seu próprio perfil com **playlists e cenas separadas**, compartilhando a mesma Biblioteca de faixas.
- **Sincronização em Tempo Real:** `Socket.IO` com compensação de offset de relógio (`clock:ping`/`clock:pong`), `stateVersion` monotônico contra condições de corrida, auto-advance no servidor e presença real separando **Mestre online** (`hostOnline`) de **ouvintes** (`listenerCount`).
- **Persistência em Nuvem (Upstash Redis) + Backup JSON:** com `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` configurados, todas as alterações em perfis, músicas por link (YouTube / YouTube Music), playlists e cenas são sincronizadas automaticamente e restauradas no boot após hibernação. A aba **Biblioteca** também oferece **Exportar/Importar JSON** manual (modos *Mesclar* ou *Substituir*).
- **Segurança:** comparação de senha em tempo constante (`crypto.timingSafeEqual`), rate limit dedicado contra força bruta em `/api/rooms/auth`, criação de salas protegida pela senha universal, rejeição `404` para códigos de sala inexistentes (sem criar salas fantasma), CORS estrito em produção e throttle de comandos por socket.

---

## Deploy no Render e Ambiente de Staging

### Produção (`render.yaml`)
O arquivo `render.yaml` configura o build unificado (`npm run render-build`) e healthcheck em `/health`.

### Limitações do Render Free
1. **Cold start (hibernação):** após ~15 min sem acessos, a instância hiberna e o primeiro carregamento leva 30–50 segundos. O cliente usa `/api/ping` e exibe aviso amigável durante a inicialização.
2. **Disco efêmero (`STORAGE_PROVIDER=local`):** arquivos `.mp3`/`.m4a` enviados manualmente somem quando o servidor hiberna ou faz redeploy. Links do YouTube/YouTube Music, perfis, playlists e cenas **sobrevivem** graças ao Upstash Redis (`cloudPersistence.ts`). Para preservar MP3/M4A permanentemente, configure `STORAGE_PROVIDER=s3` (Cloudflare R2 ou AWS S3).

### Como configurar um ambiente de Staging seguro
1. Crie um segundo Web Service no Render apontando para a branch de homologação (ex.: `melhorias/auditoria`) — **nunca aponte staging para o banco Redis de produção sem isolamento**.
2. Defina variáveis próprias para o staging:
   - `HOST_PASSWORD=<senha-de-staging>`
   - `CLOUD_BACKUP_REDIS_KEY=staging:ambiencia:library:v1`
   - `REDIS_KEY_PREFIX=staging:`
   - (Idealmente use um banco Upstash Redis gratuito separado para staging.)
   - `CORS_ORIGINS=https://<seu-staging>.onrender.com`
3. Valide o checklist em `.maestri/CHECKLIST-STAGING.md` antes de promover alterações para `main`.

---

## Armazenamento S3 / Cloudflare R2 (Opcional)

Para manter arquivos MP3/M4A fora do disco efêmero e atender dezenas/centenas de ouvintes sem saturar o processo Node:

```env
STORAGE_PROVIDER=s3
S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=ambiencia-audio
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_PUBLIC_BASE_URL=https://cdn.seudominio.com
```

---

## Endpoints Principais

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/api/ping` | Público | Ping ultraleve para detecção de cold start |
| `GET` | `/api/health` | Público | Status do servidor, `storageProvider`, `ephemeralStorage` e `cloudSync` |
| `POST` | `/api/rooms/auth` | Público (rate limit 20/15min) | Valida senha universal de mestre |
| `POST` | `/api/rooms` | Senha universal | Cria nova sala com código curto |
| `GET` | `/api/rooms/:code` | Público | Retorna estado da sala (`404` se não existir) |
| `GET/POST/PATCH/DELETE` | `/api/profiles` | Leitura pública / Escrita mestre | Perfis de mestre |
| `GET/POST/PATCH/DELETE` | `/api/playlists` | Leitura pública / Escrita mestre | Playlists por perfil (`?profileId=`) |
| `GET/POST/PATCH/DELETE` | `/api/scenes` | Leitura pública / Escrita mestre | Botões de cena por perfil (`?profileId=`) |
| `GET/POST/PATCH/DELETE` | `/api/tracks` | Leitura pública / Escrita mestre | Biblioteca de faixas (MP3/M4A e YouTube) |
| `GET/POST` | `/api/backup/*` | Status público / Export-Import-Sync mestre | Backup JSON e sincronização Upstash Redis |
