# Rotina — Produtividade & Finanças

Aplicação web **100% offline, self-hosted e multiusuário** para controle híbrido de vida pessoal ou empresarial. Une em uma interface única (Dark Mode por padrão, responsiva para PC e celular como PWA):

- **Chamados / Tickets com prioridade (estilo GLPI):** visualização em **Lista** ou **Kanban** (`Aberto`, `Em Andamento`, `Aguardando`, `Concluído`), filtros, prazos, acompanhamentos/comentários e integração direta com o Financeiro.
- **Checklist de Rotina Diária:** agrupamento por período do dia ou categoria, barra de progresso, histórico dos últimos 7 dias e reset automático diário à meia-noite.
- **Calendário mensal interativo:** exibe vencimentos de chamados, datas importantes e lançamentos financeiros na mesma grade, com criação já vinculada à data.
- **Módulo Financeiro (estilo Organizze):** contas bancárias/carteira com saldo calculado em tempo real, cartões de crédito (fatura atual vs. limite disponível) e fluxo de caixa agrupado por data com baixa em 1 clique.
- **Categorias livres por usuário:** cada conta adapta o app para uso pessoal ou empresarial criando suas próprias categorias com cor, ícone e tipo.
- **Autenticação JWT isolada + Backup/Restauração:** cada usuário vê exclusivamente seus próprios dados, com exportação/importação em `.json` ou download direto do arquivo `.sqlite`.
- **PWA (App no celular):** manifesto, ícone e Service Worker para adicionar à tela inicial via rede local.

---

## Stack Tecnológica

- **Frontend:** React 18, Vite 6, Tailwind CSS 3, Lucide React (PWA)
- **Backend:** Node.js 22, Express 4, `bcryptjs`, `jsonwebtoken`
- **Banco de Dados:** SQLite (`better-sqlite3`, `journal_mode=DELETE` para compatibilidade com Docker Desktop no Windows e backup em arquivo único `./data/database.sqlite`)
- **Infraestrutura:** Docker multi-stage + Docker Compose

---

## Como rodar com Docker (recomendado)

### Pré-requisitos
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (ou Docker Engine + Compose)

### Passos

```bash
# 1. Clone o repositório
git clone https://github.com/CleutoMugetsu/RotaDiaria.git
cd RotaDiaria

# 2. Crie o arquivo .env com as credenciais do usuário admin padrão
cp .env.example .env
# (No PowerShell: Copy-Item .env.example .env)
# Edite ADMIN_NAME, ADMIN_EMAIL e ADMIN_PASSWORD conforme desejar

# 3. Construa a imagem e suba o container em segundo plano
docker compose up -d --build
```

### Acesso
- **No computador:** `http://localhost:3010`
- **No celular (mesma rede Wi-Fi):** `http://<IP-DO-PC>:3010`
- O cadastro público está desabilitado. Faça login com `ADMIN_EMAIL` e `ADMIN_PASSWORD` definidos no `.env` (para alterar a senha depois, basta editar o `.env` e rodar `docker compose up -d`).
- Usuários com perfil **Administrador** veem a aba **Configurações** no menu lateral para cadastrar, editar e excluir outros usuários (cada um com seus próprios dados isolados).

### Comandos úteis

```bash
# Ver logs em tempo real
docker compose logs -f rotina

# Verificar status
docker compose ps

# Parar o container
docker compose down

# Atualizar após alterações no código
docker compose up -d --build
```

### Persistência e Backup
- Todos os dados ficam salvos em **`./data/database.sqlite`** (volume `./data:/app/data`).
- Para backup manual, basta copiar esse arquivo.
- Pela interface, clique em **Backup** no rodapé do menu lateral para baixar um backup completo em `.json`, baixar o `.sqlite` ou restaurar a partir de um `.json`.

---

## Como rodar localmente (desenvolvimento)

### Pré-requisitos
- Node.js 22+

### Backend (porta `3000`)

```bash
cd backend
npm install
npm start
```

### Frontend (porta `5173`, com proxy `/api` → `localhost:3000`)

```bash
cd frontend
npm install
npm run dev
```

> **Observação no Windows (PowerShell):** se `npm` estiver bloqueado pela política de execução de scripts, substitua por `npm.cmd` (ex.: `npm.cmd install`, `npm.cmd run dev`, `npm.cmd start`).

---

## Variáveis de ambiente opcionais

| Variável | Padrão | Descrição |
| :--- | :--- | :--- |
| `ADMIN_NAME` | `Administrador` | Nome do usuário admin padrão |
| `ADMIN_EMAIL` | `admin@rotina.local` | E-mail de login do admin padrão |
| `ADMIN_PASSWORD` | *(definida no `.env`)* | Senha do admin (sincronizada ao reiniciar) |
| `PORT` | `3000` | Porta interna do Express |
| `DB_PATH` | `./data/database.sqlite` | Caminho do arquivo SQLite |
| `JWT_SECRET` | Gerado em `./data/.jwt_secret` | Segredo para assinatura dos tokens JWT |
| `AUTO_BACKUP_ENABLED` | `true` | Ativa/desativa o backup automático em `./data/backups/` |
| `AUTO_BACKUP_INTERVAL_HOURS` | `24` | Intervalo em horas entre snapshots automáticos |
| `AUTO_BACKUP_KEEP` | `14` | Quantidade de snapshots mantidos na rotação |
| `SQLITE_JOURNAL_MODE` | `DELETE` | Modo de journal do SQLite (`DELETE` recomendado no Windows/Docker) |
| `TZ` | `America/Sao_Paulo` | Fuso horário no container Docker |

---

## Documentação do Projeto

- [docs/PLANO.md](docs/PLANO.md) — Linha do tempo completa da jornada (Passado → Presente → Futuro)
- [docs/CHANGELOG.md](docs/CHANGELOG.md) — Registro técnico de todas as mudanças e validações
- [docs/HTTPS_E_BACKUP.md](docs/HTTPS_E_BACKUP.md) — Guia de HTTPS local com Caddy e backup automático agendado
