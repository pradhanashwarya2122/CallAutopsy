# CallAutopsy

[![CI](https://github.com/pradhanashwarya2122/CallAutopsy/actions/workflows/ci.yml/badge.svg)](https://github.com/pradhanashwarya2122/CallAutopsy/actions/workflows/ci.yml)

**Find out why a voice-bot call went wrong.**

[Watch the demo](https://www.youtube.com/watch?v=o3o-ZuchlVc) · [Open the live app](https://callautopsy.pages.dev/) · [Check a call](https://callautopsy.pages.dev/bot) · [Try the simulator](https://callautopsy.pages.dev/app)

![The CallAutopsy home page: "Your voice agent failed. Find out exactly why."](docs/screenshots/landing.webp)

## Watch the demo

[![Play the 90-second CallAutopsy demo on YouTube](docs/screenshots/demo-video.webp)](https://www.youtube.com/watch?v=o3o-ZuchlVc)

A 90-second video. [Watch it on YouTube](https://www.youtube.com/watch?v=o3o-ZuchlVc).

## The problem

Companies now let AI bots answer the phone. When one of those calls goes badly, nothing looks broken. The bot promises a refund that does not exist, in a confident voice, and the phone system files the call under "completed".

It is also hard to say what went wrong. A voice bot is three systems in a row: one listens, one thinks, one speaks. Any of them can ruin the call. The only way to find out is to sit and listen, and nobody can listen to hundreds of calls a day.

## What CallAutopsy does

You give it a recording. In a few seconds it tells you what went wrong, plays you the moment it happened, and says what to change.

![A report: the bot promised a lifetime refund, and the real 30-day policy is shown beside it](docs/screenshots/report.webp)

In this example the bot offered a lifetime refund and a $50 bonus. The report puts the real policy next to it: 30 days, no bonuses.

It looks for nine kinds of mistake:

| Mistake | Example |
| --- | --- |
| Misheard the caller | Looks up order 48230 instead of 48213 |
| Made up an answer | Promises a refund your policy does not allow |
| Did the wrong thing | Cancels a membership the caller asked to pause |
| Went silent | Leaves the caller waiting, wondering if anyone is there |
| Stuck in a loop | Asks the same question four times |
| Talked over the caller | Keeps going when the caller speaks up |
| Cut its reply short | "Never take more than..." and nothing after |
| Lost the connection | The line dies mid-sentence |
| Made the caller give up | The caller leaves without an answer |

## Try it in one minute

1. Open [callautopsy.pages.dev/bot](https://callautopsy.pages.dev/bot). No sign-up needed.
2. Click one of the ten example calls, or drop in your own recording.
3. Press play next to the problem and hear it.

![The page where you drop in a recording or pick an example](docs/screenshots/my-bot.webp)

## Everything it can do

**Check real calls**
- **Company facts.** Paste your policies, prices and FAQ. The bot's answers are compared with them.
- **Automatic import.** Connect Twilio, Vapi or Retell and every finished call is checked by itself.
- **API.** Send a file or a link from your own system and read the report back.
- **Alerts.** A Slack or email message when a call goes badly, and a summary every Monday.

**Work as a team**
- **Accounts and workspaces.** Invite colleagues as owners or members. Trying the app needs no account.
- **Your data.** Calls are deleted after 90 days by default. You can change that, delete one call, or delete everything.

**Test before customers do**
- **Simulator.** Run a call through a real listen, think, speak pipeline and break it on purpose in seven ways. It names the step that failed, with the time and cost of each.
- **Compare.** Run the same call on two setups, such as Deepgram against Whisper. It names a winner only when the gap is real.
- **Outage drills.** Knock the main speech service offline and watch the backup take over.
- **Accuracy.** Known faults go in, and you see how often the simulator names the right one.

| Simulator | Import and API |
| --- | --- |
| ![Simulator showing a garbled call and its cause](docs/screenshots/simulator.webp) | ![Import page with Twilio, Vapi, Retell and API keys](docs/screenshots/import.webp) |
| **Monitor** | **Accuracy** |
| ![Monitor page with alerts and response times](docs/screenshots/monitor.webp) | ![Accuracy page](docs/screenshots/accuracy.webp) |

It works on a phone too:

<p>
  <img src="docs/screenshots/phone-landing.webp" width="30%" alt="Home page on a phone">
  <img src="docs/screenshots/phone-my-bot.webp" width="30%" alt="Checking a call on a phone">
  <img src="docs/screenshots/phone-report.webp" width="30%" alt="A report on a phone">
</p>

## How a call is checked

```
recording ──> transcript with exact times ──> measured checks ──┐
              (Deepgram, Whisper as backup)   silence, overlap, │
                                              repeats, cut-offs ├──> one report
                             company facts ──> AI judge ────────┘
                                              wrong or invented answers
```

1. **Who said what, and when.** In a two-track recording the bot and the caller are already separate. In a single track they are told apart by voice.
2. **Things that can be measured are measured.** Silences, repeats and overlaps come from the clock, not from an AI's opinion.
3. **An AI judge handles meaning.** It must quote the call, and a claim is thrown away if the quote is not really in the transcript.
4. **Private details are masked.** Emails, card numbers and phone numbers are removed from text before it is stored. The audio itself is not edited.

## How accurate is it?

| Test | Result |
| --- | --- |
| Call checker, 10 two-track calls with a known answer | 10 of 10, three runs in a row |
| Call checker, the same calls on a single track | 9 of 10 (overlap cannot be heard on one track) |
| Simulator, six rule-based faults on 3 calls each | 18 of 18 |
| Simulator, made-up answers | Unreliable: 0 of 3 in the last benchmark, 17 of 33 across all recorded runs |

Please read these as a first check, not proof. The ten calls are synthetic and I tuned the checker on them, so expect lower numbers on real calls. Details and every known failure are in [MATRIX.md](backend/bench/results/MATRIX.md).

## Send a call from your own system

Create a key under **My bot → Import & API**, then:

```bash
curl https://hosting-callautopsy-production.up.railway.app/v1/calls \
  -H "Authorization: Bearer YOUR_KEY" \
  -F audio=@call.mp3

curl https://hosting-callautopsy-production.up.railway.app/v1/calls/CALL_ID \
  -H "Authorization: Bearer YOUR_KEY"
```

The status is `completed` when the call was fine and `failed` when a serious problem was found.

## How it is built

Diagrams, a map of every folder and the trade-offs are in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

| Part | Choice | Why |
| --- | --- | --- |
| Website | React, Vite | Fast, and hosted free on Cloudflare Pages |
| Server | Node, Express, TypeScript | One language for the API, the worker and live updates |
| Queue | BullMQ on Redis | A check calls paid services and takes seconds, so it runs in the background and retries |
| Database | PostgreSQL | Every call and every step is a row you can look up |
| Speech to text | Deepgram, with Whisper as backup | If one fails the other takes over, and the call records it |
| AI | OpenAI | Used only where a rule cannot decide |

A few decisions I would defend in a review:

- **Rules first, AI second.** Timing and errors are facts, so they are never left to a model. That keeps results cheap and repeatable.
- **Faults injected on purpose.** For a real bad call nobody knows the right answer in advance. For an injected one I do, so accuracy can be measured.
- **Try first, sign up later.** Each browser gets its own private workspace. Creating an account keeps those calls and locks them.
- **Links are treated as hostile.** Recording links cannot reach private network addresses, and incoming webhooks are verified.

```
backend/src/botcheck      the call checker: transcribe, measure, judge, report
backend/src/pipeline      the simulator and its fault injection
backend/src/classifier    names the step that failed
backend/src/routes        the HTTP API
backend/samples           example calls, with a manifest describing each
frontend/src/pages        one file or folder per page
frontend/e2e              full demo runs in a real browser
docs/ARCHITECTURE.md      diagrams, the full folder map and the trade-offs
```

## Run it yourself

You need Node 20+, Docker, a [Deepgram](https://deepgram.com) key and an [OpenAI](https://platform.openai.com) key.

```bash
git clone https://github.com/pradhanashwarya2122/CallAutopsy.git
cd CallAutopsy
docker compose up -d postgres redis

cd backend
npm install
cp .env.example .env      # fill in the two keys, and:
                          # DATABASE_URL=postgres://postgres:dev@localhost:5432/autopsy
                          # REDIS_URL=redis://localhost:6379
npm run dev               # http://localhost:3000, creates its own tables

cd ../frontend            # in a second terminal
npm install
cp .env.example .env
npm run dev               # http://localhost:5173
```

Every setting is explained in [backend/.env.example](backend/.env.example).

**Putting it online.** The server runs on Railway from `backend/` with the Postgres and Redis add-ons. The website runs on Cloudflare Pages from `frontend/` (build `npm run build`, output `dist`), with `VITE_API_BASE_URL` and `VITE_WS_URL` pointing at the server.

## Tests

| Command | Checks | Needs |
| --- | --- | --- |
| `cd backend && npm test` | The logic: timing, transcripts, masking, verdict rules, webhook signatures | Nothing |
| `cd backend && npm run test:api` | The real API: accounts, privacy between workspaces, deletion, limits | Postgres, Redis |
| `cd frontend && npm test` | Reports drawn from real results | Nothing |
| `node frontend/e2e/bot-check.e2e.mjs` | Full demo of the call checker, desktop and phone | The app running, both keys, Playwright |
| `node frontend/e2e/app.e2e.mjs` | Full demo of the simulator, Compare and Monitor | Same |

## What it cannot do yet

- Checks are made after the call, not during it.
- On a single-track recording, talking over each other mostly leaves no trace.
- The AI judge can miss things or misread a poor transcript. Listen before acting on a report.
- Twilio, Vapi, Retell, Slack and email are built against their documentation and tested with simulated messages, not yet with live customer traffic.
- There is no billing.

## Contact

Interested in CallAutopsy, or want to try it on your own calls? Write to **Ashwarya Pradhan** at [pradhanashwarya2122@gmail.com](mailto:pradhanashwarya2122@gmail.com).

## License

MIT. See [LICENSE](LICENSE).
