# cursor-proxy – Proxy para o Cursor

Use quando **nesta máquina** o Cursor funciona, mas **em outra máquina na mesma rede** não. Esta máquina vira um proxy que encaminha **apenas** o tráfego do Cursor.

**Na outra máquina:** configure o proxy **só no Cursor** (não no sistema), assim só o Cursor usa o proxy; o resto das aplicações continua pela saída padrão.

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

## Requisitos (Máquina A)

| Item | Detalhe |
|------|---------|
| **Node.js** | **18+** (testado com v20). Runtime para `server.js`. |
| **npm** | Para instalar dependências (`express`, `http-proxy-middleware`). Não é preciso instalar pacotes globais. |
| **Rede** | As duas máquinas na mesma LAN (ou rota até a porta do proxy). |
| **Opcional** | `git` (clonar o repo), `curl` (testar `/health`), `ufw` (firewall). |

**Debian/Ubuntu (exemplo):**

```bash
sudo apt update
sudo apt install -y nodejs npm git curl
node --version   # deve ser >= 18
npm --version
```

Só na **Máquina B** (cliente): Cursor instalado; **não** precisa de Node/npm para o proxy HTTP do IDE.

---

## Instalação do projeto (Máquina A)

```bash
git clone <URL_DO_REPOSITORIO> cursor-proxy
cd cursor-proxy
npm ci          # ou: npm install
```

- Rode **`npm ci`** se existir `package-lock.json` (reprodutível); **`npm install`** também serve.
- Dependências ficam em `node_modules/` (já listadas no lock; nada extra manual).
- Atualizar deps e checar segurança: `npm update && npm audit`

---

## Passo a passo

### Máquina A (onde o Cursor funciona — hospeda o proxy)

**Primeira vez** (após `npm ci` / `npm install`):

```bash
cd cursor-proxy
npm start
```

**Em background** (persiste ao fechar o terminal):

```bash
./scripts/start-proxy.sh
```

Anote o IP: `hostname -I`.

**Firewall (recomendado restringir ao IP da Máquina B):**

```bash
sudo ufw allow from <IP_MÁQUINA_B> to any port 3080 proto tcp
sudo ufw deny 3080/tcp
sudo ufw reload
```

Ou, só para teste na LAN inteira: `sudo ufw allow 3080/tcp && sudo ufw reload`.

### Máquina B (onde o Cursor não funciona)

1. No Cursor: **Ctrl+Shift+P** → **“Open User Settings (JSON)”**.
2. Adicione (troque pelo IP da Máquina A):
   ```json
   "http.proxy": "http://192.168.1.10:3080",
   "http.proxySupport": "on"
   ```
3. Salve e reinicie o Cursor.

Para **`cursor-agent` no terminal** (não usa `http.proxy` do IDE), exporte na sessão:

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

## Scripts

| Script | Função |
|--------|--------|
| `scripts/start-proxy.sh` | Sobe o proxy em background (`/tmp/cursor-proxy.pid`, log em `/tmp/cursor-proxy.log`) |
| `scripts/stop-proxy.sh` | Para o processo pelo PID file |
| `scripts/install-cron.sh` | Instala/atualiza entradas no crontab do usuário |
| `npm start` | Modo foreground (`node server.js`) |

Variáveis opcionais: `PORT`, `PID_FILE`, `LOG_FILE`, `PROXY_PATH`.

---

## Crontab (automação na máquina que hospeda o proxy)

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
4. **Settings JSON:** só `http://IP:3080`, sem barra final, com `"http.proxySupport": "on"`.
5. **Logs na Máquina A:** `tail -f /tmp/cursor-proxy.log` — devem aparecer `CONNECT` para hosts do Cursor.