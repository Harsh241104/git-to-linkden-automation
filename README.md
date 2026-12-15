# GitHub-to-LinkedIn Automation

A self-hosted n8n workflow system that turns GitHub releases and project or certification spotlights into LinkedIn drafts. Drafts are sent to Telegram for human approval before anything is published.

The stack runs with Docker Compose. GitHub, Google Gemini, Telegram, LinkedIn, and Cloudflare are external services; their availability, API limits, and terms still apply.

## Architecture

```mermaid
flowchart LR
    GH[GitHub release webhook] --> CF[Cloudflare quick tunnel]
    CF --> N8N[n8n workflow engine]
    N8N -->|Read README and release payload| GHAPI[GitHub API]
    N8N -->|Generate draft| GEM[Gemini API]
    N8N -->|Render project card| CARD[Card generator]
    N8N -->|Draft + approval| TG[Telegram]
    TG -->|Approved| N8N
    N8N -->|Publish post and image| LI[LinkedIn]
    N8N -. errors .-> TG
    MANUAL[Manual project spotlight] --> N8N
    CERT[Certification Telegram bot] --> N8N
```

### Runtime components

| Component | Responsibility |
| --- | --- |
| `n8n` | Runs the workflows, stores credentials and execution data in a persistent Docker volume, and exposes the local editor on port `5678`. |
| `card-generator` | Internal Node.js service that renders project-card PNGs from SVG using `@resvg/resvg-js`. It is reachable by n8n on the Compose network, not published as a host port. |
| `cloudflared` | Creates a temporary HTTPS tunnel so GitHub can deliver release webhooks to local n8n. |
| External APIs | GitHub provides repository/release data; Gemini drafts copy; Telegram handles approval and alerts; LinkedIn receives approved posts. |

### Workflows

| Workflow file | What it does |
| --- | --- |
| [`phase1-github-to-linkedin.json`](./workflows/phase1-github-to-linkedin.json) | Handles published GitHub releases, creates a draft and card, requests Telegram approval, then publishes approved posts to LinkedIn. |
| [`manual-existing-repo-showcase.json`](./workflows/manual-existing-repo-showcase.json) | Starts an on-demand spotlight for the repository configured in the workflow and passes it into the main draft pipeline. The main workflow must be active. |
| [`certifications-to-linkedin.json`](./workflows/certifications-to-linkedin.json) | Interactive Telegram flow for drafting and approving a LinkedIn certification/course post. |
| [`error-handler.json`](./workflows/error-handler.json) | Sends Telegram alerts for workflow errors when selected as the main workflow's error workflow. |

## Requirements

- Windows, macOS, or Linux with Docker Desktop / Docker Engine and the Docker Compose plugin.
- Accounts and credentials for the integrations you plan to use.
- Docker running while you expect local workflows and webhooks to run.

## Quick start

Commands below use PowerShell on Windows.

1. Copy the environment template and edit it:

   ```powershell
   Copy-Item .env.example .env
   ```

   Set your author details and generate an encryption key:

   ```powershell
   $bytes = New-Object byte[] 32
   [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
   [Convert]::ToBase64String($bytes)
   ```

   Put the generated value in `N8N_ENCRYPTION_KEY`. Keep it safe: n8n needs the same key to decrypt saved credentials after a restart or restore.

2. Build and start the services:

   ```powershell
   docker compose up -d --build
   docker compose ps
   ```

3. Open [http://localhost:5678](http://localhost:5678) and create the local n8n owner account.

4. Find the Cloudflare quick-tunnel URL:

   ```powershell
   docker logs n8n-cloudflared
   ```

   Copy the `https://....trycloudflare.com` URL into `.env` as `N8N_WEBHOOK_URL`, then restart n8n:

   ```powershell
   docker compose up -d n8n
   ```

   The quick-tunnel URL is temporary. If it changes, update `.env`, restart n8n, update your GitHub webhook URL, and update any OAuth redirect URL that uses it.

## Configure n8n

Workflow JSON files are mounted into the container for reference; import them into n8n from the `workflows` directory.

1. Import `error-handler.json`, save it, and activate it.
2. Import `phase1-github-to-linkedin.json`. Configure its credentials, select `Pipeline Error Notifier (Telegram)` under **Workflow Settings → Error Workflow**, then activate it.
3. Import `manual-existing-repo-showcase.json` and leave it inactive. Run it with **Execute workflow** when you want an on-demand spotlight.
4. Import `certifications-to-linkedin.json` if you want the Telegram certification flow. Configure it and activate it to accept the `/start` command.

Create credentials in n8n's Credentials Manager; do not put API keys in workflow JSON or commit them:

- **GitHub API:** read access to the repositories the workflows need.
- **Gemini:** Google AI Studio API key, configured as the Query Auth credential expected by the Gemini nodes.
- **Telegram:** bot token. Start a chat with your bot and configure the expected Telegram chat ID in the workflow or n8n variable `TELEGRAM_CHAT_ID`.
- **LinkedIn OAuth2:** configure the LinkedIn app and use the exact redirect URL shown by the n8n credential. Reconnect when the access token expires.

Add a webhook to each GitHub repository that should trigger release posts:

- **Payload URL:** `https://<your-tunnel-host>/webhook/github-release`
- **Content type:** `application/json`
- **Events:** Releases

Use the n8n webhook test URL only while the workflow editor is listening for a test event. The production URL requires the workflow to be active.

## Using the workflows

- **Release post:** Publish a GitHub release. The main workflow creates the draft/card and sends them to Telegram. Review the draft; only approve if you want it posted to LinkedIn.
- **Project spotlight:** Execute the manual spotlight workflow. It uses the repository configured in its JSON and submits the result to the main release webhook pipeline.
- **Certification post:** Start the certification workflow in Telegram with `/start` and follow its prompts.

## Operations

View service status and logs:

```powershell
docker compose ps
docker compose logs -f n8n
docker compose logs -f card-generator
docker logs -f n8n-cloudflared
```

Stop the stack without deleting n8n data:

```powershell
docker compose down
```

The `n8n_data` named volume stores n8n state and credentials. Back it up together with the matching `N8N_ENCRYPTION_KEY`. `docker compose down -v` removes the volume and permanently deletes that local n8n data.

## Security and deployment notes

- `.env` contains secrets and is excluded from Git. Commit only `.env.example`.
- Use a unique, strong n8n owner password and encryption key. Restrict access to the machine and do not expose the editor port publicly.
- The default Cloudflare quick tunnel URL can change and is intended for development/personal use, not a stable production endpoint.
- LinkedIn authorization can expire; reconnect the credential when n8n reports an authentication failure.
- This Compose setup runs on the machine where Docker is running. It will not receive webhooks while that machine or the stack is offline.

## Future plans

- **Project-specific card images:** Let each repository provide a screenshot or logo (for example, `assets/card.png`) and place it into the generated card.
- **Telegram image replacement and regeneration:** Send the first card and draft to Telegram with options to use it, upload a replacement image, or cancel. If a replacement is uploaded, validate and download it, regenerate the card and preview, then ask for final approval before publishing. Keep the current approval gate; no image or draft should be published without approval.
- **Stable inbound webhooks:** For reliable GitHub events and Telegram photo replies, use a stable Cloudflare Tunnel URL or hosted n8n. The current quick-tunnel URL is temporary.

The Telegram replacement flow will need an inbound Telegram update to reach n8n. In this Compose setup, that inbound webhook uses `cloudflared` and `N8N_WEBHOOK_URL`; sending messages and images from n8n to Telegram is outbound traffic and does not itself need an inbound tunnel.

## Issue tracking

Use the GitHub issue forms to report reproducible bugs or propose features. Bugs are labeled `bug`; feature proposals are labeled `enhancement`. Remove credentials, tokens, and personal data before attaching logs or screenshots.

## Community discussions

Use [GitHub Discussions](https://github.com/Harsh241104/git-to-linkden-automation/discussions) for questions, ideas, and conversations that do not need a tracked issue. Use Issues for actionable bugs and feature requests.

## Sponsorship

Use the repository's **Sponsor** button to support the project through GitHub Sponsors.

## Repository layout

```text
.
├── .github/
│   ├── FUNDING.yml
│   └── ISSUE_TEMPLATE/
│       ├── bug_report.yml
│       ├── config.yml
│       └── feature_request.yml
├── .env.example
├── .gitignore
├── docker-compose.yml
├── README.md
├── card-generator/
│   ├── Dockerfile
│   ├── package.json
│   └── server.js
└── workflows/
    ├── certifications-to-linkedin.json
    ├── error-handler.json
    ├── manual-existing-repo-showcase.json
    └── phase1-github-to-linkedin.json
```
