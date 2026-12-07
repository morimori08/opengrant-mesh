import {
  OpenGrantRuntime,
  DEFAULT_LIVE_COUNSEL_PEER_URL,
  DEFAULT_LOCAL_FALLBACK_PEER_URL,
  validateManifest,
  validateNetwork,
  runConformanceAudit,
  generateAgenticScaffold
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
let latestAuditReport = null;
let latestScaffold = null;
let activeScaffoldFile = "agent-manifest.json";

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
  testLivePeerConsentBtn: document.getElementById("testLivePeerConsentBtn"),
  testPeerConsentBtn: document.getElementById("testPeerConsentBtn"),
  testPeerBlockedBtn: document.getElementById("testPeerBlockedBtn"),
  testPeerClosedBtn: document.getElementById("testPeerClosedBtn"),
  peerResultBox: document.getElementById("peerResultBox"),
  // Agentify Kit (Tab 4)
  kitPaneAuditor: document.getElementById("kitPaneAuditor"),
  kitPaneScaffold: document.getElementById("kitPaneScaffold"),
  auditUrlRow: document.getElementById("auditUrlRow"),
  auditUrlInput: document.getElementById("auditUrlInput"),
  runUrlAuditBtn: document.getElementById("runUrlAuditBtn"),
  toggleRawJsonAuditBtn: document.getElementById("toggleRawJsonAuditBtn"),
  auditRawJsonBox: document.getElementById("auditRawJsonBox"),
  rawManifestInput: document.getElementById("rawManifestInput"),
  rawNetworkInput: document.getElementById("rawNetworkInput"),
  fillSampleJsonBtn: document.getElementById("fillSampleJsonBtn"),
  runRawAuditBtn: document.getElementById("runRawAuditBtn"),
  auditSummaryBanner: document.getElementById("auditSummaryBanner"),
  auditCheckList: document.getElementById("auditCheckList"),
  copyBadgeBtn: document.getElementById("copyBadgeBtn"),
  downloadAuditMdBtn: document.getElementById("downloadAuditMdBtn"),
  scafBrand: document.getElementById("scafBrand"),
  scafUrl: document.getElementById("scafUrl"),
  scafFrontMan: document.getElementById("scafFrontMan"),
  scafCaps: document.getElementById("scafCaps"),
  generateScaffoldBtn: document.getElementById("generateScaffoldBtn"),
  auditGeneratedKitBtn: document.getElementById("auditGeneratedKitBtn"),
  scafFileTabs: document.getElementById("scafFileTabs"),
  scafPreview: document.getElementById("scafPreview"),
  downloadSingleScafBtn: document.getElementById("downloadSingleScafBtn"),
  downloadAllScafBtn: document.getElementById("downloadAllScafBtn"),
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

function downloadTextFile(filename, content, mimeType = "application/json;charset=utf-8") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
          i += 1;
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
      detail = `origin=${ev.origin} · network=${ev.network} · approved=${ev.approved} · redacted=${ev.redacted_sly_keys.length}`;
    } else if (ev.type === "peer_fallback") {
      detail = `Offline fallback → ${ev.fallback_url} (${ev.reason})`;
    } else if (ev.type === "peer_result") {
      detail = `${ev.peer_brand} (${ev.peer_front_man}) · routerPreserved=${ev.caller_router_preserved} · apiKeyShared=${ev.api_key_shared_with_peer}`;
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

function renderAuditReport(report) {
  latestAuditReport = report;
  els.auditSummaryBanner.textContent = `${report.score} / ${report.max_score} · ${report.grade} (${report.brand})`;
  els.auditSummaryBanner.classList.toggle("invalid", !report.conformant);

  els.auditCheckList.innerHTML = "";
  for (const c of report.checks) {
    const row = document.createElement("div");
    row.className = `audit-row ${c.passed ? "pass" : "fail"}`;
    row.innerHTML = `
      <div class="audit-row-head">
        <span>${escapeHtml(c.id)} · ${escapeHtml(c.title)}</span>
        <span>${escapeHtml(c.status)}</span>
      </div>
      <div class="trace-detail">${escapeHtml(c.detail)}</div>
    `;
    els.auditCheckList.appendChild(row);
  }
}

function renderScaffoldOutput(scaffold) {
  latestScaffold = scaffold;
  const filenames = Object.keys(scaffold.files);
  if (!filenames.includes(activeScaffoldFile)) {
    activeScaffoldFile = filenames[0];
  }

  els.scafFileTabs.innerHTML = "";
  for (const fname of filenames) {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = `spec-pill ${fname === activeScaffoldFile ? "active" : ""}`;
    pill.textContent = fname;
    pill.addEventListener("click", () => {
      activeScaffoldFile = fname;
      renderScaffoldOutput(latestScaffold);
    });
    els.scafFileTabs.appendChild(pill);
  }
  els.scafPreview.textContent = scaffold.files[activeScaffoldFile] || "";
}

function switchAgentifySubmode(mode) {
  document.querySelectorAll("[data-kitmode]").forEach((b) => {
    b.classList.toggle("active", b.dataset.kitmode === mode);
  });
  els.kitPaneAuditor.classList.toggle("hidden", mode !== "auditor");
  els.kitPaneScaffold.classList.toggle("hidden", mode !== "scaffold");
}

function setupUiListeners() {
  // Top-level inspector tabs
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
  els.testLivePeerConsentBtn.addEventListener("click", async () => {
    if (!runtime) return;
    const res = await runtime.invokePeerNetwork({
      targetUrl: DEFAULT_LIVE_COUNSEL_PEER_URL,
      fallbackUrl: DEFAULT_LOCAL_FALLBACK_PEER_URL,
      request: "Review IP ownership, AI disclosure attestation, and dual-submission clauses for OG-001 and OG-002.",
      purpose: "Cross-site HTTPS+CORS peer call to standalone OpenGrant Counsel",
      slyData: { visitor_email: "hidden@local", byok_api_key: "secret-must-never-leak" },
      allowedSlyKeys: []
    });
    els.peerResultBox.textContent = JSON.stringify(res, null, 2);
  });

  els.testPeerConsentBtn.addEventListener("click", async () => {
    if (!runtime) return;
    const res = await runtime.invokePeerNetwork({
      targetUrl: DEFAULT_LOCAL_FALLBACK_PEER_URL,
      request: "Review IP ownership and dual-submission clauses for OG-001 and OG-002.",
      purpose: "Bundled offline fallback peer legal & IP clause audit",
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

  // Agentify Kit sub-tabs (Auditor vs Scaffolding Generator)
  document.querySelectorAll("[data-kitmode]").forEach((btn) => {
    btn.addEventListener("click", () => switchAgentifySubmode(btn.dataset.kitmode));
  });

  document.querySelectorAll("[data-auditurl]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      els.auditRawJsonBox.classList.add("hidden");
      els.auditUrlRow.classList.remove("hidden");
      els.auditUrlInput.value = btn.dataset.auditurl;
      els.auditSummaryBanner.textContent = `Auditing ${btn.dataset.auditurl} ...`;
      const originBase =
        window.location.origin === "null"
          ? "https://opengrant-mesh.local/"
          : new URL("./", window.location.href).href;
      const report = await runConformanceAudit({
        targetUrl: btn.dataset.auditurl,
        siteOrigin: originBase
      });
      renderAuditReport(report);
    });
  });

  els.runUrlAuditBtn.addEventListener("click", async () => {
    const target = els.auditUrlInput.value.trim();
    if (!target) return;
    els.auditSummaryBanner.textContent = `Auditing ${target} ...`;
    const originBase =
      window.location.origin === "null"
        ? "https://opengrant-mesh.local/"
        : new URL("./", window.location.href).href;
    const report = await runConformanceAudit({
      targetUrl: target,
      siteOrigin: originBase
    });
    renderAuditReport(report);
  });

  els.toggleRawJsonAuditBtn.addEventListener("click", () => {
    const hidden = els.auditRawJsonBox.classList.toggle("hidden");
    els.auditUrlRow.classList.toggle("hidden", !hidden);
  });

  els.fillSampleJsonBtn.addEventListener("click", () => {
    if (loadedArtifacts.manifest) {
      els.rawManifestInput.value = JSON.stringify(loadedArtifacts.manifest, null, 2);
    }
    if (loadedArtifacts.network) {
      els.rawNetworkInput.value = JSON.stringify(loadedArtifacts.network, null, 2);
    }
  });

  els.runRawAuditBtn.addEventListener("click", async () => {
    const report = await runConformanceAudit({
      rawManifest: els.rawManifestInput.value,
      rawNetwork: els.rawNetworkInput.value
    });
    renderAuditReport(report);
  });

  els.copyBadgeBtn.addEventListener("click", async () => {
    if (!latestAuditReport) return;
    try {
      await navigator.clipboard.writeText(latestAuditReport.badge_markdown);
      els.copyBadgeBtn.textContent = "Badge Copied";
      setTimeout(() => {
        els.copyBadgeBtn.textContent = "Copy Badge Markdown";
      }, 1400);
    } catch {
      els.copyBadgeBtn.textContent = "Copy failed";
    }
  });

  els.downloadAuditMdBtn.addEventListener("click", () => {
    if (!latestAuditReport) return;
    downloadTextFile(
      "mvp03-conformance-audit-report.md",
      latestAuditReport.report_markdown,
      "text/markdown;charset=utf-8"
    );
  });

  // 1-Click Scaffold Generator
  const runGenerateScaffold = () => {
    const kit = generateAgenticScaffold({
      brand: els.scafBrand.value,
      siteUrl: els.scafUrl.value,
      frontMan: els.scafFrontMan.value,
      capabilities: els.scafCaps.value
    });
    renderScaffoldOutput(kit);
    return kit;
  };

  els.generateScaffoldBtn.addEventListener("click", runGenerateScaffold);

  els.auditGeneratedKitBtn.addEventListener("click", async () => {
    const kit = latestScaffold || runGenerateScaffold();
    const report = await runConformanceAudit({
      rawManifest: kit.manifest,
      rawNetwork: kit.network,
      rawWellKnown: kit.wellKnown
    });
    switchAgentifySubmode("auditor");
    renderAuditReport(report);
  });

  els.downloadSingleScafBtn.addEventListener("click", () => {
    const kit = latestScaffold || runGenerateScaffold();
    const content = kit.files[activeScaffoldFile] || "";
    const safeName = activeScaffoldFile.replaceAll("/", "_");
    downloadTextFile(safeName, content, "application/json;charset=utf-8");
  });

  els.downloadAllScafBtn.addEventListener("click", () => {
    const kit = latestScaffold || runGenerateScaffold();
    downloadTextFile(
      `${kit.network_name}_mvp03_starter_kit.json`,
      JSON.stringify(kit.files, null, 2),
      "application/json;charset=utf-8"
    );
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

    const originBase =
      window.location.origin === "null"
        ? "https://opengrant-mesh.local/"
        : new URL("./", window.location.href).href;

    const savedCfg = loadSavedLlmConfig();
    runtime = new OpenGrantRuntime({
      manifest,
      network,
      catalog,
      siteOrigin: originBase,
      loadJson,
      llmConfig: savedCfg,
      onPeerConsent: askVisitorPeerConsent
    });

    updateModeBadge();
    renderSpecViewer();
    renderCatalogTable();

    // Initialize default 1-Click Starter Kit preview and initial local conformance audit
    renderScaffoldOutput(
      generateAgenticScaffold({
        brand: els.scafBrand.value,
        siteUrl: els.scafUrl.value,
        frontMan: els.scafFrontMan.value,
        capabilities: els.scafCaps.value
      })
    );
    const initialAudit = await runConformanceAudit({
      rawManifest: manifest,
      rawNetwork: network,
      rawWellKnown: wellKnown
    });
    renderAuditReport(initialAudit);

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
      `Loaded **${manifest.brand}** (\`${manifest.spec_profile}\`) with **${catalog.grants.length} grounded grants**, **live cross-site peer link** to **OpenGrant Counsel** (\`https://morimori08.github.io/opengrant-counsel/\`), and the **Agentify Kit** developer auditor. Select any sample query above or open **Agentify Kit** on the right.`,
      "ready"
    );
  } catch (err) {
    els.validationStrip.textContent = `Load error: ${err.message}`;
    els.validationStrip.classList.add("invalid");
    appendMessage(
      "agent",
      `Could not fetch static JSON artifacts (${err.message}). Serve this folder over HTTP/HTTPS (e.g., \`python3 -m http.server\`, Netlify Drop, or GitHub Pages).`,
      "error"
    );
  }
}

bootstrap();
