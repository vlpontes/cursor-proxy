# cursor-proxy – Proxy para o Cursor

Use quando **nesta máquina** o Cursor funciona, mas **em outra máquina na mesma rede** não. Esta máquina vira um proxy que encaminha **apenas** o tráfego do Cursor.

**Na outra máquina (cliente):** configure o proxy **no editor**, não no sistema — assim só esse app usa o proxy; o resto continua pela saída normal. Funciona em qualquer fork baseado em VS Code que respeite `http.proxy`, por exemplo **Cursor**, **VS Code**, **VSCodium**.

---

## O Cursor usa mais de uma URL

Não é só `api2.cursor.sh`. O Cursor usa vários domínios (lista do fórum oficial):

| Domínio | Uso |
|--------|-----|
| **api2.cursor.sh** | Maioria das requisições de API, login |
| **api3.cursor.sh** | Cursor Tab (HTTP/2) |
| **api4.cursor.sh** | Cursor Tab por região |
| **agent.api5.cursor.sh** | Agentes (Background Agent) |
| **repo42.cursor.sh** | Indexação do codebase (HTTP/2) |
| **us-asia.gcpp.cursor.sh**, **us-eu.gcpp.cursor.sh**, **us-only.gcpp.cursor.sh** | Cursor Tab por região |
| **api.cursor.com** | API geral |
| **prod.authentication.cursor.sh** | Autenticação |
| **marketplace.cursorapi.com**, **cursor-cdn.com** | Extensões |
| **download.todesktop.com** | Atualizações do app |

O **cursor-proxy** permite conexões (CONNECT) para **todos** esses: qualquer `*.cursor.sh`, `*.cursor.com`, `*.cursorapi.com`, `cursor-cdn.com` e `download.todesktop.com` na porta 443, mais hosts de telemetria listados no código. Outros destinos são recusados.

Porta padrão: **3080**.

---

## Como executar (escolha uma abordagem)

| | **A) Node/npm na máquina** | **B) Container (Docker)** |
|---|---------------------------|---------------------------|
| **Melhor para** | Dev, cron 7h–23h com `scripts/` | Produção simples, restart automático |
| **Precisa de** | Node **22** LTS (recomendado), npm | Docker Engine + Compose v2 |
| **Porta na LAN** | `3080` no host | `3080` publicada (`-p` / compose) |
| **Em background** | `start-proxy.sh` ou cron | `restart: unless-stopped` no compose |
| **Logs** | `/tmp/cursor-proxy.log` | `docker compose logs -f` |

Na **Máquina B** (cliente): igual nas duas abordagens de hospedagem — `http.proxy` apontando para `http://<IP_MÁQUINA_A>:3080` no editor.

---

## Requisitos comuns (Máquina A)

- Repositório clonado; **rede LAN** até a porta **3080**; egress para domínios do Cursor (internet).
- **Firewall no host** (ex.: `ufw`) liberando **3080** — de preferência só para o IP da Máquina B.

Na **Máquina B**: editor instalado (Cursor, VS Code, VSCodium, etc.); **não** precisa de Node nem Docker na máquina cliente.

---

## Clonar o projeto

```bash
git clone <URL_DO_REPOSITORIO> cursor-proxy
cd cursor-proxy
git checkout develop
```

---

## Fluxo de branches (`develop` → `main`)

| Branch | Uso |
|--------|-----|
| **`develop`** | Integração: commits, PRs de trabalho, CI. **Branch padrão** para desenvolver. |
| **`main`** | Linha estável / release. Só entra conteúdo via **PR** a partir de `develop`. |

**Fluxo**

1. Trabalhe em `develop` (ou crie branch `feature/*` → PR para `develop`).
2. Com CI verde, abra **PR `develop` → `main`** para promover.
3. **Não** faça push direto em `main`.

**No GitHub (recomendado)** — [Settings → Branches](https://github.com/vlpontes/cursor-proxy/settings/branches):

- Proteger **`main`**: exigir PR, exigir status check **CI** (quando Actions estiver ativo).
- Opcional: proteger **`develop`** com exigência de PR para colaboradores.

Defina **default branch** = **`develop`** em [Settings → General](https://github.com/vlpontes/cursor-proxy/settings).

---

## Runtime Node.js

| Contexto | Versão |
|----------|--------|
| CI e imagem Docker | **Node 22** LTS |
| Uso em produção / novos hosts | **22** ou superior (paridade com CI) |

O código não depende de APIs específicas de uma release: em redes de uso real o proxy também rodou com **Node 18** e **20** sem alteração. Essas versões estão **EOL** no [calendário do Node](https://nodejs.org/en/about/previous-releases); para instalação nova, prefira **22+**.

---

## CI (GitHub Actions)

Em push/PR em **`develop`** ou **`main`**, o workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) roda **dois jobs** (nomes visíveis nos checks do PR):

| Job (nome no GitHub) | O que faz |
|----------------------|-----------|
| **App: npm syntax, audit, Snyk OSS & Trivy (repo)** | Instala deps, `npm run check`, `npm audit`, **Snyk Open Source**, **Trivy** no código/manifests |
| **Docker: build, smoke, Snyk image & Trivy (library)** | `docker build`, testes `/health` e CONNECT, **Snyk Container**, **Trivy** nas libs da imagem |

### Snyk (conta + token no GitHub)

O pipeline usa [Snyk](https://snyk.io/) via actions oficiais (`snyk/actions/node`, `snyk/actions/docker`). **É obrigatório** um token no repositório:

1. Crie login em [snyk.io](https://snyk.io) (plano Free cobre repos pessoais).
2. **Account settings** → copie o **Personal/Organization API token** (também chamado *Auth Token* para CLI).
3. No GitHub: [Settings → Secrets and variables → Actions](https://github.com/vlpontes/cursor-proxy/settings/secrets/actions) → **New repository secret**:
   - Nome: `SNYK_TOKEN`
   - Valor: o token do passo 2  

   Ou no terminal (com `gh` autenticado):

   ```bash
   gh secret set SNYK_TOKEN --repo vlpontes/cursor-proxy
   # cole o token quando solicitado
   ```

4. (Opcional) Em Snyk, importe o repositório para ver histórico no dashboard; o CI **não exige** importação manual para falhar/passar no PR — só o `SNYK_TOKEN`.

### Trivy (sem conta)

**Trivy** roda só na action: baixa o binário e a base de CVEs no runner. **Não** precisa conta Aqua.

### Ruleset em `main`

Os checks obrigatórios no merge em `main` usam **exatamente** os nomes dos jobs acima (altere o ruleset se renomear jobs no workflow).

### Reproduzir localmente (parte npm)

```bash
npm ci && npm run check && npm audit --audit-level=high
# Snyk/Trivy local: instale snyk CLI / trivy se quiser paridade total com o CI
```

---

## Abordagem A — Node/npm na máquina

**Debian/Ubuntu (exemplo):**

```bash
sudo apt update
sudo apt install -y nodejs npm git curl
node --version   # 22.x (veja "Runtime Node.js" acima)
npm ci           # ou: npm install
```

**Subir o proxy**

```bash
npm start                    # foreground (terminal aberto)
./scripts/start-proxy.sh    # background (PID em /tmp/cursor-proxy.pid)
```

Manutenção de deps: `npm update && npm audit`.

---

## Abordagem B — Container (Docker)

**Instalar Docker** (se ainda não tiver): [Docker Engine](https://docs.docker.com/engine/install/) + plugin Compose.

**Build e execução (recomendado):**

```bash
docker compose up -d --build
```

**Equivalente sem compose:**

```bash
docker build -t cursor-proxy .
docker run -d --name cursor-proxy --restart unless-stopped -p 3080:3080 cursor-proxy
```

**Operação**

```bash
docker compose ps
docker compose logs -f
docker compose restart
docker compose down
```

A imagem escuta em `0.0.0.0:3080` *dentro* do container; o mapeamento `3080:3080` expõe na interface do **host** — use o IP da Máquina A no `http.proxy` do editor, como na abordagem A.

**Rede host (opcional):** se quiser o mesmo comportamento de “processo nativo” (sem NAT de publish), use um override local:

```yaml
# docker-compose.override.yml (não versionado — ver .gitignore)
services:
  cursor-proxy:
    network_mode: host
```

Com `network_mode: host`, não use `ports:`; o processo usa a porta 3080 do host diretamente.

**Automação — escolha um comportamento:**

| Objetivo | O que fazer |
|----------|-------------|
| **Proxy ligado o tempo todo** | `docker compose up -d` uma vez. O `restart: unless-stopped` no compose faz o container **voltar** depois de reboot da máquina ou se o processo cair. **Não** use cron para isso. |
| **Só horário comercial (como o cron da abordagem npm)** | O `unless-stopped` **não** desliga à noite: o container fica de pé até você parar. Use **cron no host** para subir e descer nos mesmos horários: |

```cron
0 7 * * 1-5 cd /caminho/para/cursor-proxy && docker compose up -d
0 23 * * 1-5 cd /caminho/para/cursor-proxy && docker compose stop
```

- **7h:** garante que o container está rodando (seg–sex).
- **23h:** `compose stop` desliga de propósito; com `unless-stopped`, após um `stop` manual o Docker **não** religa sozinho no boot (até o próximo `up -d` das 7h).
- Se o processo **cair** entre 7h e 23h, o `unless-stopped` pode religar — isso é desejado (resiliência no horário de uso).

---

## Firewall (Máquina A)

**Firewall (recomendado restringir ao IP da Máquina B):**

```bash
sudo ufw allow from <IP_MÁQUINA_B> to any port 3080 proto tcp
sudo ufw deny 3080/tcp
sudo ufw reload
```

Ou, só para teste na LAN inteira: `sudo ufw allow 3080/tcp && sudo ufw reload`.

Anote o IP da Máquina A: `hostname -I`.

### Restringir IP do cliente no proxy (opcional)

Por padrão **qualquer host na LAN** que alcance a porta **3080** pode usar o proxy (só destinos Cursor, mas ainda assim pode gerar carga). Se quiser permitir **apenas a(s) Máquina(s) B**, use **uma** das opções abaixo — a lógica já está em `server.js`, **desativada** enquanto `ALLOWED_CLIENT_IPS` for lista vazia.

**Onde editar:** bloco `Opcional: restringir IP do cliente` no início de `server.js` (após as regras de domínio).

| Opção | O que fazer |
|-------|-------------|
| **A — Lista no código** | Comente `const ALLOWED_CLIENT_IPS = [];` e **descomente** o array de exemplo com os IPv4 da Máquina B. |
| **B — Variável de ambiente** | Comente `const ALLOWED_CLIENT_IPS = [];` e **descomente** a leitura de `process.env.ALLOWED_CLIENT_IPS`. Defina `192.168.1.20,192.168.18.50` (vírgula, sem espaços obrigatórios). |

**npm / script:** em `scripts/start-proxy.sh`, passe no `nohup`, por exemplo:

```bash
env ALLOWED_CLIENT_IPS="192.168.1.20" PORT="$PORT" "$NODE_BIN" server.js
```

**Docker:** descomente `ALLOWED_CLIENT_IPS` em `docker-compose.yml` ou use `environment` no override.

**Depois:** reinicie o proxy (`npm start`, `start-proxy.sh` ou `docker compose up -d --force-recreate`).

A checagem vale para **HTTP** (`/health`, etc.) e para **CONNECT** (o que o editor usa). IP visto costuma ser o IPv4 da Máquina B em LAN (`::ffff:192.168.x.x` é normalizado).

**Alternativa:** firewall no host (`ufw allow from <IP_MÁQUINA_B>`), sem mudar código — seção acima.

---

## Máquina B (cliente — Cursor, VS Code, VSCodium, …)

Em editores no estilo VS Code, o proxy é **por aplicativo** (`settings.json`), não proxy global do SO.

1. Abra as configurações JSON do usuário:
   - **Cursor / VS Code / VSCodium:** **Ctrl+Shift+P** → **“Open User Settings (JSON)”** (ou equivalente no menu).
2. Adicione (troque pelo IP da Máquina A):
   ```json
   "http.proxy": "http://192.168.1.10:3080",
   "http.proxySupport": "on"
   ```
3. Salve e **reinicie o editor**.

Para **`cursor-agent`** no terminal (CLI do Cursor; não lê `http.proxy` do IDE), exporte na sessão:

```bash
export HTTP_PROXY="http://<IP_MÁQUINA_A>:3080"
export HTTPS_PROXY="$HTTP_PROXY"
export NODE_USE_ENV_PROXY=1
```

---

## Teste

Na Máquina A:

```bash
curl http://localhost:3080/health
```

Resposta esperada: `{"status":"ok","name":"cursor-proxy"}`.

---

## Scripts (abordagem A — npm)

| Script | Função |
|--------|--------|
| `scripts/start-proxy.sh` | Sobe o proxy em background (`/tmp/cursor-proxy.pid`, log em `/tmp/cursor-proxy.log`) |
| `scripts/stop-proxy.sh` | Para o processo pelo PID file |
| `scripts/install-cron.sh` | Instala/atualiza entradas no crontab do usuário |
| `npm start` | Modo foreground (`node server.js`) |

Variáveis opcionais: `PORT`, `PID_FILE`, `LOG_FILE`, `PROXY_PATH`, `ALLOWED_CLIENT_IPS` (ver [restringir IP do cliente](#restringir-ip-do-cliente-no-proxy-opcional)).

---

## Crontab (abordagem A — npm)

O proxy pode subir sozinho em dias úteis, no horário comercial.

| Horário | Dias | Ação |
|---------|------|------|
| **07:00** | Segunda–sexta (`1-5`) | Inicia o proxy |
| **23:00** | Segunda–sexta (`1-5`) | Para o proxy |

**Instalar ou atualizar** (grava caminhos absolutos da pasta atual):

```bash
bash scripts/install-cron.sh
```

**Exemplo** do que o instalador adiciona (caminhos reais dependem de onde você clonou o repo):

```cron
0 7 * * 1-5 /caminho/para/cursor-proxy/scripts/start-proxy.sh
0 23 * * 1-5 /caminho/para/cursor-proxy/scripts/stop-proxy.sh
```

- **Editar manualmente:** `crontab -e`
- **Conferir:** `crontab -l | grep cursor-proxy`

Fins de semana o cron **não** inicia o serviço; use `scripts/start-proxy.sh` manualmente se precisar.

---

## Se na Máquina B ainda não funcionar

1. **Teste de rede:** `curl http://<IP_DA_MÁQUINA_A>:3080/health` na Máquina B.
2. **IP:** use o da LAN (`hostname -I`), não `127.0.0.1`.
3. **Firewall na Máquina A:** porta **3080** liberada para a rede local.
4. **Settings JSON do editor:** só `http://IP:3080`, sem barra final, com `"http.proxySupport": "on"`. Vale para Cursor, VS Code, Codium e forks parecidos.
5. **Logs na Máquina A:** abordagem A → `tail -f /tmp/cursor-proxy.log`; abordagem B → `docker compose logs -f`. Devem aparecer `CONNECT` para hosts do Cursor.