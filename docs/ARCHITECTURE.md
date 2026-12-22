# Architecture

A guide to how CallAutopsy is put together: what runs where, what happens to a call, and where to find the code.

## The big picture

```mermaid
flowchart LR
  B[Browser<br/>React] -->|HTTPS| A[API<br/>Express]
  P[Twilio, Vapi, Retell] -->|signed webhook| A
  K[Your own system] -->|API key| A
  A --> D[(PostgreSQL)]
  A -->|add job| Q[(Redis queue)]
  Q --> W[Workers]
  W --> S[Deepgram<br/>Whisper as backup]
  W --> L[OpenAI]
  W --> D
  W -->|live updates| B
  W -->|bad call| N[Slack, email]
```

The API and the workers run in one Node process. A request only stores the call and adds a job, so it answers at once. The slow, paid work happens in a worker, which can retry it.

## Two products, one platform

| | Check my bot's call | Simulator |
| --- | --- | --- |
| Question it answers | What went wrong in this real call? | Would we notice if step X broke? |
| Input | A recording of a bot and a caller | A caller's recording, plus a fault you choose |
| Code | `backend/src/botcheck` | `backend/src/pipeline`, `classifier`, `analysis` |
| Queue | `bot-calls` | `call-runs` |

They share accounts, storage, spending caps, the queue connection and live updates.

## What happens to a recording

```mermaid
sequenceDiagram
  participant U as Browser
  participant A as API
  participant Q as Queue
  participant W as Worker
  U->>A: upload recording
  A->>A: check limits and budget, store the audio
  A->>Q: add job
  A-->>U: 202 and the call id
  Q->>W: job
  W->>W: transcribe with times (transcribe.ts)
  W->>W: measure silence, overlap, repeats (measure.ts)
  W->>W: AI judge on meaning, quotes verified (judge.ts)
  W->>W: merge, rank, mask private details (report.ts)
  W-->>U: finished, over WebSocket
```

In the Simulator the worker runs `pipeline/orchestrator.ts` instead: speech to text, a reply, text to speech, each with a time limit and a cost. `classifier/rules.ts` then names the step that failed.

## Backend map (`backend/src`)

| Folder | What it does |
| --- | --- |
| `index.ts`, `server.ts` | Start-up and shutdown; the list of routes and the error handler |
| `routes/` | HTTP only: read the request, call the code below, send the answer |
| `botcheck/` | The call checker |
| `pipeline/` | The simulated bot, its providers and its fault injection |
| `classifier/` | Rules that name the failed step, and the judge for made-up replies |
| `analysis/` | Who spoke when, tone, audio quality, intent, for Simulator calls |
| `autopsy/`, `pdf/` | The written report and its PDF |
| `abTesting/`, `hallucinationSuite/`, `healing/`, `chaos/`, `admin/` | Compare, Made-up answers, Suggested fixes, Outage drills |
| `imports/`, `alerts/`, `sla/` | Phone platforms, Slack and email, the failure-rate threshold |
| `auth/`, `data/`, `redaction/`, `net/` | Accounts and keys, deletion and expiry, masking, safe downloads |
| `queue/`, `storage/`, `websocket/`, `db/`, `cost/` | Jobs, recordings, live updates, database, spending |
| `config.ts`, `limits.ts`, `abuse.ts` | Addresses, daily allowances, per-network limit |

## Frontend map (`frontend/src`)

| Folder | What it does |
| --- | --- |
| `App.tsx` | Every route |
| `pages/landing`, `simulator`, `accuracy`, `monitor` | Large pages, one folder each, split into parts. `index.jsx` is the page |
| `pages/*.jsx`, `*.tsx` | Pages that fit in one file |
| `components/` | Pieces used by more than one page |
| `hooks/` | Live call feed, example library |
| `lib/` | API client, session, labels, measured reference figures |
| `styles/` | Shared styles |

## Decisions, and what they cost

| Decision | Why | The price |
| --- | --- | --- |
| Rules before AI | Timing and errors are facts: cheap, repeatable, testable | New kinds of failure need a new rule |
| Every AI claim must quote the call | A quote that is not in the transcript is thrown away, so the judge cannot invent evidence | A real problem is lost if the quote is copied badly |
| API and workers in one process | One thing to deploy and pay for | They cannot be scaled separately. The queue already divides them, so splitting is a small change |
| Recordings in Postgres by default | Survives restarts with nothing else to set up | Capped at 400 MB. `STORAGE_DRIVER=s3` moves them out |
| Anonymous workspaces | Anyone can try it without signing up | Whoever holds the workspace id can open it, until an account locks it |
| Backup speech provider | A Deepgram outage does not stop calls | Whisper has no speaker labels, so voices are told apart by our own code |

## Protecting data and money

- **Workspaces:** every query is limited to the caller's workspace, and the API tests try to cross that line.
- **Secrets:** passwords are hashed with scrypt. Provider credentials are encrypted.
- **Outside links:** recording links cannot reach private network addresses. Webhooks are checked before they are accepted.
- **Private details:** card numbers, phone numbers and emails are masked before text is stored.
- **Spending:** limits per workspace, per network and per day, plus a hard cap in dollars.

## If it had to grow

1. Run the workers as their own service and add more of them.
2. Move recordings to S3-compatible storage (already supported).
3. Keep the per-network limit in Redis. It is in memory today, which is only right for one server.
4. Share live updates between servers through Redis.
