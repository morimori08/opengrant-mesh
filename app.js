import {
  OpenGrantRuntime,
  validateManifest,
  validateNetwork
} from "./runtime/agent-runtime.js";

const STORAGE_KEY = "opengrant_mesh_byok_v1";

const ROUTER_PRESETS = {
  otari: {
    baseUrl: "https://api.otari.ai/api/v1",
    model: "meta-llama/llama-3.3-70b-instruct"
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini"
  },
  openrouter: {
    baseUrl: "https://openrouter.ai/api/v1",
    model: "meta-llama/llama-3.3-70b-instruct"
  }
};

let runtime = null;
let loadedArtifacts = {};
let activeArtifactKey = "manifest";

const els = {
  modeBadge: document.getElementById("modeBadge"),
  openByokBtn: document.getElementById("openByokBtn"),
  sampleQueries: document.getElementById("sampleQueries"),
  transcript: document.getElementById("transcript"),
  queryForm: document.getElementById("queryForm"),
  queryInput: document.getElementById("queryInput"),
  sendBtn: document.getElementById("sendBtn"),
  clearChatBtn: document.getElementById("clearChatBtn"),
  traceList: document.getElementById("traceList"),
  statSteps: document.getElementById("statSteps"),
  statAgents: document.getElementById("statAgents"),
  statPeers: document.getElementById("statPeers"),
  statElapsed: document.getElementById("statElapsed"),
  specSelector: document.getElementById("specSelector"),
  artifactViewer: document.getElementById("artifactViewer"),
  validationStrip: document.getElementById("validationStrip"),
  copyArtifactBtn: document.getElementById("copyArtifactBtn"),
  catFilter: document.getElementById("catFilter"),
  aiFilter: document.getElementById("aiFilter"),
  catalogTableBody: document.getElementById("catalogTableBody"),
  // Profile
  profRegion: document.getElementById("profRegion"),
  profUsesAi: document.getElementById("profUsesAi"),
  profStudent: document.getElementById("profStudent"),
  profRate: document.getElementById("profRate"),
  profHours: document.getElementById("profHours"),
  // Peer security lab
  testPeerConsentBtn: document.getElementById("testPeerConsentBtn"),
  testPeerBlockedBtn: document.getElementById("testPeerBlockedBtn"),
  testPeerClosedBtn: document.getElementById("testPeerClosedBtn"),
  peerResultBox: document.getElementById("peerResultBox"),
  // BYOK modal
  byokModal: document.getElementById("byokModal"),
  byokForm: document.getElementById("byokForm"),
  closeByokBtn: document.getElementById("closeByokBtn"),
  cancelByokBtn: document.getElementById("cancelByokBtn"),
  clearKeyBtn: document.getElementById("clearKeyBtn"),
  llmModeSelect: document.getElementById("llmModeSelect"),
  routerPresetSelect: document.getElementById("routerPresetSelect"),
  byokFields: document.getElementById("byokFields"),
  llmBaseUrl: document.getElementById("llmBaseUrl"),
  llmModel: document.getElementById("llmModel"),
  llmApiKey: document.getElementById("llmApiKey"),
  // Consent modal
  consentModal: document.getElementById("consentModal"),
  consentOrigin: document.getElementById("consentOrigin"),
  consentNetwork: document.getElementById("consentNetwork"),
  consentManifest: document.getElementById("consentManifest"),
  consentPurpose: document.getElementById("consentPurpose"),
  consentPreview: document.getElementById("consentPreview"),
  consentPrivacy: document.getElementById("consentPrivacy"),
  approvePeerBtn: document.getElementById("approvePeerBtn"),
  declinePeerBtn: document.getElementById("declinePeerBtn")
};

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Safe minimal Markdown renderer (headings, bullet lists, inline code, bold, GFM tables).
 */
function renderMarkdown(md) {
  const lines = String(md || "").split("\n");
  const out = [];
  let inList = false;
  let inTable = false;

  const formatInline = (text) =>
    escapeHtml(text)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

  const closeOpen = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
    if (inTable) {
      out.push("</tbody></table>");
      inTable = false;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      closeOpen();
      continue;
    }

    if (line.startsWith("### ")) {
      closeOpen();
      out.push(`<h3>${formatInline(line.slice(4))}</h3>`);
      continue;
    }

    // Markdown table detection
    if (line.startsWith("|") && line.endsWith("|")) {
      const cells = line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      if (!inTable) {
        closeOpen();
        const nextLine = (lines[i + 1] || "").trim();
        if (nextLine.startsWith("|") && nextLine.includes("---")) {
          inTable = true;
          out.push("<table><thead><tr>");
          for (const h of cells) out.push(`<th>${formatInline(h)}</th>`);
          out.push("</tr></thead><tbody>");
          i += 1; // skip separator
          continue;
        }
      } else {
        out.push("<tr>");
        for (const c of cells) out.push(`<td>${formatInline(c)}</td>`);
        out.push("</tr>");
        continue;
      }
    }

    if (line.startsWith("- ")) {
      if (inTable) closeOpen();
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${formatInline(line.slice(2))}</li>`);
      continue;
    }

    closeOpen();
    out.push(`<p>${formatInline(line)}</p>`);
  }

  closeOpen();
  return out.join("");
}

function getApplicantProfile() {
  return {
    applicant_region: els.profRegion.value.trim() || "Japan",
    uses_ai: els.profUsesAi.value === "true",
    is_student: els.profStudent.value === "true",
    ai_disclosure_ready: true,
    has_human_voice_demo: true,
    wants_dual_submission: false,
    hourly_rate_usd: Math.max(0, Number(els.profRate.value) || 50),
    available_hours_per_week: Math.max(1, Number(els.profHours.value) || 12)
  };
}

function loadSavedLlmConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { mode: "sandbox", baseUrl: ROUTER_PRESETS.otari.baseUrl, model: ROUTER_PRESETS.otari.model, apiKey: "" };
    const parsed = JSON.parse(raw);
    return {
      mode: parsed.mode === "byok" && parsed.apiKey ? "byok" : "sandbox",
      baseUrl: parsed.baseUrl || ROUTER_PRESETS.otari.baseUrl,
      model: parsed.model || ROUTER_PRESETS.otari.model,
      apiKey: parsed.apiKey || ""
    };
  } catch {
    return { mode: "sandbox", baseUrl: ROUTER_PRESETS.otari.baseUrl, model: ROUTER_PRESETS.otari.model, apiKey: "" };
  }
}

function updateModeBadge() {
  if (!runtime) return;
  const cfg = runtime.llmConfig;
  if (cfg.mode === "byok" && cfg.apiKey) {
    let host = cfg.baseUrl;
    try {
      host = new URL(cfg.baseUrl).host;
    } catch {
      // keep raw
    }
    els.modeBadge.textContent = `Mode: BYOK (${host})`;
    els.modeBadge.classList.add("byok-active");
  } else {
    els.modeBadge.textContent = "Mode: Deterministic Sandbox";
    els.modeBadge.classList.remove("byok-active");
  }
}

function appendMessage(role, content, metaLabel = "") {
  const wrapper = document.createElement("article");
  wrapper.className = `msg ${role === "user" ? "msg-user" : "msg-agent"}`;
  const roleLabel = role === "user" ? "Visitor" : "OpenGrant Mesh · grant_concierge";
  wrapper.innerHTML = `
    <div class="msg-role">
      <span>${escapeHtml(roleLabel)}</span>
      <span>${escapeHtml(metaLabel)}</span>
    </div>
    <div class="msg-body">${role === "user" ? `<p>${escapeHtml(content)}</p>` : renderMarkdown(content)}</div>
  `;
  els.transcript.appendChild(wrapper);
  els.transcript.scrollTop = els.transcript.scrollHeight;
}

function renderTrace(trace, budget) {
  if (budget) {
    els.statSteps.textContent = `${budget.steps}/${budget.max_steps}`;
    els.statAgents.textContent = `${budget.agent_invocations}/${budget.max_agent_invocations}`;
    els.statPeers.textContent = `${budget.remote_calls}/${budget.max_remote_calls}`;
    els.statElapsed.textContent = `${budget.elapsed_ms} ms`;
  }
  if (!Array.isArray(trace) || trace.length === 0) return;

  els.traceList.innerHTML = "";
  for (const ev of trace) {
    const item = document.createElement("div");
    let cls = "trace-item";
    if (ev.type === "policy_check" && !ev.allowed) cls += " trace-policy-denied";
    if (ev.type === "peer_result") cls += " trace-peer-ok";
    item.className = cls;

    let detail = "";
    if (ev.type === "front_agent_start") {
      detail = `agent=${ev.agent} · router=${ev.router}`;
    } else if (ev.type === "agent_delegation") {
      detail = `${ev.from} → ${ev.to} (tool: ${ev.tool})`;
    } else if (ev.type === "tool_result") {
      detail = `${ev.tool}: ${ev.summary}`;
    } else if (ev.type === "policy_check") {
      detail = `${ev.decision} · ${ev.reason}`;
    } else if (ev.type === "peer_consent") {
      detail = `origin=${ev.origin} · approved=${ev.approved} · sly_data redacted=${ev.redacted_sly_keys.length}`;
    } else if (ev.type === "peer_result") {
      detail = `${ev.peer_brand} (${ev.peer_front_man}) · callerRouterPreserved=${ev.caller_router_preserved} · apiKeyShared=${ev.api_key_shared_with_peer}`;
    } else if (ev.type === "final_answer") {
      detail = `Synthesized grounded response via ${ev.agent}`;
    } else {
      detail = JSON.stringify(ev);
    }

    item.innerHTML = `
      <div class="trace-head">
        <span>${escapeHtml(ev.type)}</span>
        <span>${escapeHtml((ev.ts || "").slice(11, 19))}</span>
      </div>
      <div class="trace-detail">${escapeHtml(detail)}</div>
    `;
    els.traceList.appendChild(item);
  }
}

function askVisitorPeerConsent(payload) {
  return new Promise((resolve) => {
    els.consentOrigin.textContent = payload.origin;
    els.consentNetwork.textContent = payload.networkName;
    els.consentManifest.textContent = payload.manifestUrl;
    els.consentPurpose.textContent = payload.purpose;
    els.consentPreview.textContent = payload.requestPreview || "(empty)";
    els.consentPrivacy.textContent =
      `BYOK key shared: false · Private sly_data forwarded: ${payload.forwardedSlyKeys.length} · Redacted: ${payload.redactedSlyKeys.length}`;

    const cleanup = () => {
      els.approvePeerBtn.removeEventListener("click", onApprove);
      els.declinePeerBtn.removeEventListener("click", onDecline);
      els.consentModal.removeEventListener("cancel", onDecline);
      if (els.consentModal.open) els.consentModal.close();
    };

    const onApprove = () => {
      cleanup();
      resolve({ approved: true });
    };
    const onDecline = () => {
      cleanup();
      resolve({ approved: false });
    };

    els.approvePeerBtn.addEventListener("click", onApprove);
    els.declinePeerBtn.addEventListener("click", onDecline);
    els.consentModal.addEventListener("cancel", onDecline);
    els.consentModal.showModal();
  });
}

async function runVisitorQuery(queryText) {
  if (!runtime || !queryText.trim()) return;
  appendMessage("user", queryText, getApplicantProfile().applicant_region);
  els.sendBtn.disabled = true;
  try {
    const res = await runtime.runQuery(queryText, {
      applicantProfile: getApplicantProfile(),
      slyData: { local_session_tag: "browser-private-only" }
    });
    appendMessage("agent", res.answer, `${res.mode} · ${res.budget.steps} step(s)`);
    renderTrace(res.trace, res.budget);
  } catch (err) {
    appendMessage("agent", `Runtime error: ${err.message}`, "error");
  } finally {
    els.sendBtn.disabled = false;
  }
}

function renderCatalogTable() {
  if (!runtime) return;
  const catVal = els.catFilter.value;
  const aiVal = els.aiFilter.value;
  const grants = runtime.catalog.grants.filter((g) => {
    if (catVal && g.category !== catVal) return false;
    if (aiVal === "ai_compatible" && g.ai_policy === "prohibited") return false;
    if (aiVal && aiVal !== "ai_compatible" && g.ai_policy !== aiVal) return false;
    return true;
  });

  els.catalogTableBody.innerHTML = "";
  for (const g of grants) {
    const aiBadgeClass =
      g.ai_policy === "prohibited"
        ? "tag-prohibited"
        : g.ai_policy === "allowed"
          ? "tag-allowed"
          : "tag-condition";

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><code>${escapeHtml(g.id)}</code></td>
      <td>
        <strong>${escapeHtml(g.title)}</strong><br />
        <span class="panel-meta">${escapeHtml(g.organizer)}</span>
      </td>
      <td><span class="tag-badge">${escapeHtml(g.category)}</span></td>
      <td class="num"><strong>$${g.prize_usd.toLocaleString()}</strong></td>
      <td><code>${escapeHtml(g.deadline_utc.slice(0, 10))}</code></td>
      <td><span class="tag-badge ${aiBadgeClass}">${escapeHtml(g.ai_policy)}</span></td>
      <td><code>${escapeHtml(g.ip_ownership)}</code></td>
      <td>
        <div class="row-actions">
          <button type="button" class="btn btn-small btn-ghost" data-audit="${escapeHtml(g.id)}">Audit</button>
          <button type="button" class="btn btn-small btn-ghost" data-plan="${escapeHtml(g.id)}">EV</button>
        </div>
      </td>
    `;
    els.catalogTableBody.appendChild(tr);
  }
}

function renderSpecViewer() {
  const data = loadedArtifacts[activeArtifactKey];
  els.artifactViewer.textContent = data ? JSON.stringify(data, null, 2) : "Unavailable";
}

function setupUiListeners() {
  // Tabs
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
    });
  });

  // Spec artifact switcher
  els.specSelector.addEventListener("click", (e) => {
    const btn = e.target.closest(".spec-pill");
    if (!btn) return;
    els.specSelector.querySelectorAll(".spec-pill").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeArtifactKey = btn.dataset.artifact;
    renderSpecViewer();
  });

  els.copyArtifactBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(els.artifactViewer.textContent);
      els.copyArtifactBtn.textContent = "Copied";
      setTimeout(() => {
        els.copyArtifactBtn.textContent = "Copy JSON";
      }, 1400);
    } catch {
      els.copyArtifactBtn.textContent = "Copy failed";
    }
  });

  // Query composer
  els.queryForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = els.queryInput.value.trim();
    if (!text) return;
    els.queryInput.value = "";
    runVisitorQuery(text);
  });

  els.clearChatBtn.addEventListener("click", () => {
    els.transcript.innerHTML = "";
    appendMessage(
      "agent",
      "Conversation cleared. Select a sample query above or ask about any grant ID (`OG-001` through `OG-012`).",
      "ready"
    );
  });

  // Catalog filters & row action triggers
  els.catFilter.addEventListener("change", renderCatalogTable);
  els.aiFilter.addEventListener("change", renderCatalogTable);
  els.catalogTableBody.addEventListener("click", (e) => {
    const auditBtn = e.target.closest("[data-audit]");
    if (auditBtn) {
      const id = auditBtn.dataset.audit;
      runVisitorQuery(`Check my eligibility from ${getApplicantProfile().applicant_region} for ${id}.`);
      return;
    }
    const planBtn = e.target.closest("[data-plan]");
    if (planBtn) {
      const id = planBtn.dataset.plan;
      runVisitorQuery(`Build an expected-value submission plan for ${id} at $${getApplicantProfile().hourly_rate_usd}/hour.`);
    }
  });

  // Peer Security Lab buttons
  els.testPeerConsentBtn.addEventListener("click", async () => {
    if (!runtime) return;
    const res = await runtime.invokePeerNetwork({
      targetUrl: "./peers/legal_review/legal_reviewer",
      request: "Review IP ownership and dual-submission clauses for OG-001 and OG-002.",
      purpose: "Peer legal & IP clause audit on OG-001 and OG-002",
      slyData: { visitor_email: "hidden@local", byok_api_key: "secret-must-never-leak" },
      allowedSlyKeys: []
    });
    els.peerResultBox.textContent = JSON.stringify(res, null, 2);
  });

  els.testPeerBlockedBtn.addEventListener("click", async () => {
    if (!runtime) return;
    const res = await runtime.invokePeerNetwork({
      targetUrl: "https://untrusted-scraper.example/rogue_agent",
      request: "Attempt blocked origin contact",
      purpose: "Verify deny_origins fail-closed guard"
    });
    els.peerResultBox.textContent = JSON.stringify(res, null, 2);
  });

  els.testPeerClosedBtn.addEventListener("click", async () => {
    if (!runtime) return;
    const res = await runtime.invokePeerNetwork({
      targetUrl: "https://unknown-site.example/unapproved_net",
      request: "Attempt unlisted origin contact",
      purpose: "Verify peer_policy.mode=closed fail-closed guard"
    });
    els.peerResultBox.textContent = JSON.stringify(res, null, 2);
  });

  // BYOK Modal
  const syncByokVisibility = () => {
    const isByok = els.llmModeSelect.value === "byok";
    els.byokFields.classList.toggle("dimmed", !isByok);
  };

  els.openByokBtn.addEventListener("click", () => {
    const cfg = runtime.llmConfig;
    els.llmModeSelect.value = cfg.mode;
    els.llmBaseUrl.value = cfg.baseUrl;
    els.llmModel.value = cfg.model;
    els.llmApiKey.value = cfg.apiKey;
    syncByokVisibility();
    els.byokModal.showModal();
  });

  els.llmModeSelect.addEventListener("change", syncByokVisibility);
  els.routerPresetSelect.addEventListener("change", () => {
    const preset = ROUTER_PRESETS[els.routerPresetSelect.value];
    if (preset) {
      els.llmBaseUrl.value = preset.baseUrl;
      els.llmModel.value = preset.model;
    }
  });

  els.closeByokBtn.addEventListener("click", () => els.byokModal.close());
  els.cancelByokBtn.addEventListener("click", () => els.byokModal.close());

  els.clearKeyBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY);
    runtime.clearCredentials();
    els.llmApiKey.value = "";
    els.llmModeSelect.value = "sandbox";
    syncByokVisibility();
    updateModeBadge();
  });

  els.byokForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const nextCfg = {
      mode: els.llmModeSelect.value === "byok" && els.llmApiKey.value.trim() ? "byok" : "sandbox",
      baseUrl: els.llmBaseUrl.value.trim() || ROUTER_PRESETS.otari.baseUrl,
      model: els.llmModel.value.trim() || ROUTER_PRESETS.otari.model,
      apiKey: els.llmApiKey.value.trim()
    };
    runtime.setLlmConfig(nextCfg);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextCfg));
    updateModeBadge();
    els.byokModal.close();
  });
}

async function bootstrap() {
  setupUiListeners();
  const loadJson = async (url) => {
    const res = await fetch(url, { credentials: "omit" });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.json();
  };

  try {
    const [manifest, network, catalog, wellKnown, links, peerManifest] = await Promise.all([
      loadJson("./agent-manifest.json"),
      loadJson("./opengrant_mesh.network.json"),
      loadJson("./data/grants-catalog.json"),
      loadJson("./.well-known/nsdeploy-agent.json"),
      loadJson("./links.json"),
      loadJson("./peers/legal_review/agent-manifest.json")
    ]);

    loadedArtifacts = { manifest, network, wellknown: wellKnown, links, peer: peerManifest };

    const mv = validateManifest(manifest);
    const nv = validateNetwork(network, manifest.networks[0]);
    if (mv.valid && nv.valid) {
      els.validationStrip.textContent =
        `PASS · MVP Profile 0.3 validated (${manifest.networks[0].name} · front_man: ${manifest.networks[0].front_man} · ${network.tools.length} graph nodes)`;
      els.validationStrip.classList.remove("invalid");
    } else {
      els.validationStrip.textContent = `FAIL · ${[...mv.errors, ...nv.errors].join("; ")}`;
      els.validationStrip.classList.add("invalid");
    }

    const savedCfg = loadSavedLlmConfig();
    runtime = new OpenGrantRuntime({
      manifest,
      network,
      catalog,
      siteOrigin:
        window.location.origin === "null"
          ? "https://opengrant-mesh.local/"
          : new URL("./", window.location.href).href,
      loadJson,
      llmConfig: savedCfg,
      onPeerConsent: askVisitorPeerConsent
    });

    updateModeBadge();
    renderSpecViewer();
    renderCatalogTable();

    // Render sample query buttons directly from agent-manifest.json
    els.sampleQueries.innerHTML = "";
    for (const sample of manifest.networks[0].sample_queries || []) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sample-chip";
      btn.textContent = sample;
      btn.addEventListener("click", () => runVisitorQuery(sample));
      els.sampleQueries.appendChild(btn);
    }

    appendMessage(
      "agent",
      `Loaded **${manifest.brand}** (\`${manifest.spec_profile}\`) with **${catalog.grants.length} grounded grants** and **4 specialized agent nodes**. Click any sample query above to test instant deterministic multi-agent orchestration, or configure your Mozilla Otari / OpenAI-compatible BYOK key via **Inference & BYOK**.`,
      "ready"
    );
  } catch (err) {
    els.validationStrip.textContent = `Load error: ${err.message}`;
    els.validationStrip.classList.add("invalid");
    appendMessage(
      "agent",
      `Could not fetch static JSON artifacts (${err.message}). Serve this folder over HTTP/HTTPS (e.g., \`npx serve site\`, \`python3 -m http.server\`, Netlify Drop, or GitHub Pages).`,
      "error"
    );
  }
}

bootstrap();
