# OpenGrant Mesh

**OpenGrant Mesh** is a static, zero-backend open agentic website built for the **Devpost Open Agentic Web Challenge** (`cognizant-agenticweb.devpost.com`), conforming to the **Worldwide Agentic Web Minimum Viable Specification (MVP Profile 0.3)**.

Independent creators, researchers, and writers use OpenGrant Mesh directly in a standard web browser to:
1. Discover open grants, fellowships, and competitions from a grounded static catalog (`data/grants-catalog.json`).
2. Audit regional eligibility, student restrictions, dual-submission rules, and AI-disclosure compliance.
3. Compute deterministic net expected value (EV), EV per hour, preparation timelines, and concrete deliverable checklists.
4. Consult peer agentic websites (such as the bundled `legal_reviewer` IP/clause review peer) locally inside the browser behind an explicit visitor consent card, closed `peer_policy`, deny-by-default private context (`sly_data`), and strict BYOK key isolation.

---

## MVP Profile 0.3 Public Artifacts

| Artifact | Path | Purpose |
| --- | --- | --- |
| Site Manifest | `site/agent-manifest.json` | Declares `brand`, `networks`, `llm_router` (Mozilla Otari + BYOK), `allowed_peers`, `peer_policy`, `agent_mcp`, `linking`, `deployment`, and `actions`. |
| Resolved Network Graph | `site/opengrant_mesh.network.json` | Data-only Neuro SAN-compatible multi-agent graph (`grant_concierge` front agent delegating to `discovery_scout`, `compliance_auditor`, `ev_planner`, and peer networks) with `commondefs` and `max_steps`. |
| Discovery Metadata | `site/.well-known/nsdeploy-agent.json`, `site/.well-known/nsdeploy.json` | Standard nsDeploy discovery pointers referencing `../agent-manifest.json`. |
| Peer Link Map | `site/links.json` | Publisher-owned default bindings mapping symbolic peer references to URLs. |
| Bundled Peer Network | `site/peers/legal_review/agent-manifest.json`, `legal_reviewer.network.json` | Working MVP 0.3 peer network loaded locally inside the caller runtime after explicit visitor consent. |
| Portable Runtime | `site/runtime/agent-runtime.js` | Zero-dependency ES module running identically in browsers and Node.js. |
| CORS Headers | `site/_headers` | Netlify static header rules publishing `Access-Control-Allow-Origin: *` for cross-origin peer fetching. |

---

## Run Locally & Verify Conformance

Requires Node.js 20+ (tested on Node.js v26.3.0; zero npm install needed).

```bash
# 1. Run the full MVP Profile 0.3 conformance, security & end-to-end verification suite
node tests/verify_spec.mjs

# 2. Preview the static website locally
python3 -m http.server 8080 --directory site
# Then open http://127.0.0.1:8080 in any modern browser
```

---

## 1-Click Deployment (Static Hosting with CORS)

### Option A: Netlify Drop (Fastest — 30 seconds, CORS auto-configured via `_headers`)
1. Open [https://app.netlify.com/drop](https://app.netlify.com/drop).
2. Drag and drop `opengrant_mesh_site.zip` (or the `site/` folder) directly into the browser window.
3. Netlify deploys immediately over HTTPS and applies `site/_headers` (`Access-Control-Allow-Origin: *`).

### Option B: GitHub Pages
1. Push the contents of `site/` to a public repository (e.g., `opengrant-mesh`) and enable **Settings → Pages → Deploy from branch (`main` / root)**.
2. Ensure `.nojekyll` is present (GitHub Pages serves `.well-known/` cleanly when `.nojekyll` exists; or deploy `site/` via `actions/deploy-pages`). GitHub Pages automatically returns `Access-Control-Allow-Origin: *` on public static files.

### Verify Live CORS & Discovery Endpoints
Replace `<YOUR_SITE_URL>` with your deployed HTTPS origin:

```bash
curl -sI "<YOUR_SITE_URL>/agent-manifest.json" | grep -iE "http/|content-type|access-control-allow-origin"
curl -sI "<YOUR_SITE_URL>/opengrant_mesh.network.json" | grep -iE "http/|content-type|access-control-allow-origin"
curl -sI "<YOUR_SITE_URL>/.well-known/nsdeploy-agent.json" | grep -iE "http/|content-type|access-control-allow-origin"
```

All three endpoints must return `HTTP/2 200`, `application/json`, and `access-control-allow-origin: *`.

---

## Pluggable Inference (Zero-Key Sandbox + Mozilla Otari BYOK)

- **Instant Evaluation (No API Key Required):** OpenGrant Mesh ships with a built-in **Deterministic Local Sandbox** that traverses the exact 4-agent graph and grounded tools immediately on first load.
- **Live BYOK Mode:** Click **Inference & BYOK** in the header, select **Mozilla Otari (`https://api.otari.ai/api/v1`)** or any OpenAI-compatible router, and enter your own API key. Keys stay in origin-scoped `localStorage`, can be deleted with one click, and are never forwarded to peer origins, logs, or traces.

---

## Author & License

Built by **Yoshitaka Morita (Pen Name: Vocadiablo / 英単語の悪魔)** — Team **VocadiabloLab**  
Released under the [MIT License](./LICENSE).
