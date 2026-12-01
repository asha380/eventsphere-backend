# EventSphere — Backend API

Express 5 + MongoDB (Mongoose) REST API for **EventSphere Management**.

- Live API: https://eventsphere-backend-orcin.vercel.app/api
- Live website: https://event-sphere-frontend-one.vercel.app
- **Full docs** (setup, env variables, demo logins, API list): see the main repo → https://github.com/Haya2409c/EventSphere#readme

## Quick start

```bash
npm install
cp .env.example .env   # fill in MONGO_URI, JWT_SECRET, CLIENT_URL, SEED_PASSWORD, Cloudinary + SMTP keys
npm run seed           # demo users, expos, booths, sessions
npm run dev            # http://localhost:5000
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start with nodemon (restarts on file change) |
| `npm start` | Start with node |
| `npm run seed` | Re-create the `@eventsphere.test` demo data |
| `npm test` | Jest + Supertest on an in-memory MongoDB |

## Folders

`config/` database · `controllers/` logic · `middleware/` JWT + role checks · `models/` schemas · `routes/` endpoints · `tests/` Jest tests · `utils/` helpers
