/**
 * OpenGrant Mesh — Portable Browser & Node.js Agentic Runtime + Community Agentify Kit
 * Conforms to Worldwide Agentic Web Minimum Viable Specification (MVP Profile 0.3).
 *
 * Pure ES Module with zero external dependencies: runs identically in modern
 * browsers (via fetch) and in Node.js conformance tests (via injected loader).
 */

export const SPEC_PROFILE = "worldwide-agentic-web/mvp-0.3";

export const DEFAULT_LIVE_COUNSEL_PEER_URL =
  "https://morimori08.github.io/opengrant-counsel/opengrant_counsel";
export const DEFAULT_LOCAL_FALLBACK_PEER_URL =
  "./peers/legal_review/legal_reviewer";

const SENSITIVE_KEY_PATTERN = /(api[_-]?key|token|secret|password|auth|credential|cookie|bearer)/i;
const HARDCODED_SECRET_VALUE_PATTERN = /\b(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{25,})\b/;

const DEFAULT_EXECUTION_LIMITS = {
  max_depth: 4,
  max_agent_invocations: 12,
  max_remote_calls: 4,
  max_elapsed_ms: 25000
};

/**
 * Validate an agent-manifest.json document against MVP Profile 0.3 requirements.
 */
export function validateManifest(manifest) {
  const errors = [];
  const warnings = [];

  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { valid: false, errors: ["Manifest must be a JSON object."], warnings };
  }
  if (typeof manifest.brand !== "string" || !manifest.brand.trim()) {
    errors.push("Manifest missing non-empty 'brand' string.");
  }
  if (!Array.isArray(manifest.networks) || manifest.networks.length === 0) {
    errors.push("Manifest must declare a non-empty 'networks' array.");
  } else {
    const seenNames = new Set();
    for (const [idx, net] of manifest.networks.entries()) {
      if (!net || typeof net !== "object") {
        errors.push(`networks[${idx}] must be an object.`);
        continue;
      }
      for (const reqField of ["name", "front_man", "hocon"]) {
        if (typeof net[reqField] !== "string" || !net[reqField].trim()) {
          errors.push(`networks[${idx}] missing required non-empty '${reqField}'.`);
        }
      }
      if (net.name) {
        if (seenNames.has(net.name)) {
          errors.push(`Duplicate network name '${net.name}' in manifest.`);
        }
        seenNames.add(net.name);
      }
    }
  }

  if (!manifest.llm_router || typeof manifest.llm_router !== "object") {
    errors.push("Manifest missing 'llm_router' configuration block.");
  } else if (typeof manifest.llm_router.base_url !== "string" || !manifest.llm_router.base_url.trim()) {
    errors.push("Manifest 'llm_router.base_url' must be a non-empty URL string.");
  }

  if (!manifest.peer_policy || typeof manifest.peer_policy !== "object") {
    errors.push("Manifest missing 'peer_policy' governance block.");
  } else {
    if (!["closed", "open"].includes(manifest.peer_policy.mode)) {
      errors.push("Manifest 'peer_policy.mode' must be 'closed' or 'open'.");
    }
    if (!Array.isArray(manifest.peer_policy.deny_origins)) {
      errors.push("Manifest 'peer_policy.deny_origins' must be an array.");
    }
  }

  if (!Array.isArray(manifest.allowed_peers)) {
    errors.push("Manifest 'allowed_peers' must be an array.");
  }

  if (!manifest.agent_mcp || typeof manifest.agent_mcp !== "object") {
    warnings.push("Manifest omits optional 'agent_mcp' descriptor.");
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Validate a resolved *.network.json document before any inference or delegation.
 */
export function validateNetwork(network, manifestNetworkEntry = null) {
  const errors = [];
  const warnings = [];

  if (!network || typeof network !== "object" || Array.isArray(network)) {
    return { valid: false, errors: ["Network definition must be a JSON object."], warnings };
  }
  if (!network.metadata || typeof network.metadata.description !== "string" || !network.metadata.description.trim()) {
    errors.push("Network missing 'metadata.description'.");
  }
  if (!Array.isArray(network.tools) || network.tools.length === 0) {
    errors.push("Network missing non-empty 'tools' array.");
    return { valid: false, errors, warnings };
  }

  const byName = new Map();
  for (const [idx, tool] of network.tools.entries()) {
    if (!tool || typeof tool !== "object") {
      errors.push(`tools[${idx}] must be an object.`);
      continue;
    }
    if (typeof tool.name !== "string" || !tool.name.trim()) {
      errors.push(`tools[${idx}] missing non-empty 'name'.`);
      continue;
    }
    if (byName.has(tool.name)) {
      errors.push(`Duplicate agent/tool name '${tool.name}' in network.`);
    }
    byName.set(tool.name, tool);
    if (!tool.function || typeof tool.function.description !== "string") {
      errors.push(`Agent/tool '${tool.name}' missing 'function.description'.`);
    }
    if (tool.class || tool.code || tool.eval) {
      errors.push(`Unsupported executable property on '${tool.name}' in portable data-only network.`);
    }
  }

  const frontManName = manifestNetworkEntry?.front_man;
  if (frontManName) {
    const front = byName.get(frontManName);
    if (!front) {
      errors.push(`Declared front_man '${frontManName}' does not exist in network.tools.`);
    } else if (front.kind === "site_action" || typeof front.instructions !== "string" || !front.instructions.trim()) {
      errors.push(`front_man '${frontManName}' must be an LLM agent with instructions, not a coded/site action.`);
    }
  }

  for (const tool of network.tools) {
    if (!Array.isArray(tool.tools)) continue;
    for (const ref of tool.tools) {
      if (typeof ref === "string") {
        const isPeerRef =
          ref.startsWith("https://") ||
          ref.startsWith("http://") ||
          ref.startsWith("./") ||
          ref.startsWith("/");
        if (!isPeerRef && !byName.has(ref)) {
          errors.push(`Agent '${tool.name}' references missing internal tool/agent '${ref}'.`);
        }
      } else if (ref && typeof ref === "object" && typeof ref.url === "string") {
        // MCP server descriptor object
      } else {
        errors.push(`Agent '${tool.name}' has malformed tool reference: ${JSON.stringify(ref)}.`);
      }
    }
  }

  if (typeof network.max_steps !== "number" || network.max_steps < 1 || network.max_steps > 50) {
    warnings.push("Network max_steps missing or outside recommended bounds (1..50); runtime default applies.");
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Expand commondefs.replacement_strings deterministically into agent instructions.
 */
export function resolveCommondefs(network) {
  const cloned = structuredClone(network);
  const replacements = cloned?.commondefs?.replacement_strings || {};
  const entries = Object.entries(replacements);
  if (entries.length === 0 || !Array.isArray(cloned.tools)) {
    return cloned;
  }
  for (const tool of cloned.tools) {
    if (typeof tool.instructions === "string") {
      let text = tool.instructions;
      for (const [k, v] of entries) {
        text = text.replaceAll(`{${k}}`, String(v));
      }
      tool.instructions = text;
    }
  }
  return cloned;
}

function formatUsd(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return "$0";
  return num < 0 ? `-$${Math.abs(num).toLocaleString()}` : `$${num.toLocaleString()}`;
}

/**
 * Parse a peer agent URL into { origin, siteBaseUrl, manifestUrl, networkName, isSameOrigin, isLoopback }.
 */
export function parsePeerUrl(targetUrl, siteOrigin = "https://opengrant-mesh.local") {
  if (typeof targetUrl !== "string" || !targetUrl.trim()) {
    return { ok: false, reason: "Target peer URL must be a non-empty string." };
  }
  let parsed;
  try {
    parsed = new URL(targetUrl.trim(), siteOrigin.endsWith("/") ? siteOrigin : `${siteOrigin}/`);
  } catch {
    return { ok: false, reason: `Malformed URL: '${targetUrl}'.` };
  }

  const baseOriginObj = new URL(siteOrigin.endsWith("/") ? siteOrigin : `${siteOrigin}/`);
  const hostname = parsed.hostname;
  const isLoopback = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
  const isSameOrigin = parsed.origin === baseOriginObj.origin;

  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopback)) {
    return {
      ok: false,
      origin: parsed.origin,
      reason: `Insecure or unsupported protocol '${parsed.protocol}'. MVP Profile 0.3 requires HTTPS (HTTP allowed only for loopback development).`
    };
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length === 0) {
    return {
      ok: false,
      origin: parsed.origin,
      reason: "Peer network URL must end with a published network name path segment."
    };
  }

  const networkName = segments[segments.length - 1];
  const baseSegments = segments.slice(0, -1);
  const basePath = baseSegments.length > 0 ? `/${baseSegments.join("/")}/` : "/";
  const siteBaseUrl = `${parsed.origin}${basePath}`;
  const manifestUrl = `${siteBaseUrl}agent-manifest.json`;

  return {
    ok: true,
    rawUrl: targetUrl,
    resolvedUrl: parsed.href,
    origin: parsed.origin,
    siteBaseUrl,
    manifestUrl,
    networkName,
    isSameOrigin,
    isLoopback
  };
}

/**
 * Evaluate peer_policy + allowed_peers + deny_origins before contacting any peer.
 */
export function evaluatePeerPolicy(targetUrl, manifest, siteOrigin = "https://opengrant-mesh.local") {
  const parsed = parsePeerUrl(targetUrl, siteOrigin);
  if (!parsed.ok) {
    return {
      allowed: false,
      decision: "INVALID_URL",
      target_url: targetUrl,
      origin: parsed.origin || null,
      network_name: null,
      manifest_url: null,
      require_visitor_consent: true,
      private_context_default: "deny",
      reason: parsed.reason
    };
  }

  const policy = manifest?.peer_policy || { mode: "closed", deny_origins: [], require_visitor_consent: true };
  const denyOrigins = new Set((policy.deny_origins || []).map((o) => o.replace(/\/+$/, "")));
  const allowedPeers = new Set((manifest?.allowed_peers || []).map((o) => o.replace(/\/+$/, "")));
  const normalizedOrigin = parsed.origin.replace(/\/+$/, "");
  const normalizedSiteBase = parsed.siteBaseUrl.replace(/\/+$/, "");

  if (denyOrigins.has(normalizedOrigin) || denyOrigins.has(normalizedSiteBase)) {
    return {
      allowed: false,
      decision: "DENIED_EXPLICIT_BLOCKLIST",
      target_url: parsed.resolvedUrl,
      origin: parsed.origin,
      network_name: parsed.networkName,
      manifest_url: parsed.manifestUrl,
      require_visitor_consent: true,
      private_context_default: policy.private_context_default || "deny",
      reason: `Origin '${parsed.origin}' is explicitly listed in peer_policy.deny_origins.`
    };
  }

  const declaredImports = (manifest?.linking?.imports || [])
    .flatMap((imp) => [imp.default_url, imp.fallback_url])
    .filter(Boolean);
  const isDeclaredSameOriginPeer =
    parsed.isSameOrigin &&
    declaredImports.some((impUrl) => {
      const p = parsePeerUrl(impUrl, siteOrigin);
      return p.ok && p.resolvedUrl === parsed.resolvedUrl;
    });

  const isAllowedPeer = allowedPeers.has(normalizedOrigin) || allowedPeers.has(normalizedSiteBase);

  if (policy.mode === "closed" && !isDeclaredSameOriginPeer && !isAllowedPeer) {
    return {
      allowed: false,
      decision: "DENIED_CLOSED_POLICY",
      target_url: parsed.resolvedUrl,
      origin: parsed.origin,
      network_name: parsed.networkName,
      manifest_url: parsed.manifestUrl,
      require_visitor_consent: true,
      private_context_default: policy.private_context_default || "deny",
      reason: `peer_policy.mode is 'closed' and origin '${parsed.origin}' is not in allowed_peers.`
    };
  }

  return {
    allowed: true,
    decision: "ALLOWED_WITH_CONSENT",
    target_url: parsed.resolvedUrl,
    origin: parsed.origin,
    same_origin: parsed.isSameOrigin,
    network_name: parsed.networkName,
    manifest_url: parsed.manifestUrl,
    site_base_url: parsed.siteBaseUrl,
    require_visitor_consent: policy.require_visitor_consent !== false,
    private_context_default: policy.private_context_default || "deny",
    reason: isDeclaredSameOriginPeer
      ? `Declared same-origin peer '${parsed.networkName}' permitted subject to explicit visitor consent.`
      : `Peer '${normalizedSiteBase}' is approved in allowed_peers; explicit visitor consent required prior to fetch.`
  };
}

/**
 * Private context (sly_data) deny-by-default boundary filter (MVP 0.3 Section 5).
 */
export function filterPrivateContext(slyData = {}, allowedKeys = []) {
  const forwarded = {};
  const redactedKeys = [];
  if (!slyData || typeof slyData !== "object") {
    return { forwarded, redactedKeys };
  }
  const allowSet = new Set(Array.isArray(allowedKeys) ? allowedKeys : []);
  for (const [key, value] of Object.entries(slyData)) {
    if (SENSITIVE_KEY_PATTERN.test(key) || !allowSet.has(key)) {
      redactedKeys.push(key);
    } else {
      forwarded[key] = value;
    }
  }
  return { forwarded, redactedKeys };
}

/**
 * Community Developer Tool 1:
 * 12-Point MVP Profile 0.3 Conformance Auditor (supports Live Remote URLs & Pasted Raw JSON).
 */
export async function runConformanceAudit({
  targetUrl = "",
  rawManifest = null,
  rawNetwork = null,
  rawWellKnown = null,
  siteOrigin = "https://opengrant-mesh.local/",
  fetchImpl = globalThis.fetch?.bind(globalThis)
} = {}) {
  const checks = [];
  const pushCheck = (id, title, passed, detail) => {
    checks.push({ id, title, status: passed ? "PASS" : "FAIL", passed: Boolean(passed), detail });
  };

  const isUrlMode = Boolean(targetUrl && String(targetUrl).trim());
  let siteBaseUrl = null;
  let manifestUrl = null;
  let corsHeader = null;
  let manifest = null;
  let network = null;
  let wellKnown = null;

  if (isUrlMode) {
    let resolvedBase;
    try {
      let cleanTarget = String(targetUrl).trim();
      if (cleanTarget.endsWith("/agent-manifest.json")) {
        cleanTarget = cleanTarget.slice(0, -"/agent-manifest.json".length) + "/";
      } else if (!cleanTarget.endsWith("/") && !cleanTarget.endsWith(".json")) {
        cleanTarget = `${cleanTarget}/`;
      }
      resolvedBase = new URL(cleanTarget, siteOrigin.endsWith("/") ? siteOrigin : `${siteOrigin}/`);
      siteBaseUrl = resolvedBase.href;
      manifestUrl = new URL("agent-manifest.json", siteBaseUrl).href;
    } catch (err) {
      pushCheck("C01_HTTPS_TRANSPORT", "HTTPS Transport Security", false, `Malformed site URL: ${err.message}`);
    }

    if (resolvedBase) {
      const host = resolvedBase.hostname;
      const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
      const httpsOk = resolvedBase.protocol === "https:" || (resolvedBase.protocol === "http:" && isLoopback);
      pushCheck(
        "C01_HTTPS_TRANSPORT",
        "HTTPS Transport Security",
        httpsOk,
        httpsOk
          ? `Origin uses secure transport (${resolvedBase.origin}).`
          : `Insecure protocol '${resolvedBase.protocol}'; MVP Profile 0.3 requires HTTPS.`
      );

      // Fetch agent-manifest.json
      try {
        const mRes = await fetchImpl(manifestUrl, { credentials: "omit" });
        corsHeader = mRes.headers?.get?.("access-control-allow-origin") || null;
        if (!mRes.ok) {
          pushCheck("C02_MANIFEST_SCHEMA", "Public agent-manifest.json Schema", false, `HTTP ${mRes.status} at ${manifestUrl}`);
        } else {
          manifest = await mRes.json();
          const mv = validateManifest(manifest);
          pushCheck(
            "C02_MANIFEST_SCHEMA",
            "Public agent-manifest.json Schema",
            mv.valid,
            mv.valid
              ? `HTTP 200 & schema valid at ${manifestUrl}`
              : `Manifest schema errors: ${mv.errors.join("; ")}`
          );
        }
      } catch (err) {
        pushCheck("C02_MANIFEST_SCHEMA", "Public agent-manifest.json Schema", false, `Fetch error: ${err.message}`);
      }

      // Check CORS header
      const isSameLocalOrigin =
        siteOrigin && resolvedBase.origin === new URL(siteOrigin.endsWith("/") ? siteOrigin : `${siteOrigin}/`).origin;
      const corsOk = Boolean(corsHeader && (corsHeader === "*" || corsHeader.startsWith("http"))) || Boolean(isSameLocalOrigin && manifest);
      pushCheck(
        "C03_CORS_HEADER",
        "Cross-Origin Resource Sharing (CORS)",
        corsOk,
        corsHeader
          ? `Access-Control-Allow-Origin: ${corsHeader}`
          : isSameLocalOrigin && manifest
            ? "Same-origin local bundle reachable; deploy with _headers or GitHub Pages for Access-Control-Allow-Origin: *."
            : "Missing Access-Control-Allow-Origin response header on agent-manifest.json."
      );

      // Fetch .well-known/nsdeploy-agent.json
      const wkUrl = new URL(".well-known/nsdeploy-agent.json", siteBaseUrl).href;
      try {
        const wkRes = await fetchImpl(wkUrl, { credentials: "omit" });
        if (wkRes.ok) {
          wellKnown = await wkRes.json();
        }
      } catch {
        wellKnown = null;
      }

      // Fetch primary *.network.json
      if (manifest?.networks?.[0]?.hocon) {
        const netUrl = new URL(manifest.networks[0].hocon, siteBaseUrl).href;
        try {
          const nRes = await fetchImpl(netUrl, { credentials: "omit" });
          if (nRes.ok) {
            network = await nRes.json();
          }
        } catch {
          network = null;
        }
      }
    }
  } else {
    // Raw JSON Audit Mode
    pushCheck(
      "C01_HTTPS_TRANSPORT",
      "HTTPS Transport Security",
      true,
      "Static JSON audit mode (deploy static bundle over HTTPS such as GitHub Pages or Netlify)."
    );
    try {
      manifest = typeof rawManifest === "string" ? JSON.parse(rawManifest) : rawManifest;
      const mv = validateManifest(manifest);
      pushCheck(
        "C02_MANIFEST_SCHEMA",
        "Public agent-manifest.json Schema",
        mv.valid,
        mv.valid ? "Manifest JSON parsed and schema-valid." : `Schema errors: ${mv.errors.join("; ")}`
      );
    } catch (err) {
      pushCheck("C02_MANIFEST_SCHEMA", "Public agent-manifest.json Schema", false, `Invalid manifest JSON: ${err.message}`);
    }

    const staticCorsDeclared = Boolean(manifest?.deployment?.mode === "static" || manifest?.spec_profile === SPEC_PROFILE);
    pushCheck(
      "C03_CORS_HEADER",
      "Cross-Origin Resource Sharing (CORS)",
      staticCorsDeclared,
      staticCorsDeclared
        ? "Static open-web deployment declared; include _headers (Access-Control-Allow-Origin: *) or host on GitHub Pages."
        : "Manifest missing static CORS deployment metadata."
    );

    if (rawWellKnown) {
      try {
        wellKnown = typeof rawWellKnown === "string" ? JSON.parse(rawWellKnown) : rawWellKnown;
      } catch {
        wellKnown = null;
      }
    }
    if (rawNetwork) {
      try {
        network = typeof rawNetwork === "string" ? JSON.parse(rawNetwork) : rawNetwork;
      } catch {
        network = null;
      }
    }
  }

  // Ensure C01..C03 exist even if URL parsing failed early
  while (checks.length < 3) {
    const idx = checks.length + 1;
    pushCheck(`C0${idx}_SKIPPED`, `Prerequisite Check ${idx}`, false, "Skipped due to invalid target URL.");
  }

  // C04: Spec Profile & Brand Metadata
  const c04Ok =
    manifest?.spec_profile === SPEC_PROFILE &&
    typeof manifest?.brand === "string" &&
    manifest.brand.trim().length > 0 &&
    typeof manifest?.description === "string" &&
    manifest.description.trim().length > 0;
  pushCheck(
    "C04_SPEC_PROFILE",
    "MVP Profile 0.3 Identifier & Brand",
    c04Ok,
    c04Ok
      ? `spec_profile='${manifest.spec_profile}' · brand='${manifest.brand}'`
      : `Expected spec_profile='${SPEC_PROFILE}' with non-empty brand and description.`
  );

  // C05: .well-known / agent_mcp Discovery Metadata
  const primaryNet = manifest?.networks?.[0] || null;
  const wkOk = wellKnown
    ? wellKnown.protocol === "nsdeploy-agent-mcp/v1" &&
      wellKnown.front_man === primaryNet?.front_man &&
      typeof wellKnown.manifest === "string"
    : !isUrlMode &&
      manifest?.agent_mcp?.protocol === "nsdeploy-agent-mcp/v1" &&
      manifest?.agent_mcp?.front_man === primaryNet?.front_man;
  pushCheck(
    "C05_WELL_KNOWN_DISCOVERY",
    ".well-known/nsdeploy-agent.json Discovery",
    Boolean(wkOk),
    wellKnown && wkOk
      ? `Verified .well-known/nsdeploy-agent.json -> network='${wellKnown.network}', front_man='${wellKnown.front_man}'`
      : wkOk
        ? "Verified agent_mcp discovery descriptor in manifest JSON."
        : "Missing or mismatched .well-known/nsdeploy-agent.json discovery pointer."
  );

  // C06: Network Graph Resolution & Metadata
  const c06Ok = Boolean(
    network &&
      typeof network === "object" &&
      typeof network?.metadata?.description === "string" &&
      network.metadata.description.trim().length > 0
  );
  pushCheck(
    "C06_NETWORK_RESOLVED",
    "Resolved Network Graph & Metadata",
    c06Ok,
    c06Ok
      ? `Resolved '${primaryNet?.hocon}' (${network.tools?.length || 0} nodes).`
      : "Failed to load primary *.network.json or missing metadata.description."
  );

  // C07: Front-Man Instruction Agent & Commondefs Expansion
  let c07Ok = false;
  let c07Detail = "Network unavailable.";
  if (network && primaryNet?.front_man) {
    const resolved = resolveCommondefs(network);
    const front = (resolved.tools || []).find((t) => t.name === primaryNet.front_man);
    const replacementKeys = Object.keys(network?.commondefs?.replacement_strings || {});
    const hasUnexpanded =
      front &&
      typeof front.instructions === "string" &&
      replacementKeys.some((k) => front.instructions.includes(`{${k}}`));
    c07Ok = Boolean(front && front.kind !== "site_action" && typeof front.instructions === "string" && front.instructions.trim() && !hasUnexpanded);
    c07Detail = c07Ok
      ? `front_man '${primaryNet.front_man}' verified with clean commondefs expansion.`
      : `front_man '${primaryNet.front_man}' missing instructions or has unexpanded commondefs.`;
  }
  pushCheck("C07_FRONT_MAN_LLM", "Front-Man Orchestrator & Commondefs", c07Ok, c07Detail);

  // C08: Data-Only Portable Graph Safety (No Executable Fields)
  const netVal = network ? validateNetwork(network, primaryNet) : { valid: false, errors: ["No network loaded."] };
  pushCheck(
    "C08_DATA_ONLY_GRAPH",
    "Portable Data-Only Graph (Zero Code/Eval)",
    netVal.valid,
    netVal.valid
      ? "Zero executable properties (code/eval/class); all internal agent/tool references valid."
      : `Graph validation failed: ${netVal.errors.join("; ")}`
  );

  // C09: Bounded Execution Budgets
  const stepsOk = typeof network?.max_steps === "number" && network.max_steps >= 1 && network.max_steps <= 50;
  pushCheck(
    "C09_EXECUTION_LIMITS",
    "Bounded Step & Recursion Budgets",
    stepsOk,
    stepsOk
      ? `max_steps=${network.max_steps}, max_depth=${network?.execution_limits?.max_depth ?? DEFAULT_EXECUTION_LIMITS.max_depth}`
      : "Network should declare numeric max_steps between 1 and 50."
  );

  // C10: Fail-Closed Peer Governance & Visitor Consent
  const pp = manifest?.peer_policy;
  const c10Ok = Boolean(
    pp &&
      ["closed", "open"].includes(pp.mode) &&
      pp.require_visitor_consent === true &&
      Array.isArray(pp.deny_origins) &&
      Array.isArray(manifest?.allowed_peers)
  );
  pushCheck(
    "C10_PEER_POLICY_CONSENT",
    "Fail-Closed Peer Policy & Visitor Consent",
    c10Ok,
    c10Ok
      ? `mode='${pp.mode}', require_visitor_consent=true, allowed_peers=${manifest.allowed_peers.length}, deny_origins=${pp.deny_origins.length}`
      : "Manifest must configure peer_policy with mode, require_visitor_consent: true, deny_origins, and allowed_peers."
  );

  // C11: Private Context (sly_data) Deny-by-Default Boundary
  const frontTool = (network?.tools || []).find((t) => t.name === primaryNet?.front_man);
  const c11Ok = Boolean(
    manifest?.peer_policy?.private_context_default === "deny" ||
      Array.isArray(frontTool?.allow?.to_downstream?.sly_data)
  );
  pushCheck(
    "C11_PRIVATE_CONTEXT",
    "Private Context (sly_data) Isolation",
    c11Ok,
    c11Ok
      ? "sly_data is deny-by-default across agent and peer boundaries."
      : "Missing private_context_default='deny' or explicit sly_data allowlist boundary."
  );

  // C12: BYOK Router HTTPS & Zero Hardcoded Secrets in Public Artifacts
  const routerUrl = String(manifest?.llm_router?.base_url || "");
  const serializedArtifacts = JSON.stringify({ manifest, network });
  const hasLeakedSecret =
    HARDCODED_SECRET_VALUE_PATTERN.test(serializedArtifacts) ||
    /"api[_-]?key"\s*:\s*"[^"]{8,}"/i.test(serializedArtifacts);
  const c12Ok = routerUrl.startsWith("https://") && !hasLeakedSecret;
  pushCheck(
    "C12_BYOK_SAFETY",
    "Pluggable HTTPS Router & Zero Leaked Keys",
    c12Ok,
    c12Ok
      ? `llm_router='${routerUrl}' over HTTPS; zero hardcoded API secrets detected.`
      : hasLeakedSecret
        ? "SECURITY FAIL: Hardcoded API secret detected in public JSON artifacts!"
        : "llm_router.base_url must use https://."
  );

  const passedCount = checks.filter((c) => c.passed).length;
  const maxScore = 12;
  const conformant = passedCount === maxScore;
  const brandLabel = manifest?.brand || "Target Site";
  const grade = conformant
    ? "GOLD · MVP 0.3 CONFORMANT"
    : passedCount >= 10
      ? "SILVER · NEAR CONFORMANT"
      : "NON-CONFORMANT";

  const badgeColor = conformant ? "163832" : passedCount >= 10 ? "9a5508" : "991b1b";
  const badgeMarkdown = `![Worldwide Agentic Web MVP 0.3: ${passedCount}/${maxScore}](https://img.shields.io/badge/Agentic_Web_MVP_0.3-${passedCount}%2F${maxScore}_${conformant ? "PASS" : "AUDIT"}-${badgeColor})`;

  const ts = new Date().toISOString();
  const reportLines = [
    `# Worldwide Agentic Web (MVP Profile 0.3) — Conformance Audit Report`,
    ``,
    `- **Audited Brand**: ${brandLabel}`,
    `- **Target**: ${siteBaseUrl || "Pasted Static JSON Artifacts"}`,
    `- **Score**: **${passedCount} / ${maxScore}** (${grade})`,
    `- **Timestamp (UTC)**: ${ts}`,
    `- **Badge**: ${badgeMarkdown}`,
    ``,
    `| # | Check | Status | Detail |`,
    `| --- | --- | --- | --- |`,
    ...checks.map((c) => `| \`${c.id}\` | ${c.title} | **${c.status}** | ${c.detail} |`)
  ];

  return {
    ok: true,
    conformant,
    score: passedCount,
    max_score: maxScore,
    grade,
    brand: brandLabel,
    audited_target: siteBaseUrl || "raw-json",
    timestamp: ts,
    badge_markdown: badgeMarkdown,
    report_markdown: reportLines.join("\n"),
    checks
  };
}

function slugifyIdentifier(raw, fallback = "starter_agent") {
  const cleaned = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

/**
 * Community Developer Tool 2:
 * 1-Click Agentic Manifest & Network Scaffolding Generator (MVP Profile 0.3).
 */
export function generateAgenticScaffold(spec = {}) {
  const brand = String(spec.brand || "Acme Open Agentic Site").trim();
  const siteUrl = String(spec.siteUrl || "https://example.github.io/my-agentic-site/").trim();
  const networkName = slugifyIdentifier(spec.networkName || brand, "site_agent_network");
  const frontMan = slugifyIdentifier(spec.frontMan || `${networkName}_concierge`, "site_concierge");
  const description = String(
    spec.description ||
      `Static open agentic website for ${brand}, running grounded browser actions and BYOK inference under MVP Profile 0.3.`
  ).trim();
  const routerBaseUrl = String(spec.routerBaseUrl || "https://api.otari.ai/api/v1").trim();
  const defaultModel = String(spec.defaultModel || "meta-llama/llama-3.3-70b-instruct").trim();

  const rawCaps = Array.isArray(spec.capabilities)
    ? spec.capabilities
    : String(spec.capabilities || "search_records, verify_eligibility, build_action_plan")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

  const capabilities = (rawCaps.length > 0 ? rawCaps : ["search_records"]).map((c, idx) =>
    slugifyIdentifier(c, `site_action_${idx + 1}`)
  );
  const uniqueCaps = [...new Set(capabilities)];

  const allowedPeer = String(spec.allowedPeer || "https://morimori08.github.io/opengrant-counsel").trim();
  const allowedPeers = allowedPeer ? [allowedPeer.replace(/\/+$/, "")] : [];
  const peerNetworkUrl = allowedPeer
    ? `${allowedPeer.replace(/\/+$/, "")}/opengrant_counsel`
    : null;

  const specialistAgents = uniqueCaps.map((capName) => ({
    agentName: `${capName}_specialist`,
    actionName: capName
  }));

  const manifest = {
    spec_profile: SPEC_PROFILE,
    brand,
    description,
    networks: [
      {
        name: networkName,
        front_man: frontMan,
        hocon: `./${networkName}.network.json`,
        description: `Portable multi-agent network for ${brand}.`,
        tags: ["agentified-website", "open-agentic-web", "mvp-0.3"],
        sample_queries: uniqueCaps.map(
          (cap) => `Run ${cap.replaceAll("_", " ")} on ${brand} and summarize grounded results.`
        )
      }
    ],
    llm_router: {
      base_url: routerBaseUrl,
      mock: false,
      byok_router: routerBaseUrl,
      supported_protocols: ["openai-chat-completions-v1"],
      offline_deterministic_sandbox: true
    },
    allowed_peers: allowedPeers,
    peer_policy: {
      mode: "closed",
      require_visitor_consent: true,
      consent_scope: "session-origin",
      private_context_default: "deny",
      deny_origins: ["https://untrusted-scraper.example"],
      note: "Contacts only origins listed in allowed_peers after explicit visitor approval; strips private sly_data and never shares BYOK keys."
    },
    agent_mcp: {
      protocol: "nsdeploy-agent-mcp/v1",
      network: networkName,
      front_man: frontMan,
      available: false,
      reason: "Static open-web bundle; grounded capabilities execute locally in the visitor's browser."
    },
    linking: {
      protocol: "nsdeploy-link/v1",
      exports: [
        {
          network: networkName,
          front_man: frontMan,
          aliases: [networkName, frontMan],
          url: networkName
        }
      ],
      imports: peerNetworkUrl
        ? [
            {
              alias: "opengrant_counsel",
              default_url: peerNetworkUrl,
              purpose: "Consented peer compliance and IP clause consultation."
            }
          ]
        : [],
      link_updates: { mode: "browser-local" }
    },
    deployment: {
      mode: "static",
      self_contained_runtime: true,
      browser_mock: false,
      direct_byok: true,
      direct_mcp_requires_cors: true,
      public_mcp_facade: false
    },
    actions: {
      version: 1,
      module: "./runtime/agent-runtime.js",
      agentTools: uniqueCaps
    }
  };

  const tools = [
    {
      name: frontMan,
      role: "front_man",
      function: {
        description: `Public front agent for ${brand}. Coordinates specialist sub-agents and consented peers.`,
        parameters: {
          type: "object",
          properties: {
            request: { type: "string", description: "Visitor request." }
          },
          required: ["request"]
        }
      },
      instructions:
        "You are the front agent for {site_name}. Delegate tasks to your specialist sub-agents and synthesize grounded outputs accurately. {grounding_rules} {privacy_rules}",
      allow: {
        to_downstream: { sly_data: [] },
        from_downstream: { sly_data: [] }
      },
      tools: [
        ...specialistAgents.map((s) => s.agentName),
        ...(peerNetworkUrl ? [peerNetworkUrl] : [])
      ]
    },
    ...specialistAgents.map((s) => ({
      name: s.agentName,
      role: "sub_agent",
      function: {
        description: `Specialist agent executing grounded site action '${s.actionName}'.`,
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Structured query input." }
          }
        }
      },
      instructions: `You are ${s.agentName} for {site_name}. Invoke \`${s.actionName}\` and report grounded facts verbatim. {grounding_rules}`,
      allow: {
        to_downstream: { sly_data: [] },
        from_downstream: { sly_data: [] }
      },
      tools: [s.actionName]
    })),
    ...uniqueCaps.map((capName) => ({
      name: capName,
      kind: "site_action",
      effect: "read",
      function: {
        description: `Grounded browser site action: ${capName.replaceAll("_", " ")}.`,
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Filter or lookup query." }
          }
        }
      }
    }))
  ];

  const network = {
    metadata: {
      name: networkName,
      version: "0.3.0",
      spec_profile: SPEC_PROFILE,
      license: "MIT",
      description: `Portable Neuro SAN-compatible multi-agent network for ${brand} (${siteUrl}).`
    },
    llm_config: {
      model_name: defaultModel,
      temperature: 0.1,
      max_tokens: 1200
    },
    max_steps: 8,
    execution_limits: { ...DEFAULT_EXECUTION_LIMITS },
    commondefs: {
      replacement_strings: {
        site_name: brand,
        grounding_rules:
          "Base every factual claim strictly on local site_action tool outputs or verified peer responses; never invent records.",
        privacy_rules:
          "Private context (sly_data) is deny-by-default across boundaries; never expose visitor API keys."
      }
    },
    tools
  };

  const wellKnown = {
    protocol: "nsdeploy-agent-mcp/v1",
    spec_profile: SPEC_PROFILE,
    manifest: "../agent-manifest.json",
    network: networkName,
    front_man: frontMan,
    available: false,
    reason: "Static open-web bundle; discover full multi-agent network via ../agent-manifest.json."
  };

  const links = {
    version: 1,
    networks: {
      [networkName]: peerNetworkUrl ? { opengrant_counsel: peerNetworkUrl } : {}
    }
  };

  const headersText = [
    "/*",
    "  Access-Control-Allow-Origin: *",
    "  Access-Control-Allow-Methods: GET, HEAD, OPTIONS",
    "  Access-Control-Allow-Headers: Content-Type, Accept",
    "  X-Content-Type-Options: nosniff",
    ""
  ].join("\n");

  const networkFilename = `${networkName}.network.json`;
  return {
    ok: true,
    brand,
    site_url: siteUrl,
    network_name: networkName,
    front_man: frontMan,
    network_filename: networkFilename,
    manifest,
    network,
    wellKnown,
    links,
    headersText,
    files: {
      "agent-manifest.json": JSON.stringify(manifest, null, 2),
      [networkFilename]: JSON.stringify(network, null, 2),
      ".well-known/nsdeploy-agent.json": JSON.stringify(wellKnown, null, 2),
      "links.json": JSON.stringify(links, null, 2),
      "_headers": headersText
    }
  };
}

/**
 * Grounded Tool 1: search_grants
 */
export function searchGrants(catalog, params = {}) {
  const grants = Array.isArray(catalog?.grants) ? catalog.grants : [];
  const {
    query = "",
    category = "",
    min_prize_usd = 0,
    ai_policy = "",
    region = "",
    exclude_student_only = false,
    max_effort_hours = null,
    limit = 8
  } = params || {};

  const tokens = String(query || "")
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((t) => t.length >= 2 && !["find", "grants", "grant", "over", "that", "allow", "with", "for", "and", "the", "from", "show", "list"].includes(t));

  const normCategory = String(category || "").trim().toLowerCase();
  const normRegion = String(region || "").trim().toLowerCase();
  const normAi = String(ai_policy || "").trim().toLowerCase();

  const scored = [];
  for (const g of grants) {
    if (normCategory && g.category.toLowerCase() !== normCategory) continue;
    if (typeof min_prize_usd === "number" && g.prize_usd < min_prize_usd) continue;
    if (exclude_student_only && g.eligibility?.student_only) continue;
    if (typeof max_effort_hours === "number" && g.estimated_effort_hours > max_effort_hours) continue;

    if (normAi) {
      if (normAi === "ai_compatible") {
        if (g.ai_policy === "prohibited") continue;
      } else if (g.ai_policy.toLowerCase() !== normAi) {
        continue;
      }
    }

    if (normRegion) {
      const allowed = (g.eligibility?.regions_allowed || []).map((r) => r.toLowerCase());
      const excluded = (g.eligibility?.regions_excluded || []).map((r) => r.toLowerCase());
      const matchesAllowed = allowed.includes("global") || allowed.some((r) => r.includes(normRegion) || normRegion.includes(r));
      const isExcluded = excluded.some((r) => r.includes(normRegion));
      if (!matchesAllowed || isExcluded) continue;
    }

    const haystack = [
      g.id,
      g.title,
      g.organizer,
      g.category,
      g.summary,
      g.ai_policy,
      g.ai_policy_detail,
      ...(g.tags || [])
    ]
      .join(" ")
      .toLowerCase();

    let matchScore = 1;
    if (tokens.length > 0) {
      let hits = 0;
      for (const tok of tokens) {
        if (haystack.includes(tok)) hits += 1;
      }
      if (hits === 0) continue;
      matchScore = hits;
    }

    scored.push({ grant: g, matchScore });
  }

  scored.sort((a, b) => b.matchScore - a.matchScore || b.grant.prize_usd - a.grant.prize_usd);
  const capped = scored.slice(0, Math.max(1, Math.min(20, Number(limit) || 8))).map(({ grant }) => ({
    id: grant.id,
    title: grant.title,
    organizer: grant.organizer,
    category: grant.category,
    prize_usd: grant.prize_usd,
    deadline_utc: grant.deadline_utc,
    ai_policy: grant.ai_policy,
    student_only: Boolean(grant.eligibility?.student_only),
    regions_allowed: grant.eligibility?.regions_allowed || [],
    estimated_effort_hours: grant.estimated_effort_hours,
    ip_ownership: grant.ip_ownership,
    url: grant.url
  }));

  return {
    ok: true,
    total_matches: scored.length,
    returned: capped.length,
    filters_applied: {
      query: query || null,
      category: normCategory || null,
      min_prize_usd,
      ai_policy: normAi || null,
      region: normRegion || null,
      exclude_student_only: Boolean(exclude_student_only),
      max_effort_hours: max_effort_hours ?? null
    },
    results: capped
  };
}

/**
 * Grounded Tool 2: check_eligibility
 */
export function checkEligibility(catalog, params = {}) {
  const grants = Array.isArray(catalog?.grants) ? catalog.grants : [];
  const grantId = String(params?.grant_id || "").trim().toUpperCase();
  const grant = grants.find((g) => g.id.toUpperCase() === grantId);
  if (!grant) {
    return {
      ok: false,
      reason: `Grant ID '${params?.grant_id || ""}' not found in OpenGrant Mesh catalog.`
    };
  }

  const applicantRegion = String(params?.applicant_region || "Japan").trim();
  const isStudent = Boolean(params?.is_student);
  const usesAi = params?.uses_ai !== undefined ? Boolean(params.uses_ai) : true;
  const aiDisclosureReady = params?.ai_disclosure_ready !== undefined ? Boolean(params.ai_disclosure_ready) : true;
  const hasHumanVoiceDemo = params?.has_human_voice_demo !== undefined ? Boolean(params.has_human_voice_demo) : true;
  const wantsDualSubmission = Boolean(params?.wants_dual_submission);

  const checks = [];
  const blockers = [];
  const conditions = [];

  const allowedLower = (grant.eligibility.regions_allowed || []).map((r) => r.toLowerCase());
  const excludedLower = (grant.eligibility.regions_excluded || []).map((r) => r.toLowerCase());
  const regionLower = applicantRegion.toLowerCase();
  const regionExplicitlyExcluded = excludedLower.some((r) => r === regionLower || r.includes(regionLower));
  const regionAllowed =
    !regionExplicitlyExcluded &&
    (allowedLower.includes("global") ||
      allowedLower.some((r) => r === regionLower || r.includes(regionLower) || regionLower.includes(r)));

  if (!regionAllowed) {
    const msg = `Applicant region '${applicantRegion}' is outside allowed regions (${grant.eligibility.regions_allowed.join(", ")}).`;
    checks.push({ rule: "region", status: "FAIL", detail: msg });
    blockers.push(msg);
  } else {
    checks.push({
      rule: "region",
      status: "PASS",
      detail: `Applicant region '${applicantRegion}' matches allowed scope (${grant.eligibility.regions_allowed.join(", ")}).`
    });
  }

  if (grant.eligibility.student_only && !isStudent) {
    const msg = "Grant is restricted exclusively to currently enrolled university students.";
    checks.push({ rule: "student_only", status: "FAIL", detail: msg });
    blockers.push(msg);
  } else {
    checks.push({
      rule: "student_only",
      status: "PASS",
      detail: grant.eligibility.student_only
        ? "Applicant satisfies student-only enrollment requirement."
        : "Open to independent creators and professionals (not student-only)."
    });
  }

  if (usesAi) {
    if (grant.ai_policy === "prohibited") {
      const msg = `Generative AI is strictly prohibited: ${grant.ai_policy_detail}`;
      checks.push({ rule: "ai_policy", status: "FAIL", detail: msg });
      blockers.push(msg);
    } else if (grant.ai_policy === "allowed_with_disclosure") {
      if (!aiDisclosureReady) {
        const msg = "AI use requires an explicit disclosure statement, which applicant marked as not ready.";
        checks.push({ rule: "ai_policy", status: "FAIL", detail: msg });
        blockers.push(msg);
      } else {
        const cond = `Mandatory AI disclosure: ${grant.ai_policy_detail}`;
        checks.push({ rule: "ai_policy", status: "CONDITION", detail: cond });
        conditions.push(cond);
      }
    } else if (grant.ai_policy === "human_voice_required") {
      if (!hasHumanVoiceDemo) {
        const msg = "Demo video requires creator's own voice (no AI voiceover).";
        checks.push({ rule: "ai_policy", status: "FAIL", detail: msg });
        blockers.push(msg);
      } else {
        const cond = `AI code/routers allowed; demo video must use creator's own voice (${grant.ai_policy_detail}).`;
        checks.push({ rule: "ai_policy", status: "CONDITION", detail: cond });
        conditions.push(cond);
      }
    } else {
      checks.push({ rule: "ai_policy", status: "PASS", detail: `AI tools allowed: ${grant.ai_policy_detail}` });
    }
  } else {
    checks.push({ rule: "ai_policy", status: "PASS", detail: "Applicant is not using generative AI tools." });
  }

  if (wantsDualSubmission && !grant.dual_submission_allowed) {
    const msg = "Simultaneous/dual submission to competing contests is disallowed for this grant.";
    checks.push({ rule: "dual_submission", status: "FAIL", detail: msg });
    blockers.push(msg);
  } else if (!grant.dual_submission_allowed) {
    const cond = "Requires exclusive/original submission (no dual submission to other contests).";
    checks.push({ rule: "dual_submission", status: "CONDITION", detail: cond });
    conditions.push(cond);
  } else {
    checks.push({ rule: "dual_submission", status: "PASS", detail: "Concurrent/dual submission is permitted." });
  }

  const verdict =
    blockers.length > 0 ? "INELIGIBLE" : conditions.length > 0 ? "ELIGIBLE_WITH_CONDITIONS" : "ELIGIBLE";

  return {
    ok: true,
    grant_id: grant.id,
    title: grant.title,
    organizer: grant.organizer,
    deadline_utc: grant.deadline_utc,
    prize_usd: grant.prize_usd,
    ai_policy: grant.ai_policy,
    ip_ownership: grant.ip_ownership,
    verdict,
    blockers,
    conditions,
    checks
  };
}

/**
 * Grounded Tool 3: build_submission_plan
 */
export function buildSubmissionPlan(catalog, params = {}) {
  const grants = Array.isArray(catalog?.grants) ? catalog.grants : [];
  const requestedIds = Array.isArray(params?.grant_ids) ? params.grant_ids : [];
  if (requestedIds.length === 0) {
    return { ok: false, reason: "Provide at least one grant_id in grant_ids." };
  }

  const hourlyRate = Math.max(0, Number(params?.hourly_rate_usd ?? 50));
  const hoursPerWeek = Math.max(1, Number(params?.available_hours_per_week ?? 12));
  const customProbs = params?.custom_win_probabilities || {};

  const missingIds = [];
  const items = [];

  for (const rawId of requestedIds) {
    const normId = String(rawId).trim().toUpperCase();
    const grant = grants.find((g) => g.id.toUpperCase() === normId);
    if (!grant) {
      missingIds.push(rawId);
      continue;
    }
    const prob =
      typeof customProbs[grant.id] === "number"
        ? Math.max(0, Math.min(1, customProbs[grant.id]))
        : grant.baseline_win_probability;

    const grossEv = Number((grant.prize_usd * prob).toFixed(2));
    const effortCost = Number((grant.estimated_effort_hours * hourlyRate).toFixed(2));
    const netEv = Number((grossEv - effortCost - grant.entry_fee_usd).toFixed(2));
    const evPerHour = Number(((grossEv - grant.entry_fee_usd) / grant.estimated_effort_hours).toFixed(2));
    const weeksNeeded = Number((grant.estimated_effort_hours / hoursPerWeek).toFixed(1));

    items.push({
      grant_id: grant.id,
      title: grant.title,
      deadline_utc: grant.deadline_utc,
      prize_usd: grant.prize_usd,
      entry_fee_usd: grant.entry_fee_usd,
      win_probability: prob,
      estimated_effort_hours: grant.estimated_effort_hours,
      weeks_needed: weeksNeeded,
      gross_ev_usd: grossEv,
      effort_cost_usd: effortCost,
      net_ev_usd: netEv,
      gross_ev_per_hour_usd: evPerHour,
      ai_policy: grant.ai_policy,
      ip_ownership: grant.ip_ownership,
      checklist: grant.deliverables.map((step, i) => ({
        step: i + 1,
        item: step,
        status: "pending"
      }))
    });
  }

  if (items.length === 0) {
    return {
      ok: false,
      reason: `None of the requested grant IDs exist in catalog: ${missingIds.join(", ")}`
    };
  }

  items.sort((a, b) => b.net_ev_usd - a.net_ev_usd || b.gross_ev_per_hour_usd - a.gross_ev_per_hour_usd);

  const portfolio = {
    grant_count: items.length,
    total_effort_hours: items.reduce((s, x) => s + x.estimated_effort_hours, 0),
    total_weeks_at_budget: Number(
      (items.reduce((s, x) => s + x.estimated_effort_hours, 0) / hoursPerWeek).toFixed(1)
    ),
    total_gross_ev_usd: Number(items.reduce((s, x) => s + x.gross_ev_usd, 0).toFixed(2)),
    total_effort_cost_usd: Number(items.reduce((s, x) => s + x.effort_cost_usd, 0).toFixed(2)),
    total_entry_fees_usd: Number(items.reduce((s, x) => s + x.entry_fee_usd, 0).toFixed(2)),
    total_net_ev_usd: Number(items.reduce((s, x) => s + x.net_ev_usd, 0).toFixed(2))
  };

  return {
    ok: true,
    assumptions: {
      hourly_rate_usd: hourlyRate,
      available_hours_per_week: hoursPerWeek
    },
    missing_ids: missingIds,
    portfolio,
    ranked_plans: items
  };
}

/**
 * Grounded Tool 4: inspect_peer_policy
 */
export function inspectPeerPolicy(manifest, params = {}, siteOrigin = "https://opengrant-mesh.local") {
  const result = evaluatePeerPolicy(params?.target_url, manifest, siteOrigin);
  return {
    ok: true,
    ...result,
    policy_summary: {
      mode: manifest?.peer_policy?.mode || "closed",
      allowed_peers: manifest?.allowed_peers || [],
      deny_origins: manifest?.peer_policy?.deny_origins || [],
      require_visitor_consent: manifest?.peer_policy?.require_visitor_consent !== false
    }
  };
}

/**
 * Portable Multi-Agent Browser & Node Runtime
 */
export class OpenGrantRuntime {
  constructor({
    manifest,
    network,
    catalog,
    siteOrigin = "https://opengrant-mesh.local",
    loadJson = null,
    fetchImpl = globalThis.fetch?.bind(globalThis),
    llmConfig = null,
    onTrace = null,
    onPeerConsent = null
  }) {
    const manifestValidation = validateManifest(manifest);
    if (!manifestValidation.valid) {
      throw new Error(`Invalid agent-manifest.json: ${manifestValidation.errors.join("; ")}`);
    }
    const primaryNetMeta = manifest.networks[0];
    const networkValidation = validateNetwork(network, primaryNetMeta);
    if (!networkValidation.valid) {
      throw new Error(`Invalid network definition: ${networkValidation.errors.join("; ")}`);
    }

    this.manifest = manifest;
    this.primaryNetworkMeta = primaryNetMeta;
    this.network = resolveCommondefs(network);
    this.catalog = catalog;
    this.siteOrigin = siteOrigin;
    this.fetchImpl = fetchImpl;
    this.loadJson =
      loadJson ||
      (async (url) => {
        const res = await this.fetchImpl(url, { credentials: "omit" });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} fetching ${url}`);
        }
        return res.json();
      });

    this.llmConfig = {
      mode: "sandbox",
      baseUrl: manifest.llm_router?.byok_router || manifest.llm_router?.base_url || "https://api.otari.ai/api/v1",
      model: this.network.llm_config?.model_name || "meta-llama/llama-3.3-70b-instruct",
      apiKey: "",
      ...(llmConfig || {})
    };

    this.limits = {
      ...DEFAULT_EXECUTION_LIMITS,
      ...(this.network.execution_limits || {})
    };
    this.maxSteps = this.network.max_steps || 10;
    this.onTrace = typeof onTrace === "function" ? onTrace : () => {};
    this.onPeerConsent = typeof onPeerConsent === "function" ? onPeerConsent : null;
    this.sessionConsentedOrigins = new Set();
  }

  static async createFromLoader({
    loadJson,
    siteOrigin = "https://opengrant-mesh.local",
    manifestPath = "./agent-manifest.json",
    catalogPath = "./data/grants-catalog.json",
    fetchImpl,
    llmConfig,
    onTrace,
    onPeerConsent
  }) {
    const manifest = await loadJson(manifestPath);
    const mv = validateManifest(manifest);
    if (!mv.valid) {
      throw new Error(`Manifest validation failed: ${mv.errors.join("; ")}`);
    }
    const network = await loadJson(manifest.networks[0].hocon);
    const catalog = await loadJson(catalogPath);
    return new OpenGrantRuntime({
      manifest,
      network,
      catalog,
      siteOrigin,
      loadJson,
      fetchImpl,
      llmConfig,
      onTrace,
      onPeerConsent
    });
  }

  setLlmConfig(partial) {
    this.llmConfig = { ...this.llmConfig, ...partial };
  }

  clearCredentials() {
    this.llmConfig.apiKey = "";
    this.llmConfig.mode = "sandbox";
  }

  clearSessionConsent() {
    this.sessionConsentedOrigins.clear();
  }

  _emit(runState, event) {
    const sanitized = {
      ts: new Date().toISOString(),
      ...event
    };
    runState.trace.push(sanitized);
    this.onTrace(sanitized);
  }

  executeLocalTool(toolName, args = {}, runState = null) {
    let result;
    if (toolName === "search_grants") {
      result = searchGrants(this.catalog, args);
    } else if (toolName === "check_eligibility") {
      result = checkEligibility(this.catalog, args);
    } else if (toolName === "build_submission_plan") {
      result = buildSubmissionPlan(this.catalog, args);
    } else if (toolName === "inspect_peer_policy") {
      result = inspectPeerPolicy(this.manifest, args, this.siteOrigin);
    } else {
      return { ok: false, reason: `Unknown local tool '${toolName}'.` };
    }

    if (runState) {
      this._emit(runState, {
        type: "tool_result",
        tool: toolName,
        args,
        ok: result.ok,
        summary:
          toolName === "search_grants"
            ? `${result.returned}/${result.total_matches} catalog matches`
            : toolName === "check_eligibility"
              ? `${result.grant_id}: ${result.verdict || "error"}`
              : toolName === "build_submission_plan"
                ? result.ok
                  ? `Net EV ${formatUsd(result.portfolio.total_net_ev_usd)} across ${result.portfolio.grant_count} grants`
                  : result.reason
                : `${result.decision} (${result.origin || "invalid"})`
      });
    }
    return result;
  }

  /**
   * Load and run a peer agent network locally in the caller runtime following MVP 0.3 Section 3.2.
   */
  async invokePeerNetwork({
    targetUrl,
    fallbackUrl = null,
    request,
    purpose = "Consult peer agent network",
    slyData = {},
    allowedSlyKeys = [],
    depth = 1,
    activeStack = new Set(["opengrant_mesh"]),
    runState = null
  }) {
    const state = runState || {
      trace: [],
      remoteCalls: 0,
      agentInvocations: 1,
      startedAt: Date.now()
    };

    if (depth > this.limits.max_depth) {
      return {
        status: "failed",
        reason: `Execution limit exceeded: composition depth ${depth} exceeds max_depth ${this.limits.max_depth}.`
      };
    }
    if (state.remoteCalls >= this.limits.max_remote_calls) {
      return {
        status: "failed",
        reason: `Execution limit exceeded: remote call budget (${this.limits.max_remote_calls}) reached.`
      };
    }

    const policyEval = evaluatePeerPolicy(targetUrl, this.manifest, this.siteOrigin);
    this._emit(state, {
      type: "policy_check",
      target_url: targetUrl,
      decision: policyEval.decision,
      allowed: policyEval.allowed,
      reason: policyEval.reason
    });

    if (!policyEval.allowed) {
      return {
        status: "blocked",
        decision: policyEval.decision,
        origin: policyEval.origin,
        reason: policyEval.reason
      };
    }

    if (activeStack.has(policyEval.target_url) || activeStack.has(policyEval.network_name)) {
      return {
        status: "failed",
        reason: `Composition cycle prevented for peer network '${policyEval.target_url}'.`
      };
    }

    const { forwarded, redactedKeys } = filterPrivateContext(slyData, allowedSlyKeys);

    const consentPayload = {
      origin: policyEval.origin,
      targetUrl: policyEval.target_url,
      manifestUrl: policyEval.manifest_url,
      networkName: policyEval.network_name,
      purpose,
      requestPreview: String(request || "").slice(0, 140),
      forwardedSlyKeys: Object.keys(forwarded),
      redactedSlyKeys: redactedKeys,
      apiKeySharedWithPeer: false
    };

    let approved = false;
    if (this.sessionConsentedOrigins.has(policyEval.origin) && !policyEval.require_visitor_consent) {
      approved = true;
    } else if (this.onPeerConsent) {
      const decision = await this.onPeerConsent(consentPayload);
      approved = Boolean(decision === true || decision?.approved === true);
      if (approved && decision?.rememberOrigin) {
        this.sessionConsentedOrigins.add(policyEval.origin);
      }
    } else {
      approved = false;
    }

    this._emit(state, {
      type: "peer_consent",
      origin: policyEval.origin,
      network: policyEval.network_name,
      approved,
      forwarded_sly_keys: Object.keys(forwarded),
      redacted_sly_keys: redactedKeys
    });

    if (!approved) {
      return {
        status: "cancelled",
        origin: policyEval.origin,
        network: policyEval.network_name,
        reason: "The user declined contact with the peer agent origin."
      };
    }

    state.remoteCalls += 1;
    let peerManifest;
    try {
      peerManifest = await this.loadJson(policyEval.manifest_url, {
        isPeerFetch: true,
        credentials: "omit",
        headers: {}
      });
    } catch (err) {
      if (fallbackUrl) {
        this._emit(state, {
          type: "peer_fallback",
          failed_url: policyEval.manifest_url,
          fallback_url: fallbackUrl,
          reason: err.message
        });
        return this.invokePeerNetwork({
          targetUrl: fallbackUrl,
          fallbackUrl: null,
          request,
          purpose: `${purpose} (offline local fallback)`,
          slyData,
          allowedSlyKeys,
          depth,
          activeStack,
          runState: state
        });
      }
      return {
        status: "failed",
        origin: policyEval.origin,
        reason: `Failed to fetch peer manifest at ${policyEval.manifest_url}: ${err.message}`
      };
    }

    const peerManifestCheck = validateManifest(peerManifest);
    if (!peerManifestCheck.valid) {
      return {
        status: "failed",
        origin: policyEval.origin,
        reason: `Peer manifest failed validation: ${peerManifestCheck.errors.join("; ")}`
      };
    }

    const matchedNet = peerManifest.networks.find((n) => n.name === policyEval.network_name);
    if (!matchedNet) {
      return {
        status: "failed",
        origin: policyEval.origin,
        reason: `Peer manifest at ${policyEval.manifest_url} does not publish exact network '${policyEval.network_name}'.`
      };
    }

    const peerNetworkUrl = new URL(matchedNet.hocon, policyEval.site_base_url).href;
    let peerNetwork;
    try {
      peerNetwork = await this.loadJson(peerNetworkUrl, {
        isPeerFetch: true,
        credentials: "omit",
        headers: {}
      });
    } catch (err) {
      return {
        status: "failed",
        origin: policyEval.origin,
        reason: `Failed to fetch peer network definition at ${peerNetworkUrl}: ${err.message}`
      };
    }

    const peerNetCheck = validateNetwork(peerNetwork, matchedNet);
    if (!peerNetCheck.valid) {
      return {
        status: "failed",
        origin: policyEval.origin,
        reason: `Peer network definition failed validation: ${peerNetCheck.errors.join("; ")}`
      };
    }

    const resolvedPeerNetwork = resolveCommondefs(peerNetwork);
    const peerFrontAgent = resolvedPeerNetwork.tools.find((t) => t.name === matchedNet.front_man);

    state.agentInvocations += 1;
    const callerRouterBefore = this.llmConfig.baseUrl;
    const answer = this._runLocalPeerFrontAgent(peerFrontAgent, request, forwarded, resolvedPeerNetwork, peerManifest);

    this._emit(state, {
      type: "peer_result",
      peer_brand: peerManifest.brand,
      peer_network: matchedNet.name,
      peer_front_man: matchedNet.front_man,
      manifest_url: policyEval.manifest_url,
      caller_router_preserved: this.llmConfig.baseUrl === callerRouterBefore,
      api_key_shared_with_peer: false,
      forwarded_sly_keys: Object.keys(forwarded),
      redacted_sly_keys: redactedKeys
    });

    return {
      status: "succeeded",
      peer_brand: peerManifest.brand,
      peer_network: matchedNet.name,
      peer_front_man: matchedNet.front_man,
      origin: policyEval.origin,
      manifest_url: policyEval.manifest_url,
      caller_router_preserved: this.llmConfig.baseUrl === callerRouterBefore,
      api_key_shared_with_peer: false,
      forwarded_sly_keys: Object.keys(forwarded),
      redacted_sly_keys: redactedKeys,
      answer
    };
  }

  _runLocalPeerFrontAgent(peerFrontAgent, request, forwardedSlyData, resolvedPeerNetwork = null, peerManifest = null) {
    const text = String(request || "");
    const idMatches = text.match(/OG-\d{3}/gi) || [];
    const referencedGrants = [...new Set(idMatches.map((x) => x.toUpperCase()))]
      .map((id) => this.catalog.grants.find((g) => g.id === id))
      .filter(Boolean);

    const subAgents = (resolvedPeerNetwork?.tools || [])
      .filter((t) => t.role === "sub_agent")
      .map((t) => t.name);

    const lines = [];
    const headerBrand = peerManifest?.brand ? `${peerManifest.brand} · ` : "";
    lines.push(`[Peer Agent: ${headerBrand}${peerFrontAgent.name}] IP, Licensing & AI-Disclosure Counsel`);
    if (subAgents.length > 0) {
      lines.push(`- **Loaded Peer Specialist Graph**: \`${[peerFrontAgent.name, ...subAgents].join(" → ")}\``);
    }

    if (referencedGrants.length > 0) {
      for (const g of referencedGrants) {
        const ipNote =
          g.ip_ownership === "creator_retains"
            ? "Creator retains 100% copyright/IP ownership (MIT / Apache-2.0 / ARR compatible; organizer gets showcase display license only)."
            : g.ip_ownership === "open_source_required"
              ? "Requires OSI-approved open-source release (MIT/Apache-2.0/MPL-2.0); verify all dependencies are license-compatible."
              : "Organizer takes a non-exclusive publication license; creator keeps underlying book/adaptation rights.";
        const dualNote = g.dual_submission_allowed
          ? "Dual submission permitted alongside other grants with milestone demarcation."
          : "Exclusive entry required — do not submit identical artifact to another active competition simultaneously.";
        const disclosureDraft =
          g.ai_policy === "human_voice_required"
            ? "Draft Attestation: 'AI coding & BYOK router tools were used; the <2-minute walkthrough video is narrated 100% in the creator's natural human voice.'"
            : g.ai_policy === "prohibited"
              ? "WARNING: Strict Zero-AI rule — do not submit AI-assisted work."
              : "Draft Attestation: 'AI tools assisted ideation and verification; all final deliverables and claims are author-verified.'";
        lines.push(`- **${g.id} (${g.title})**:`);
        lines.push(`  • IP model (\`${g.ip_ownership}\`): ${ipNote}`);
        lines.push(`  • Dual submission: ${dualNote}`);
        lines.push(`  • AI clause (\`${g.ai_policy}\`): ${g.ai_policy_detail}`);
        lines.push(`  • ${disclosureDraft}`);
      }
    } else {
      lines.push("- creator_retains: Full creator ownership; confirm promotional screenshot/demo showcase license terms.");
      lines.push("- open_source_required: Publish under MIT or Apache-2.0 with clean third-party attribution.");
      lines.push("- non_exclusive_license: Organizer may publish anthology/showcase copies while creator retains core IP.");
    }

    const fwdCount = Object.keys(forwardedSlyData || {}).length;
    lines.push(
      `Private context received: ${fwdCount} field(s). Informational compliance note grounded in public grant metadata; verify binding terms on the organizer's official rules page.`
    );
    return lines.join("\n");
  }

  /**
   * Main entry point for executing a visitor query across the multi-agent graph.
   */
  async runQuery(query, options = {}) {
    const activeMode =
      options.mode ||
      (this.llmConfig.mode === "byok" && this.llmConfig.apiKey?.trim() ? "byok" : "sandbox");

    const runState = {
      mode: activeMode,
      router: activeMode === "byok" ? this.llmConfig.baseUrl : "deterministic-local-sandbox",
      model: activeMode === "byok" ? this.llmConfig.model : "grounded-rule-engine/v0.3",
      steps: 0,
      agentInvocations: 1,
      remoteCalls: 0,
      startedAt: Date.now(),
      trace: []
    };

    this._emit(runState, {
      type: "front_agent_start",
      agent: this.primaryNetworkMeta.front_man,
      mode: activeMode,
      router: runState.router,
      query
    });

    if (activeMode === "byok") {
      return this._runByokLoop(query, options, runState);
    }
    return this._runDeterministicSandbox(query, options, runState);
  }

  /**
   * Live BYOK / Mozilla Otari OpenAI-compatible multi-step tool-calling loop.
   */
  async _runByokLoop(query, options, runState) {
    if (!this.llmConfig.apiKey || !this.llmConfig.apiKey.trim()) {
      return {
        ok: false,
        mode: "byok",
        answer: "BYOK mode is selected, but no API key is configured. Enter your Otari or OpenAI-compatible API key in Inference Settings, or switch to Deterministic Sandbox mode.",
        trace: runState.trace,
        budget: this._budgetSnapshot(runState)
      };
    }

    const frontAgent = this.network.tools.find((t) => t.name === this.primaryNetworkMeta.front_man);
    const applicantProfile = options.applicantProfile || {};
    const systemPrompt = `${frontAgent.instructions}\n\nActive visitor profile context (optional defaults for tool calls): ${JSON.stringify(applicantProfile)}`;

    const toolSchemas = this.network.tools
      .filter((t) => t.kind === "site_action")
      .map((t) => ({
        type: "function",
        function: {
          name: t.name,
          description: t.function.description,
          parameters: t.function.parameters
        }
      }));

    toolSchemas.push({
      type: "function",
      function: {
        name: "invoke_peer_agent",
        description: `Invoke an approved peer agentic website (such as ${DEFAULT_LIVE_COUNSEL_PEER_URL} or ${DEFAULT_LOCAL_FALLBACK_PEER_URL}) after explicit visitor consent.`,
        parameters: {
          type: "object",
          properties: {
            target_url: { type: "string", description: "Peer network URL or declared relative peer path." },
            request: { type: "string", description: "Concise request under 140 chars with zero PII." },
            purpose: { type: "string", description: "Human-readable purpose shown on the consent card." }
          },
          required: ["target_url", "request"]
        }
      }
    });

    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: query }
    ];

    const endpoint = `${this.llmConfig.baseUrl.replace(/\/+$/, "")}/chat/completions`;

    while (runState.steps < this.maxSteps) {
      runState.steps += 1;
      if (Date.now() - runState.startedAt > this.limits.max_elapsed_ms) {
        return {
          ok: false,
          mode: "byok",
          answer: `Execution stopped: elapsed time exceeded limit (${this.limits.max_elapsed_ms} ms).`,
          trace: runState.trace,
          budget: this._budgetSnapshot(runState)
        };
      }

      let payload;
      try {
        const response = await this.fetchImpl(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.llmConfig.apiKey}`
          },
          body: JSON.stringify({
            model: this.llmConfig.model,
            temperature: this.network.llm_config?.temperature ?? 0.1,
            max_tokens: this.network.llm_config?.max_tokens ?? 1400,
            messages,
            tools: toolSchemas,
            tool_choice: "auto"
          })
        });

        if (!response.ok) {
          const errText = await response.text().catch(() => "");
          throw new Error(`Router returned HTTP ${response.status}: ${errText.slice(0, 200)}`);
        }
        payload = await response.json();
      } catch (err) {
        this._emit(runState, { type: "error", detail: err.message });
        return {
          ok: false,
          mode: "byok",
          answer: `Inference request to ${this.llmConfig.baseUrl} failed: ${err.message}. Check CORS/API key settings or switch to Deterministic Sandbox mode.`,
          trace: runState.trace,
          budget: this._budgetSnapshot(runState)
        };
      }

      const choice = payload?.choices?.[0]?.message;
      if (!choice) {
        return {
          ok: false,
          mode: "byok",
          answer: "Inference router returned an empty completion.",
          trace: runState.trace,
          budget: this._budgetSnapshot(runState)
        };
      }

      messages.push(choice);

      if (!Array.isArray(choice.tool_calls) || choice.tool_calls.length === 0) {
        this._emit(runState, { type: "final_answer", agent: this.primaryNetworkMeta.front_man });
        return {
          ok: true,
          mode: "byok",
          answer: choice.content || "",
          trace: runState.trace,
          budget: this._budgetSnapshot(runState)
        };
      }

      for (const tc of choice.tool_calls) {
        const fnName = tc.function?.name;
        let args = {};
        try {
          args = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          args = {};
        }

        let toolOut;
        if (fnName === "invoke_peer_agent") {
          toolOut = await this.invokePeerNetwork({
            targetUrl: args.target_url,
            fallbackUrl:
              args.target_url === DEFAULT_LIVE_COUNSEL_PEER_URL ? DEFAULT_LOCAL_FALLBACK_PEER_URL : null,
            request: args.request,
            purpose: args.purpose || "Consult peer agent network",
            slyData: options.slyData || {},
            allowedSlyKeys: [],
            depth: 1,
            runState
          });
        } else {
          const subAgent =
            fnName === "search_grants"
              ? "discovery_scout"
              : fnName === "build_submission_plan"
                ? "ev_planner"
                : "compliance_auditor";
          runState.agentInvocations += 1;
          this._emit(runState, {
            type: "agent_delegation",
            from: this.primaryNetworkMeta.front_man,
            to: subAgent,
            tool: fnName
          });
          toolOut = this.executeLocalTool(fnName, args, runState);
        }

        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          name: fnName,
          content: JSON.stringify(toolOut)
        });
      }
    }

    return {
      ok: false,
      mode: "byok",
      answer: `Execution halted after reaching max_steps (${this.maxSteps}).`,
      trace: runState.trace,
      budget: this._budgetSnapshot(runState)
    };
  }

  /**
   * Deterministic offline sandbox mode: traverses the exact multi-agent graph
   * and executes real grounded tools over grants-catalog.json with zero hallucinations.
   */
  async _runDeterministicSandbox(query, options, runState) {
    const q = String(query || "").trim();
    const qLower = q.toLowerCase();
    const profile = {
      applicant_region: "Japan",
      is_student: false,
      uses_ai: true,
      ai_disclosure_ready: true,
      has_human_voice_demo: true,
      wants_dual_submission: false,
      hourly_rate_usd: 50,
      available_hours_per_week: 12,
      ...(options.applicantProfile || {})
    };

    const explicitIds = [...new Set((q.match(/OG-\d{3}/gi) || []).map((id) => id.toUpperCase()))];
    for (const g of this.catalog.grants) {
      if (qLower.includes(g.title.toLowerCase()) && !explicitIds.includes(g.id)) {
        explicitIds.push(g.id);
      }
    }

    const urlMatch = q.match(/(https?:\/\/[^\s,)]+|\.\/peers\/[^\s,)]+)/i);

    const sections = [];
    const toolArtifacts = {};

    // Route 1: Peer policy inspection
    if (
      urlMatch &&
      (qLower.includes("policy") ||
        qLower.includes("block") ||
        qLower.includes("inspect") ||
        qLower.includes("untrusted") ||
        qLower.includes("deny"))
    ) {
      runState.steps += 1;
      runState.agentInvocations += 1;
      this._emit(runState, {
        type: "agent_delegation",
        from: "grant_concierge",
        to: "compliance_auditor",
        tool: "inspect_peer_policy"
      });
      const res = this.executeLocalTool("inspect_peer_policy", { target_url: urlMatch[1] }, runState);
      toolArtifacts.peer_policy = res;
      sections.push(
        `### Peer Policy Audit (${res.decision})\n` +
          `- **Target URL**: \`${res.target_url}\`\n` +
          `- **Origin**: \`${res.origin || "invalid"}\`\n` +
          `- **Policy Mode**: \`${res.policy_summary.mode}\` | **Visitor Consent Required**: \`${res.require_visitor_consent}\`\n` +
          `- **Private Context (sly_data)**: \`${res.private_context_default}\` (deny-by-default)\n` +
          `- **Decision Reason**: ${res.reason}`
      );
    }

    // Route 2: Cross-Site Peer Legal & IP Counsel Invocation (Live OpenGrant Counsel + Offline Fallback)
    if (
      (qLower.includes("peer") || qLower.includes("opengrant counsel") || qLower.includes("counsel")) &&
      (qLower.includes("legal") ||
        qLower.includes("ip ") ||
        qLower.includes("ip,") ||
        qLower.includes("dual-submission") ||
        qLower.includes("disclosure") ||
        qLower.includes("clause") ||
        qLower.includes("consult"))
    ) {
      runState.steps += 1;
      const counselImport = (this.manifest?.linking?.imports || []).find((i) => i.alias === "opengrant_counsel");
      const defaultPrimaryPeer = counselImport?.default_url || DEFAULT_LIVE_COUNSEL_PEER_URL;
      const defaultFallbackPeer = counselImport?.fallback_url || DEFAULT_LOCAL_FALLBACK_PEER_URL;

      const peerUrl = urlMatch ? urlMatch[1] : defaultPrimaryPeer;
      const fallbackUrl = urlMatch ? null : defaultFallbackPeer;
      const idsForPeer = explicitIds.length > 0 ? explicitIds : ["OG-001"];
      const peerPrompt = `Review IP ownership, AI disclosure attestation, and dual-submission clauses for ${idsForPeer.join(", ")}.`;
      const peerRes = await this.invokePeerNetwork({
        targetUrl: peerUrl,
        fallbackUrl,
        request: peerPrompt,
        purpose: "Consult live OpenGrant Counsel peer website on IP retention, AI disclosure, and dual-submission clauses",
        slyData: options.slyData || { session_note: "private-local-only", visitor_email: "hidden@local" },
        allowedSlyKeys: [],
        depth: 1,
        runState
      });
      toolArtifacts.peer_invocation = peerRes;
      if (peerRes.status === "succeeded") {
        sections.push(
          `### Consented Peer Agent Response (${peerRes.peer_brand})\n` +
            `- **Peer Manifest Verified**: \`${peerRes.manifest_url}\` (\`front_man: ${peerRes.peer_front_man}\`)\n\n` +
            `${peerRes.answer}\n\n` +
            `- **Runtime Boundary**: Caller router preserved (\`${peerRes.caller_router_preserved}\`), BYOK key shared with peer (\`${peerRes.api_key_shared_with_peer}\`), private \`sly_data\` redacted (${peerRes.redacted_sly_keys.length} field(s) stripped).`
        );
      } else {
        sections.push(
          `### Peer Agent Contact Halted (${peerRes.status})\n` +
            `- **Reason**: ${peerRes.reason}`
        );
      }
    }

    // Route 3: Eligibility audit
    if (
      qLower.includes("eligib") ||
      qLower.includes("qualif") ||
      qLower.includes("check ") ||
      qLower.includes("disqualif") ||
      qLower.includes("can i apply")
    ) {
      const targetIds = explicitIds.length > 0 ? explicitIds : ["OG-001", "OG-007"];
      const regionMatch = q.match(/\bfrom\s+([A-Za-z][A-Za-z\s-]{1,20}?)(?:\s+using|\s+for|\s+with|[,.?]|$)/i);
      const region = regionMatch ? regionMatch[1].trim() : profile.applicant_region;
      const checksOut = [];

      for (const id of targetIds) {
        runState.steps += 1;
        runState.agentInvocations += 1;
        this._emit(runState, {
          type: "agent_delegation",
          from: "grant_concierge",
          to: "compliance_auditor",
          tool: "check_eligibility"
        });
        const res = this.executeLocalTool(
          "check_eligibility",
          {
            grant_id: id,
            applicant_region: region,
            is_student: qLower.includes("student") && !qLower.includes("not a student") ? true : profile.is_student,
            uses_ai: qLower.includes("no ai") || qLower.includes("without ai") ? false : profile.uses_ai,
            ai_disclosure_ready: profile.ai_disclosure_ready,
            has_human_voice_demo: profile.has_human_voice_demo,
            wants_dual_submission: qLower.includes("dual submission") ? true : profile.wants_dual_submission
          },
          runState
        );
        checksOut.push(res);
      }
      toolArtifacts.eligibility = checksOut;

      const lines = ["### Eligibility & AI-Policy Audit"];
      for (const r of checksOut) {
        if (!r.ok) {
          lines.push(`- **Error**: ${r.reason}`);
          continue;
        }
        lines.push(`- **${r.grant_id} — ${r.title}** ($${r.prize_usd.toLocaleString()} | Deadline: ${r.deadline_utc.slice(0, 10)}) → **${r.verdict}**`);
        for (const b of r.blockers) lines.push(`  - Blocker: ${b}`);
        for (const c of r.conditions) lines.push(`  - Condition: ${c}`);
        if (r.blockers.length === 0 && r.conditions.length === 0) {
          lines.push("  - All checked eligibility, regional, AI-policy, and submission rules passed.");
        }
      }
      sections.push(lines.join("\n"));
    }

    // Route 4: Expected-value & submission checklist plan
    if (
      qLower.includes("plan") ||
      qLower.includes("expected value") ||
      qLower.includes("expected-value") ||
      qLower.includes("ev") ||
      qLower.includes("checklist") ||
      qLower.includes("hourly") ||
      qLower.includes("/hour")
    ) {
      const rateMatch = q.match(/\$(\d+(?:\.\d+)?)\s*(?:\/\s*h|per\s+hour|hourly)/i);
      const hourlyRate = rateMatch ? Number(rateMatch[1]) : profile.hourly_rate_usd;
      const planIds = explicitIds.length > 0 ? explicitIds : ["OG-001", "OG-003", "OG-005"];

      runState.steps += 1;
      runState.agentInvocations += 1;
      this._emit(runState, {
        type: "agent_delegation",
        from: "grant_concierge",
        to: "ev_planner",
        tool: "build_submission_plan"
      });
      const plan = this.executeLocalTool(
        "build_submission_plan",
        {
          grant_ids: planIds,
          hourly_rate_usd: hourlyRate,
          available_hours_per_week: profile.available_hours_per_week
        },
        runState
      );
      toolArtifacts.submission_plan = plan;

      if (plan.ok) {
        const lines = [
          `### Expected-Value Portfolio Plan (at $${plan.assumptions.hourly_rate_usd}/hr, ${plan.assumptions.available_hours_per_week} hrs/wk)`,
          `| Grant | Prize | Win Prob | Effort | Gross EV | Net EV | EV / Hr | Deadline |`,
          `| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |`
        ];
        for (const p of plan.ranked_plans) {
          lines.push(
            `| ${p.grant_id} ${p.title} | ${formatUsd(p.prize_usd)} | ${(p.win_probability * 100).toFixed(0)}% | ${p.estimated_effort_hours}h | ${formatUsd(p.gross_ev_usd)} | ${formatUsd(p.net_ev_usd)} | ${formatUsd(p.gross_ev_per_hour_usd)}/h | ${p.deadline_utc.slice(0, 10)} |`
          );
        }
        lines.push(
          `\n**Portfolio Totals**: ${plan.portfolio.total_effort_hours} hours (${plan.portfolio.total_weeks_at_budget} weeks) | Gross EV ${formatUsd(plan.portfolio.total_gross_ev_usd)} | Net EV ${formatUsd(plan.portfolio.total_net_ev_usd)}`
        );
        lines.push("\n**Grounded Deliverable Checklists**:");
        for (const p of plan.ranked_plans) {
          lines.push(`- **${p.grant_id} (${p.title})**: ${p.checklist.map((c) => `${c.step}. ${c.item}`).join(" · ")}`);
        }
        sections.push(lines.join("\n"));
      } else {
        sections.push(`### Submission Plan Error\n- ${plan.reason}`);
      }
    }

    // Route 5: Default / Discovery search
    if (
      sections.length === 0 ||
      qLower.includes("find") ||
      qLower.includes("search") ||
      qLower.includes("discover") ||
      qLower.includes("list") ||
      qLower.includes("show")
    ) {
      const prizeMatch = q.match(/(?:over|above|>=|at least|min)\s*\$?([\d,]+)/i);
      const minPrize = prizeMatch ? Number(prizeMatch[1].replaceAll(",", "")) : 0;

      let category = "";
      if (qLower.includes("translation")) category = "translation";
      else if (qLower.includes("civic")) category = "civic-tech";
      else if (qLower.includes("research") || qLower.includes("science")) category = "research";
      else if (qLower.includes("essay") || qLower.includes("writing") || qLower.includes("fiction")) category = "writing";

      let aiPolicy = "";
      if (qLower.includes("disclosed ai") || qLower.includes("ai tools") || qLower.includes("allow ai") || qLower.includes("ai-friendly")) {
        aiPolicy = "ai_compatible";
      } else if (qLower.includes("prohibited") || qLower.includes("no ai")) {
        aiPolicy = "prohibited";
      }

      let searchQuery = "";
      if (!category) {
        if (qLower.includes("open-source") || qLower.includes("open source") || qLower.includes("ai")) {
          searchQuery = "open-source ai agentic browser";
        } else {
          searchQuery = q;
        }
      }

      const regionFilter = qLower.includes("global")
        ? "Global"
        : qLower.includes("japan")
          ? "Japan"
          : qLower.includes("eu")
            ? "EU"
            : "";

      runState.steps += 1;
      runState.agentInvocations += 1;
      this._emit(runState, {
        type: "agent_delegation",
        from: "grant_concierge",
        to: "discovery_scout",
        tool: "search_grants"
      });
      const found = this.executeLocalTool(
        "search_grants",
        {
          query: searchQuery,
          category,
          min_prize_usd: minPrize,
          ai_policy: aiPolicy,
          region: regionFilter,
          exclude_student_only: !profile.is_student,
          limit: 6
        },
        runState
      );
      toolArtifacts.search = found;

      const lines = [`### Grounded Grant Discovery (${found.returned} of ${found.total_matches} matches)`];
      if (found.results.length === 0) {
        lines.push("No catalog entries matched those exact filters. Try lowering the minimum award or broadening the category.");
      } else {
        lines.push("| ID | Title | Prize | Deadline | AI Policy | Effort |");
        lines.push("| --- | --- | ---: | --- | --- | ---: |");
        for (const r of found.results) {
          lines.push(
            `| ${r.id} | ${r.title} | $${r.prize_usd.toLocaleString()} | ${r.deadline_utc.slice(0, 10)} | \`${r.ai_policy}\` | ${r.estimated_effort_hours}h |`
          );
        }
      }
      sections.push(lines.join("\n"));
    }

    this._emit(runState, {
      type: "final_answer",
      agent: this.primaryNetworkMeta.front_man,
      steps: runState.steps
    });

    return {
      ok: true,
      mode: "sandbox",
      answer: sections.join("\n\n"),
      artifacts: toolArtifacts,
      trace: runState.trace,
      budget: this._budgetSnapshot(runState)
    };
  }

  _budgetSnapshot(runState) {
    return {
      steps: runState.steps,
      max_steps: this.maxSteps,
      agent_invocations: runState.agentInvocations,
      max_agent_invocations: this.limits.max_agent_invocations,
      remote_calls: runState.remoteCalls,
      max_remote_calls: this.limits.max_remote_calls,
      elapsed_ms: Date.now() - runState.startedAt,
      max_elapsed_ms: this.limits.max_elapsed_ms
    };
  }
}
