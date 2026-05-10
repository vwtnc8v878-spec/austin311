const els = {
  refresh: document.querySelector("#refresh"),
  analyze: document.querySelector("#analyze"),
  focus: document.querySelector("#focus"),
  total: document.querySelector("#total"),
  duplicateRate: document.querySelector("#duplicate-rate"),
  openRate: document.querySelector("#open-rate"),
  phoneShare: document.querySelector("#phone-share"),
  dataMode: document.querySelector("#data-mode"),
  aiMode: document.querySelector("#ai-mode"),
  headline: document.querySelector("#headline"),
  findings: document.querySelector("#findings"),
  publicIssue: document.querySelector("#public-issue"),
  publicLocation: document.querySelector("#public-location"),
  generatePublicResponse: document.querySelector("#generate-public-response"),
  copyPublicResponse: document.querySelector("#copy-public-response"),
  publicDecision: document.querySelector("#public-decision"),
  publicAiStatus: document.querySelector("#public-ai-status"),
  publicHeadline: document.querySelector("#public-headline"),
  residentUpdate: document.querySelector("#resident-update"),
  hotlineScript: document.querySelector("#hotline-script"),
  publicPost: document.querySelector("#public-post"),
  cityBrief: document.querySelector("#city-brief"),
  publicNextSteps: document.querySelector("#public-next-steps"),
  publicConfidence: document.querySelector("#public-confidence"),
  publicMatches: document.querySelector("#public-matches"),
  agentTrace: document.querySelector("#agent-trace"),
  anomalies: document.querySelector("#anomalies"),
  repeatLocations: document.querySelector("#repeat-locations"),
  topTypes: document.querySelector("#top-types"),
  statuses: document.querySelector("#statuses"),
  methods: document.querySelector("#methods"),
  districts: document.querySelector("#districts"),
  openByType: document.querySelector("#open-by-type"),
  recent: document.querySelector("#recent"),
  multiAgent: document.querySelector("#multi-agent"),
  businessModel: document.querySelector("#business-model"),
  copyBrief: document.querySelector("#copy-brief"),
};

let dashboard = null;
let latestBrief = null;
let latestPublicResponse = null;
let publicBootstrapped = false;

function number(value) {
  return Number(value || 0);
}

function formatNumber(value) {
  return number(value).toLocaleString();
}

function li(text) {
  const item = document.createElement("li");
  item.textContent = text;
  return item;
}

function setPill(el, text, tone = "") {
  if (!el) return;
  el.textContent = text;
  el.className = `pill${tone ? ` ${tone}` : ""}`;
}

function bar(label, count, max) {
  const row = document.createElement("div");
  row.className = "bar-row";
  const percent = max ? Math.max(3, Math.round((number(count) / max) * 100)) : 3;
  row.innerHTML = `
    <div class="bar-meta">
      <strong>${label || "Unknown"}</strong>
      <span>${formatNumber(count)}</span>
    </div>
    <div class="bar-track"><span style="width:${percent}%"></span></div>
  `;
  return row;
}

function statusChip(row) {
  const div = document.createElement("div");
  const status = row.sr_status_desc || "Unknown";
  div.className = `status-chip ${status.toLowerCase().includes("duplicate") ? "duplicate" : ""}`;
  div.innerHTML = `<strong>${status}</strong><span>${formatNumber(row.count)}</span>`;
  return div;
}

function signalChip(title, detail, accent = "var(--blue)") {
  const div = document.createElement("div");
  div.className = "signal-chip";
  div.style.borderLeftColor = accent;
  div.innerHTML = `<strong>${title}</strong><span>${detail}</span>`;
  return div;
}

function record(row) {
  const div = document.createElement("div");
  div.className = "record";
  const date = row.sr_created_date ? new Date(row.sr_created_date).toLocaleDateString() : "";
  div.innerHTML = `
    <strong>${row.sr_type_desc || "311 service request"}</strong>
    <span>${row.sr_number || ""} · ${row.sr_status_desc || "Unknown"} · ${date}</span>
    <p>${row.sr_location || "No public location"} ${row.sr_location_council_district ? `· District ${row.sr_location_council_district}` : ""}</p>
  `;
  return div;
}

function renderPublicResponse(payload) {
  latestPublicResponse = payload;
  const response = payload.publicResponse || {};
  els.publicHeadline.textContent = response.headline || "Public response pack ready.";
  els.residentUpdate.textContent = response.residentUpdate || "No resident update was generated.";
  els.hotlineScript.textContent = response.hotlineScript || "No hotline script was generated.";
  els.publicPost.textContent = response.publicPost || "No public post was generated.";
  els.cityBrief.textContent = response.cityBrief || "No city brief was generated.";
  els.publicNextSteps.replaceChildren(...(response.nextSteps || []).map(li));
  els.publicConfidence.textContent = response.confidenceNote || "Grounded in the current Austin 311 data snapshot.";
  els.publicMatches.replaceChildren(...(payload.matches || []).slice(0, 4).map(record));

  const decision = payload.decision || "Unknown";
  const decisionTone =
    decision === "FOLLOW" ? "follow" : decision === "WAIT" ? "wait" : decision === "FILE" ? "file" : "muted";
  setPill(els.publicDecision, decision, decisionTone);
  setPill(
    els.publicAiStatus,
    payload.ai?.used ? "AI live" : payload.ai?.configured ? "Fallback copy" : "No key",
    payload.ai?.used ? "live" : "muted",
  );
}

function renderBrief(brief) {
  latestBrief = brief;
  els.headline.textContent = brief.headline || "Austin 311 results loaded.";
  els.findings.replaceChildren(...(brief.findings || []).map(li));
  els.agentTrace.replaceChildren(...(brief.agentTrace || []).map(li));
  els.businessModel.replaceChildren(...(brief.businessModel || []).map(li));

  const team = (brief.multiAgentTeam || []).map((agent) => {
    const div = document.createElement("div");
    div.className = "agent-card";
    div.innerHTML = `<strong>${agent.name}</strong><p>${agent.job}</p>`;
    return div;
  });
  els.multiAgent.replaceChildren(...team);

  els.total.textContent = formatNumber(brief.metrics?.total || dashboard?.totals?.total);
  els.duplicateRate.textContent = `${brief.metrics?.duplicateRate ?? "--"}%`;
  els.openRate.textContent = `${brief.metrics?.openRate ?? "--"}%`;
  els.phoneShare.textContent = `${brief.metrics?.phoneShare ?? "--"}%`;
  els.dataMode.textContent = dashboard?.source?.live ? "Live" : "Fallback";
  els.aiMode.textContent = brief.ai?.used ? "AI live" : brief.ai?.configured ? "AI ready" : "No key";
}

function renderDashboard(data) {
  dashboard = data;
  renderBrief(data.insights || {});

  const maxType = Math.max(...data.topTypes.map((row) => number(row.count)), 1);
  els.topTypes.replaceChildren(...data.topTypes.map((row) => bar(row.sr_type_desc, row.count, maxType)));

  els.statuses.replaceChildren(...data.statuses.map(statusChip));

  const maxMethod = Math.max(...data.methods.map((row) => number(row.count)), 1);
  els.methods.replaceChildren(...data.methods.map((row) => bar(row.sr_method_received_desc, row.count, maxMethod)));

  const maxDistrict = Math.max(...data.districts.map((row) => number(row.count)), 1);
  els.districts.replaceChildren(
    ...data.districts.map((row) => bar(`District ${row.sr_location_council_district}`, row.count, maxDistrict)),
  );

  const maxOpen = Math.max(...data.openByType.map((row) => number(row.count)), 1);
  els.openByType.replaceChildren(...data.openByType.map((row) => bar(row.sr_type_desc, row.count, maxOpen)));

  els.anomalies.replaceChildren(
    ...data.anomalies.map((row) =>
      signalChip(row.sr_type_desc, `${formatNumber(row.current)} recent requests, ${row.changePct}% vs prior period`, "#dc2626"),
    ),
  );

  els.repeatLocations.replaceChildren(
    ...data.repeatLocations.map((row) => signalChip(row.sr_type_desc, `${formatNumber(row.count)} at ${row.sr_location}`, "#0f766e")),
  );

  els.recent.replaceChildren(...data.recent.slice(0, 8).map(record));
}

async function loadDashboard() {
  els.headline.textContent = "Loading official Austin 311 result history...";
  const response = await fetch("/api/dashboard");
  renderDashboard(await response.json());
  if (!publicBootstrapped && (els.publicIssue?.value || els.publicLocation?.value)) {
    publicBootstrapped = true;
    generatePublicResponse();
  }
}

async function analyze() {
  els.analyze.disabled = true;
  els.headline.textContent = "Generating results brief...";
  const response = await fetch("/api/agent", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ focus: els.focus.value }),
  });
  renderBrief(await response.json());
  els.analyze.disabled = false;
}

async function generatePublicResponse() {
  const issue = els.publicIssue?.value.trim() || "";
  const location = els.publicLocation?.value.trim() || "";
  if (!issue && !location) {
    els.publicHeadline.textContent = "Enter an issue or location to generate a public response.";
    return;
  }

  els.generatePublicResponse.disabled = true;
  els.publicHeadline.textContent = "Generating public response pack...";

  try {
    const response = await fetch("/api/public-response", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ issue, location }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Public response failed");
    renderPublicResponse(data);
  } catch (error) {
    els.publicHeadline.textContent = error.message || "Public response failed.";
  } finally {
    els.generatePublicResponse.disabled = false;
  }
}

async function copy(text, button) {
  await navigator.clipboard.writeText(text);
  const original = button.textContent;
  button.textContent = "Copied";
  setTimeout(() => {
    button.textContent = original;
  }, 1000);
}

els.refresh?.addEventListener("click", loadDashboard);
els.analyze?.addEventListener("click", analyze);
els.generatePublicResponse?.addEventListener("click", generatePublicResponse);
els.copyBrief?.addEventListener("click", () => {
  const text = [
    latestBrief?.headline,
    ...(latestBrief?.findings || []),
    "Recommendations:",
    ...(latestBrief?.recommendations || []),
  ].join("\n");
  copy(text, els.copyBrief);
});
els.copyPublicResponse?.addEventListener("click", () => {
  const response = latestPublicResponse?.publicResponse;
  if (!response) return;
  const text = [
    response.headline,
    `Decision: ${latestPublicResponse?.decision || "Unknown"}`,
    "",
    "Resident update:",
    response.residentUpdate,
    "",
    "Hotline script:",
    response.hotlineScript,
    "",
    "Public post:",
    response.publicPost,
    "",
    "City brief:",
    response.cityBrief,
    "",
    "Next steps:",
    ...(response.nextSteps || []),
  ].join("\n");
  copy(text, els.copyPublicResponse);
});

document.querySelectorAll('a[href^="http"]').forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    window.location.href = link.href;
  });
});

loadDashboard();
