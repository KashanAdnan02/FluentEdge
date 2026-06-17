# FluentEdge

AI-powered grammar and spelling assistant for the web — a Grammarly-style Chrome extension backed by a Fastify API and Groq LLM.

## Architecture

- **`apps/extension`** — Chrome MV3 extension (React + Vite + CRXJS)
- **`apps/api`** — Fastify REST API with JWT auth, rate limiting, and Groq analysis
- **`packages/shared`** — Shared TypeScript types for API contracts

## Prerequisites

- Node.js 20+
- Docker (for local PostgreSQL)
- [Groq API key](https://console.groq.com/)

## Local setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
cp apps/extension/.env.example apps/extension/.env
```

Edit `.env` and set:

- `GROQ_API_KEY` — your Groq API key
- `JWT_SECRET` — a long random string

### 3. Start PostgreSQL

```bash
npm run db:up
```

### 4. Run database migrations

```bash
cd apps/api
DATABASE_URL=postgresql://fluentedge:fluentedge@localhost:5432/fluentedge npx prisma migrate dev
```

Or from the repo root (with `.env` present):

```bash
npm run db:migrate
```

### 5. Start the API

```bash
npm run dev:api
```

API runs at `https://fluentedge-api.vercel.app/`. Health check: `GET /health`.

### 6. Start the extension (dev)

```bash
npm run dev:extension
```

Load the extension in Chrome:

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select `apps/extension/dist` (after first `npm run build:extension`) or use the dev server output folder shown by Vite

For production build:

```bash
npm run build:extension
```

Then load `apps/extension/dist`.

### 7. Use FluentEdge

1. Click the FluentEdge icon → **Create an account** or **Sign in**
2. Visit any page with a text field (e.g. Gmail, a `<textarea>` on a test page)
3. Type text with grammar/spelling mistakes
4. After ~800ms, the **FE** pill appears with a suggestion count
5. Click the pill to open the sidebar → **Accept** or **Dismiss** fixes

## API endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | No | Health check |
| POST | `/v1/auth/register` | No | Create account |
| POST | `/v1/auth/login` | No | Sign in |
| POST | `/v1/auth/refresh` | No | Refresh access token |
| POST | `/v1/analyze` | Yes | Grammar/spelling analysis |
| GET | `/v1/preferences` | Yes | Get user preferences |
| PUT | `/v1/preferences` | Yes | Update preferences |

### Example: analyze

```bash
# Login first
TOKEN=$(curl -s -X POST https://fluentedge-api.vercel.app//v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"yourpassword"}' \
  | jq -r .accessToken)

curl -X POST https://fluentedge-api.vercel.app//v1/analyze \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"text":"Their going to the store tomorow.","language":"en"}'
```

## Deployment

### Database — Neon (recommended)

1. Create a project at [neon.tech](https://neon.tech)
2. Copy the connection string → set as `DATABASE_URL`
3. Run migrations against production:

```bash
cd apps/api
DATABASE_URL="your-neon-url" npx prisma migrate deploy
```

### API — Railway or Render

**Railway:**

1. Connect this repo to [Railway](https://railway.app)
2. Add a PostgreSQL plugin (or use Neon `DATABASE_URL`)
3. Set environment variables:
   - `DATABASE_URL`
   - `GROQ_API_KEY`
   - `JWT_SECRET`
   - `NODE_ENV=production`
   - `CORS_ORIGIN=chrome-extension://YOUR_EXTENSION_ID`
4. Deploy using `apps/api/Dockerfile` or set start command: `npm run start --workspace=@fluentedge/api`

**Render:**

1. Create a **Web Service** from the repo
2. Build: `npm install && npm run build --workspace=@fluentedge/shared && npm run db:generate --workspace=@fluentedge/api && npm run build --workspace=@fluentedge/api`
3. Start: `node apps/api/dist/index.js`
4. Add the same env vars as above

After deploy, update `apps/extension/.env`:

```
VITE_API_URL=https://your-api.railway.app
```

Rebuild the extension and reload it in Chrome.

### Extension — Chrome Web Store

1. `npm run build:extension`
2. Zip the `apps/extension/dist` folder
3. Submit to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
4. Provide a privacy policy explaining that user text is sent to your API for analysis

## Security notes

- Groq API key stays on the server only
- Passwords hashed with bcrypt (cost 12)
- Refresh tokens stored hashed in PostgreSQL
- Access tokens live in `chrome.storage.session` (cleared on browser close)
- Rate limits: 60 req/hour per IP, 20 req/min burst on `/v1/analyze`
- User text is not logged in production (only `requestId` + char count)

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev:api` | Start API with hot reload |
| `npm run dev:extension` | Start extension dev server |
| `npm run build` | Build all workspaces |
| `npm run db:up` | Start Docker Postgres |
| `npm run db:migrate` | Run Prisma migrations |

## Project structure

```
FluentEdge/
├── apps/
│   ├── api/                 # Fastify backend
│   │   ├── prisma/          # Schema + migrations
│   │   └── src/
│   │       ├── routes/      # auth, analyze, preferences
│   │       ├── services/    # Groq integration
│   │       └── plugins/     # JWT auth
│   └── extension/           # Chrome MV3 extension
│       └── src/
│           ├── background.ts
│           ├── popup/
│           └── content/     # Field detection + overlay UI
├── packages/shared/         # Shared types
└── docker-compose.yml
```

## License

Private — all rights reserved.
