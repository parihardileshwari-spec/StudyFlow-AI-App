# StudyFlow AI

StudyFlow AI is a React + TypeScript study planner with an Express backend and Gemini-powered study assistant, schedule generation, task breakdown, study-kit generation, and task prioritization.

## Deploy free on Render

1. Create a GitHub repository and upload this project (do not upload `.env` files or API keys).
2. In Render, choose **New → Blueprint** and connect the repository. Render reads `render.yaml`.
3. In the Render service Environment settings, add `GEMINI_API_KEY` using a **newly generated** Google AI Studio API key.
4. Deploy. Render builds the Vite frontend and runs the Express server in the same service.
5. Open `https://YOUR-SERVICE.onrender.com/api/health`. It should return `ok: true` and `hasKey: true`.
6. Open the service URL to use StudyFlow AI.

The app defaults to `gemini-3.1-flash-lite`, which Google currently lists with a free API tier. Free-tier access has request limits and can change; public visitors share the API quota configured by the owner. Do not promise unlimited AI usage. The free Render web service may sleep after inactivity and take time to wake.

## Run locally

Prerequisite: Node.js 20.19+ or 22.12+.

```bash
npm install
cp .env.example .env
# Edit .env and set GEMINI_API_KEY to a new key
npm run dev
```

Open the local URL printed by Vite/Express (usually `http://localhost:3000`).

## Security notes

- The Gemini API key is read only from `process.env.GEMINI_API_KEY`; it is never bundled into browser JavaScript.
- Do not commit `.env`, paste keys into source files, or publish a ZIP containing secrets.
- The included in-memory rate limiter is per server instance and resets on restart. For a high-traffic public launch, use a shared rate limiter, request-size limits, monitoring, and a paid hosting/database plan as needed.
- Student data is currently stored locally in each browser; this project does not provide account login or cross-device cloud sync.
