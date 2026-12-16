# Checklist de Validação em Staging — Ambiência (`melhorias/auditoria`)

> **Branch de homologação:** `melhorias/auditoria`
> **Regra obrigatória:** NÃO fazer merge nem push para `main` antes de concluir todos os itens abaixo e receber aprovação explícita.

---

## 1. Variáveis de ambiente (Novas e Isolamento de Staging)

Nenhuma variável obrigatória nova quebra o deploy existente. Para rodar o **staging** isolado de produção, configure no serviço de staging (ou `.env` local):

| Variável | Obrigatória no Staging? | Valor / Recomendação | Finalidade |
|---|---|---|---|
| `HOST_PASSWORD` | **Sim** | Senha exclusiva de staging (nunca a de produção) | Senha universal de mestre (comparada via `crypto.timingSafeEqual`) |
| `CORS_ORIGINS` | **Sim (produção/staging)** | `https://<seu-staging>.onrender.com` | Agora **estrito em produção** — origens fora da lista são bloqueadas |
| `UPSTASH_REDIS_REST_URL` | Opcional | URL de banco Upstash **separado** (ou vazio para teste local) | Persistência automática de links, perfis, playlists e cenas |
| `UPSTASH_REDIS_REST_TOKEN` | Opcional | Token do banco Upstash de staging | Autenticação REST do Upstash Redis |
| `CLOUD_BACKUP_REDIS_KEY` | **Recomendado se compartilhar Redis** | `staging:ambiencia:library:v1` | Isola snapshot da biblioteca para não sobrescrever produção |
| `REDIS_KEY_PREFIX` *(nova)* | **Recomendado se compartilhar Redis** | `staging:` (padrão `""` em produção) | Prefixa chaves `room:*` e `room_token:*` no Redis |
| `STORAGE_PROVIDER` | Opcional | `local` (padrão) ou `s3` | Se `local` em produção/Render, `/api/health` e `/api/tracks` retornam `ephemeralStorage: true` |

---

## 2. Formato de dados (SQLite e Upstash Redis)

- **SQLite:** **Nenhuma migração destrutiva necessária.** O schema de tabelas (`master_profiles`, `tracks`, `playlists`, `playlist_tracks`, `scene_buttons`, `rooms`) não teve colunas removidas nem renomeadas.
- **`rooms.state_json`:** novos campos (`stateVersion`, `activeSceneSummary`, `hostOnline`) são hidratados automaticamente com valores padrão seguros caso o registro antigo não os possua.
- **Upstash Redis (`ambiencia:library:v1`):** formato `version: 1` mantido 100% compatível.
- **Chaves de sala no Redis (`room:*`, `room_token:*`):** agora gravadas com TTL de 24h (`ex: 86400`) e prefixo opcional `REDIS_KEY_PREFIX`.

---

## 3. Passo a passo para validar no Staging (Desktop `1024px+`, 2 abas)

Abra **Aba 1 (Host)** em `https://<staging>/` e **Aba 2 (Ouvinte)** em `https://<staging>/sala/AB12CD`.

### A. Segurança & Salas
- [ ] **Auth bypass bloqueado:** tentar `POST /api/rooms` sem `x-host-password` deve retornar `401`.
- [ ] **Sala inexistente (404):** abrir `https://<staging>/sala/NAOEXISTE` na Aba 2 deve exibir a tela *"Sala não encontrada"* com botão *"Voltar para a sala principal (AB12CD)"*, sem criar sala fantasma no banco.
- [ ] **Rate limit de login:** múltiplas tentativas inválidas seguidas em `/api/rooms/auth` devem responder `401` e, após 20 tentativas em 15 min, `429`.

### B. Login do Host & Perfis de Mestre
- [ ] Na **Aba 1**, clicar em **Painel do mestre** → testar que `Escape` fecha o modal.
- [ ] Reabrir, informar a `HOST_PASSWORD` de staging → avançar para a seleção de **Perfil de Mestre** → selecionar `Mestre Principal` (ou criar um novo perfil) e confirmar que apenas as playlists/cenas daquele perfil aparecem.
- [ ] Conferir no cabeçalho desktop (`1280px–1440px`) que todos os botões ficam em **uma linha limpa**, sem corte de texto.

### C. Entrada do Ouvinte, Autoplay & Visual
- [ ] Na **Aba 2** (`/sala/AB12CD`), confirmar visual escuro atmosférico sem resíduos de template (`HEX #`, `Aa/Ff/Xx`, `Design Edge`, cartão branco) e **sem caixa preta do YouTube** antes do desbloqueio.
- [ ] Conferir no DevTools → Network da Aba 2 que **não** houve requisições para `/api/tracks`, `/api/playlists`, `/api/scenes` ou `/api/profiles`.
- [ ] Clicar em **Entrar e ouvir** → confirmar liberação do áudio e presença de **apenas um controle de volume** (sem slider duplicado no rodapé).

### D. Presença em Tempo Real (`hostOnline` e `listenerCount`)
- [ ] Com Aba 1 logada como Host e Aba 2 como Ouvinte, confirmar que ambas mostram **`Anfitrião online`** e **`1 ouvinte`** (o Host **não** é contado como ouvinte).
- [ ] Fechar ou trocar a Aba 2 de sala → confirmar que a Aba 1 atualiza imediatamente para **`0 ouvintes`**.
- [ ] Na Aba 1, alternar para *Modo ouvinte* (`Anfitrião ativo`) → confirmar que a Aba 2 muda para **`Anfitrião ausente`**.

### E. Troca de Cena, Sincronização & Crossfade
- [ ] Na Aba 1, disparar a cena **Floresta** (ou tecla `1`) → confirmar que a Aba 2 muda imediatamente para *Floresta*, inicia a faixa sincronizada e aplica a camada ambiente de chuva.
- [ ] Disparar a cena **Batalha** (ou tecla `2`) → confirmar crossfade suave, atualização da atmosfera visual na Aba 2 e tempo sincronizado (`< 0.8s` de diferença).
- [ ] Na aba **Playlists**, clicar diretamente na 2ª ou 3ª faixa → confirmar troca atômica via `startIndex` (sem tocar a faixa 1 antes).

### F. YouTube (`>=200×200px` e Erro `100/101/150`)
- [ ] Tocar uma faixa do YouTube → confirmar que o player embutido renderiza com **mínimo `200×200px`** e reporta a duração real (a barra não fica presa em `XX:XX / 0:00`).
- [ ] Adicionar/tocar um link do YouTube inválido ou com incorporação bloqueada → confirmar toast/aviso ao Host e **pulo automático** para a próxima faixa da fila.

### G. Teclado, Foco & Acessibilidade (Desktop)
- [ ] Pressionar **`Espaço`** no painel do Host logo após clicar em uma cena → confirmar que pausa e retoma a reprodução (em sincronia com a Aba 2).
- [ ] Navegar com **`Tab`** pela barra superior, cenas, fila e barra do player → confirmar anel `:focus-visible` nítido em todos os controles e ausência de `select-none` bloqueando seleção de texto.
- [ ] Abrir **Novo botão de cena** e **Perfis de Mestre** → confirmar foco preso no modal (focus trap) e fechamento via **`Escape`**.

### H. Cold Start & Armazenamento Temporário
- [ ] Na aba **Biblioteca**, quando `STORAGE_PROVIDER=local` em ambiente efêmero, confirmar o aviso claro no card de upload informando que arquivos MP3/M4A locais podem ser perdidos na hibernação (e recomendando links ou S3/R2).
- [ ] No primeiro carregamento com servidor hibernando (>3s), confirmar exibição da mensagem *"Acordando servidor gratuito…"* com opção de tentar novamente.
