# OpenGrant Mesh & OpenGrant Counsel — Interconnected Open Agentic Web Ecosystem

**OpenGrant Mesh** (`https://morimori08.github.io/opengrant-mesh/`) and **OpenGrant Counsel** (`https://morimori08.github.io/opengrant-counsel/`) form a live, two-site interconnected open agentic web ecosystem + community developer platform built for the **Devpost Open Agentic Web Challenge** (`cognizant-agenticweb.devpost.com`), conforming 100% to the **Worldwide Agentic Web Minimum Viable Specification (MVP Profile 0.3)**.

---

## Live Interconnected Public Agentic Websites (HTTPS + CORS)

1. **Primary Site — OpenGrant Mesh:** [https://morimori08.github.io/opengrant-mesh/](https://morimori08.github.io/opengrant-mesh/)
   - Manifest: `https://morimori08.github.io/opengrant-mesh/agent-manifest.json`
   - Network: `https://morimori08.github.io/opengrant-mesh/opengrant_mesh.network.json`
   - Discovery: `https://morimori08.github.io/opengrant-mesh/.well-known/nsdeploy-agent.json`
   - Repo (MIT): [https://github.com/morimori08/opengrant-mesh](https://github.com/morimori08/opengrant-mesh)

2. **Standalone Peer Site — OpenGrant Counsel:** [https://morimori08.github.io/opengrant-counsel/](https://morimori08.github.io/opengrant-counsel/)
   - Manifest: `https://morimori08.github.io/opengrant-counsel/agent-manifest.json`
   - Network: `https://morimori08.github.io/opengrant-counsel/opengrant_counsel.network.json`
   - Discovery: `https://morimori08.github.io/opengrant-counsel/.well-known/nsdeploy-agent.json`
   - Repo (MIT): [https://github.com/morimori08/opengrant-counsel](https://github.com/morimori08/opengrant-counsel)

---

## What It Does

1. **Multi-Agent Grant Discovery, Eligibility & Net Expected-Value Planning (`OpenGrant Mesh`):**
   - `grant_concierge` delegates across `discovery_scout` (`search_grants`), `compliance_auditor` (`check_eligibility`, `inspect_peer_policy`), and `ev_planner` (`build_submission_plan`) over a grounded 12-entry catalog (`data/grants-catalog.json`).
2. **Genuine Cross-Site Peer Composition (`OpenGrant Mesh` ↔ `OpenGrant Counsel`):**
   - `OpenGrant Mesh` invokes the standalone live peer website `https://morimori08.github.io/opengrant-counsel/opengrant_counsel` (`counsel_front_desk` → `ip_clause_specialist`, `ai_disclosure_drafter`, `dual_submission_checker`) over HTTPS+CORS behind an explicit **Visitor Consent Modal**, `peer_policy.mode: "closed"`, `sly_data` redaction, and strict BYOK key isolation (while keeping `./peers/legal_review/legal_reviewer` as an offline ZIP fallback).
   - `OpenGrant Counsel` also operates standalone with its own grounded 12-competition clause database (`data/clauses-kb.json`) and reciprocal peer link back to `OpenGrant Mesh`.
3. **Community Developer Tooling ("Agentify Kit" Tab):**
   - **12-Point Live Remote URL / Raw JSON Conformance Auditor:** Audits any public agentic website URL over HTTPS+CORS (or pasted JSON) across 12 deterministic MVP Profile 0.3 checks and generates a downloadable Markdown compliance report + badge.
   - **1-Click Agentic Manifest & Network Scaffolding Generator:** Generates valid, downloadable `agent-manifest.json`, `<network>.network.json`, `.well-known/nsdeploy-agent.json`, `links.json`, and `_headers` so any developer can agentify a static site in 60 seconds.
4. **Pluggable Inference (Zero-Key Sandbox + Mozilla Otari BYOK):**
   - Evaluates instantaneously with zero API key via the built-in **Deterministic Local Sandbox**, or runs live tool-calling completions against **Mozilla Otari (`https://api.otari.ai/api/v1`)** or any OpenAI-compatible router.

---

## Run Locally & Verify Conformance (19/19 Automated Tests)

Requires Node.js 20+ (zero `npm install` dependencies).

```bash
# Run the full 19-test multi-site conformance, security, cross-origin HTTP+CORS & tooling suite
node tests/verify_spec.mjs

# Preview both interconnected sites locally
python3 -m http.server 8080 --directory site
python3 -m http.server 8081 --directory peer_site_counsel
```

---

## Author & License

Built by **Yoshitaka Morita (Pen Name: Vocadiablo / 英単語の悪魔)** — Team **VocadiabloLab**  
Released under the [MIT License](./LICENSE).
