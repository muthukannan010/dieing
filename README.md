# DyeTech Pro

DyeTech Pro is a textile dyeing ERP with a React single-page frontend, a Flask
API, and Supabase as its database.

## Project structure

```text
api/
  index.py                Vercel Python function entry point
backend/
  api.py                  Flask API routes
  app.py                  Flask application
  auth.py                 JWT and role authorization
  config.py               Supabase and JWT configuration
  tests/                  Python API tests
frontend/
  public/                 Static CSS and images
  src/                    React application, pages, and components
  vite.config.js          Vite configuration
requirements.txt          Python dependencies
vercel.json               Vercel build and routing configuration
```

## Requirements

- Node.js 20 or newer
- Python 3.11 or newer
- A Supabase project

## Local development

1. Install frontend dependencies:

   ```bash
   npm install
   ```

2. Create and activate a Python virtual environment, then install the backend
   dependencies:

   ```bash
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   ```

3. Create a `.env` file in the repository root:

   ```env
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_KEY=your_supabase_secret_key
   JWT_SECRET=replace_with_a_long_random_secret
   ```

4. Run `supabase_migration.sql` in the Supabase SQL Editor. Start the backend
   and frontend in separate terminals:

   ```bash
   python -m backend.app
   ```

   ```bash
   npm run dev
   ```

The Vite development server proxies `/api` requests to Flask at
`http://127.0.0.1:5000` by default. Set `PORT` for a different Flask port, or
set `API_ORIGIN` to a complete backend URL.

## Production build and tests

```bash
npm run build
python -m unittest discover -s backend/tests -v
```

## Deploying to Vercel

Import the repository as a Vercel project. `vercel.json` builds the React app
into `frontend/dist`, serves it as a static site, and routes `/api/*` requests
to `api/index.py`.

Set these Vercel environment variables for every deployment environment:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your_supabase_secret_key
JWT_SECRET=replace_with_a_long_random_secret
```

Run `supabase_migration.sql` once before using the app. Use the Supabase secret
key for `SUPABASE_KEY`; it stays on the backend and must never be exposed to the
frontend. Keep it and `JWT_SECRET` private. Public sign-up creates customer
accounts; staff roles must be provisioned by an administrator.

The Vercel project uses the **Other** framework preset so the static React
build and the Python function in `api/` are deployed together rather than
Vercel routing every request through Flask.

The former public demo-reset endpoint is intentionally not exposed by the new
API because it deleted all application data without authentication.
