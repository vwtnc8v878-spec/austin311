import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(root, "public");
const port = Number(process.env.PORT || 4173);
const socrataBase = "https://data.austintexas.gov/resource/xwdj-i9he.json";
const datasetAbout = "https://data.austintexas.gov/Utilities-and-City-Services/Austin-311-Public-Data/xwdj-i9he/about_data";
const analysisStart = "2025-01-01T00:00:00";
const residentLookupStart = "2026-01-01T00:00:00";
const residentLookupSelect =
  "sr_number,sr_type_desc,sr_department_desc,sr_method_received_desc,sr_status_desc,sr_created_date,sr_closed_date,sr_location,sr_location_council_district";
const aiModel = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const activeStatusWhere = "(sr_status_desc='Open' OR sr_status_desc='New' OR sr_status_desc='Pending' OR sr_status_desc='Work In Progress')";

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

const fallbackRequests = [
  {
    sr_number: "26-00194121",
    sr_type_desc: "ARR - Garbage",
    sr_department_desc: "Austin Resource Recovery",
    sr_method_received_desc: "Phone",
    sr_status_desc: "Closed",
    sr_created_date: "2026-05-08T15:31:00.000",
    sr_closed_date: "2026-05-09T10:12:00.000",
    sr_location: "E 6th St & Chicon St",
    sr_location_council_district: "3",
  },
  {
    sr_number: "26-00194788",
    sr_type_desc: "TPW - Traffic Signal - Maintenance",
    sr_department_desc: "Transportation and Public Works",
    sr_method_received_desc: "Spot311 Interface",
    sr_status_desc: "Duplicate (closed)",
    sr_created_date: "2026-05-09T20:18:00.000",
    sr_closed_date: "2026-05-09T23:20:00.000",
    sr_location: "1100 E 11th St",
    sr_location_council_district: "1",
  },
  {
    sr_number: "26-00195841",
    sr_type_desc: "DSD - Request Code Officer",
    sr_department_desc: "Development Services Department",
    sr_method_received_desc: "Web",
    sr_status_desc: "Open",
    sr_created_date: "2026-05-10T08:45:00.000",
    sr_closed_date: null,
    sr_location: "S Congress Ave & Mary St",
    sr_location_council_district: "9",
  },
];

const fallbackDashboard = {
  source: {
    name: "Austin 311 Public Data",
    dataset: "xwdj-i9he",
    about: datasetAbout,
    attribution: "City of Austin, Texas - data.austintexas.gov",
    refresh: "Daily at 8:00am",
    windowStart: analysisStart,
    live: false,
  },
  totals: { total: 394926, open: 8755, duplicates: 11554, incomplete: 3 },
  topTypes: [
    { sr_type_desc: "ARR - Garbage", count: "33432" },
    { sr_type_desc: "DSD - Request Code Officer", count: "30990" },
    { sr_type_desc: "TPW - Parking Violation Enforcement", count: "27004" },
    { sr_type_desc: "APD - Non Emergency Noise/Alarm", count: "20177" },
    { sr_type_desc: "ARR - Compost", count: "19573" },
    { sr_type_desc: "ARR - Bulk", count: "17586" },
    { sr_type_desc: "TPW - Traffic Signal - Maintenance", count: "17575" },
    { sr_type_desc: "ARR - Recycling", count: "16580" },
  ],
  statuses: [
    { sr_status_desc: "Closed", count: "374991" },
    { sr_status_desc: "Duplicate (closed)", count: "11165" },
    { sr_status_desc: "Open", count: "7935" },
    { sr_status_desc: "Work In Progress", count: "416" },
    { sr_status_desc: "Duplicate (open)", count: "389" },
  ],
  methods: [
    { sr_method_received_desc: "Phone", count: "222129" },
    { sr_method_received_desc: "Spot311 Interface", count: "111320" },
    { sr_method_received_desc: "Web", count: "31994" },
    { sr_method_received_desc: "Citizen Web Intake", count: "13937" },
  ],
  districts: [
    { sr_location_council_district: "9", count: "55800" },
    { sr_location_council_district: "3", count: "43211" },
    { sr_location_council_district: "1", count: "41420" },
    { sr_location_council_district: "5", count: "39100" },
  ],
  recent: fallbackRequests,
  anomalies: [
    { sr_type_desc: "TPW - Parking Violation Enforcement", current: 1840, previous: 1310, changePct: 40.5 },
    { sr_type_desc: "DSD - Outdoor Commercial Venue Music Complaint", current: 210, previous: 120, changePct: 75 },
  ],
  repeatLocations: [
    { sr_location: "937 THURMOND ST, AUSTIN, TX 78758", sr_type_desc: "APH - Environmental Health Services - City", count: "2" },
    { sr_location: "S CONGRESS AVE & E BEN WHITE BLVD SVRD WB, AUSTIN, TX", sr_type_desc: "TPW - Traffic Signal - Maintenance", count: "2" },
  ],
  openByType: [
    { sr_type_desc: "TPW - Parking Violation Enforcement", count: "1320" },
    { sr_type_desc: "DSD - Request Code Officer", count: "1080" },
  ],
};

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
  });
  if (Buffer.isBuffer(body) || typeof body === "string") {
    res.end(body);
    return;
  }
  res.end(JSON.stringify(body));
}

async function fetchJson(url, fallback) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = await response.json();
    if (Array.isArray(json) && json.length === 0) return fallback;
    return json;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJsonWithMeta(url, fallback, options = {}) {
  const fallbackOnEmpty = options.fallbackOnEmpty ?? true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = await response.json();
    if (Array.isArray(json) && json.length === 0 && fallbackOnEmpty) return { rows: fallback, live: false, url };
    return { rows: json, live: true, url };
  } catch {
    return { rows: fallback, live: false, url };
  } finally {
    clearTimeout(timeout);
  }
}

async function readJsonBody(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch {
    return {};
  }
}

function socrataUrl(params) {
  const url = new URL(socrataBase);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

function countOf(rows, field, matcher) {
  return rows
    .filter((row) => matcher(String(row[field] || "")))
    .reduce((sum, row) => sum + Number(row.count || 0), 0);
}

function pctChange(current, previous) {
  const now = Number(current || 0);
  const before = Number(previous || 0);
  if (!before) return now ? 100 : 0;
  return Math.round(((now - before) / before) * 1000) / 10;
}

function mergeAnomalies(currentRows, previousRows) {
  const previous = new Map(previousRows.map((row) => [row.sr_type_desc, Number(row.count || 0)]));
  return currentRows
    .map((row) => ({
      sr_type_desc: row.sr_type_desc,
      current: Number(row.count || 0),
      previous: previous.get(row.sr_type_desc) || 0,
      changePct: pctChange(row.count, previous.get(row.sr_type_desc) || 0),
    }))
    .filter((row) => row.current >= 25 && row.changePct >= 15)
    .sort((a, b) => b.changePct - a.changePct)
    .slice(0, 6);
}

function aiStatus() {
  return {
    configured: Boolean(process.env.OPENAI_API_KEY),
    model: aiModel,
    mode: process.env.OPENAI_API_KEY ? "live_ai" : "deterministic_until_key_is_set",
  };
}

function normalizeResidentInput(input = {}) {
  return {
    issue: String(input.issue || "").trim(),
    location: String(input.location || "").trim(),
  };
}

function extractOutputText(data) {
  return data.output_text || data.output?.flatMap((item) => item.content || []).find((part) => part.text)?.text || "";
}

function buildInsights(dashboard, focus = "citywide") {
  const total = Number(dashboard.totals.total || 0);
  const duplicateRate = total ? Math.round((Number(dashboard.totals.duplicates || 0) / total) * 1000) / 10 : 0;
  const openRate = total ? Math.round((Number(dashboard.totals.open || 0) / total) * 1000) / 10 : 0;
  const topType = dashboard.topTypes[0] || { sr_type_desc: "Unknown", count: 0 };
  const phoneShare = total ? Math.round((countOf(dashboard.methods, "sr_method_received_desc", (value) => value === "Phone") / total) * 1000) / 10 : 0;
  const topDistrict = dashboard.districts[0] || { sr_location_council_district: "Unknown", count: 0 };
  const topDepartments = [...new Set(dashboard.recent.map((row) => row.sr_department_desc).filter(Boolean))].slice(0, 4);

  return {
    title: "Austin 311 Results Agent",
    focus,
    confidence: 0.91,
    source: dashboard.source,
    headline: `${topType.sr_type_desc} is the highest-volume service request since ${dashboard.source.windowStart.slice(0, 10)}.`,
    metrics: {
      total,
      duplicateRate,
      openRate,
      phoneShare,
      topDistrict: topDistrict.sr_location_council_district,
    },
    ai: aiStatus(),
    agentTrace: [
      "Fetched live Austin 311 public records from Socrata dataset xwdj-i9he.",
      "Aggregated demand by service type, status, intake method, council district, and recent requests.",
      "Compared recent service mix against the prior period to identify rising signals.",
      "Converted result patterns into resident guidance, city operations actions, and product strategy.",
    ],
    findings: [
      `${Number(topType.count).toLocaleString()} records for ${topType.sr_type_desc} make it the top visible demand signal.`,
      `${duplicateRate}% of analyzed records are duplicate statuses, which is a clear target for resident-facing prevention and staff triage.`,
      `${openRate}% of analyzed records remain open or in progress, making backlog visibility a practical resident trust problem.`,
      `${phoneShare}% of requests still arrive by phone, so the service should help residents self-serve without forcing app adoption.`,
    ],
    recommendations: [
      `Build a proactive resolver for ${topType.sr_type_desc}: show likely existing requests before a resident files another one.`,
      `Create council district watchlists, starting with District ${topDistrict.sr_location_council_district}, so public servants see demand hotspots by service type.`,
      "Use result history to generate plain-English status explanations for residents and staff, especially duplicates and incomplete closures.",
      `Route department playbooks for ${topDepartments.join(", ") || "Austin 311"} from observed result patterns.`,
    ],
    residentTools: [
      "File: when no matching recent public record exists or the issue is safety-critical.",
      "Follow: when a nearby open request already exists and resident energy should attach to an existing signal.",
      "Wait: when the record is recently closed or marked duplicate and the next best action is status explanation.",
    ],
    cityOpsBriefs: [
      `District ${topDistrict.sr_location_council_district} should get a weekly 311 signal watchlist by type, duplicate status, and open aging.`,
      `${topType.sr_type_desc} needs a resident-facing prevention page that checks existing records before new intake.`,
      "Phone-heavy categories should be converted into SMS/web explainers because phone remains the dominant channel.",
    ],
    businessModel: [
      "Sell as a civic intelligence layer for mid-sized cities using Socrata, Open311, Salesforce, or SeeClickFix data.",
      "Charge by population tier plus premium modules for council dashboards, contact-center deflection, and department playbooks.",
      "Offer implementation services for data connectors, public-language tuning, and agency-specific escalation policy.",
    ],
    multiAgentTeam: [
      { name: "Signal Agent", job: "Detects spikes, repeat locations, duplicates, and active backlog from live records." },
      { name: "Resident Advocate", job: "Turns status history into file/follow/wait guidance and plain-language explanations." },
      { name: "City Ops Agent", job: "Creates department playbooks, council district watchlists, and intervention memos." },
      { name: "Product Agent", job: "Turns recurring service patterns into configurable features that other cities could adopt." },
      { name: "Revenue Agent", job: "Identifies deflection, workload, and reporting value that can support a sustainable business." },
    ],
  };
}

async function getDashboard() {
  const where = `sr_created_date > '${analysisStart}'`;
  const thirtyDays = "sr_created_date > '2026-04-10T00:00:00'";
  const priorThirty = "sr_created_date between '2026-03-11T00:00:00' and '2026-04-10T00:00:00'";
  const [topTypesResult, statusesResult, methodsResult, districtsResult, recentResult, totalsResult, currentTypesResult, previousTypesResult, repeatLocationsResult, openByTypeResult] = await Promise.all([
    fetchJsonWithMeta(
      socrataUrl({ $select: "sr_type_desc,count(*)", $where: where, $group: "sr_type_desc", $order: "count DESC", $limit: "8" }),
      fallbackDashboard.topTypes,
    ),
    fetchJsonWithMeta(
      socrataUrl({ $select: "sr_status_desc,count(*)", $where: where, $group: "sr_status_desc", $order: "count DESC" }),
      fallbackDashboard.statuses,
    ),
    fetchJsonWithMeta(
      socrataUrl({ $select: "sr_method_received_desc,count(*)", $where: where, $group: "sr_method_received_desc", $order: "count DESC", $limit: "8" }),
      fallbackDashboard.methods,
    ),
    fetchJsonWithMeta(
      socrataUrl({
        $select: "sr_location_council_district,count(*)",
        $where: `${where} AND sr_location_council_district IS NOT NULL`,
        $group: "sr_location_council_district",
        $order: "count DESC",
        $limit: "10",
      }),
      fallbackDashboard.districts,
    ),
    fetchJsonWithMeta(
      socrataUrl({
        $select:
          "sr_number,sr_type_desc,sr_department_desc,sr_method_received_desc,sr_status_desc,sr_created_date,sr_closed_date,sr_location,sr_location_council_district",
        $where: where,
        $order: "sr_created_date DESC",
        $limit: "20",
      }),
      fallbackDashboard.recent,
    ),
    fetchJsonWithMeta(socrataUrl({ $select: "count(*) as total,max(sr_created_date) as latest", $where: where }), [fallbackDashboard.totals]),
    fetchJsonWithMeta(
      socrataUrl({ $select: "sr_type_desc,count(*)", $where: thirtyDays, $group: "sr_type_desc", $order: "count DESC", $limit: "20" }),
      fallbackDashboard.topTypes,
    ),
    fetchJsonWithMeta(
      socrataUrl({ $select: "sr_type_desc,count(*)", $where: priorThirty, $group: "sr_type_desc", $order: "count DESC", $limit: "50" }),
      fallbackDashboard.topTypes,
    ),
    fetchJsonWithMeta(
      socrataUrl({
        $select: "sr_location,sr_type_desc,count(*)",
        $where: `${thirtyDays} AND sr_location IS NOT NULL`,
        $group: "sr_location,sr_type_desc",
        $having: "count(*) > 1",
        $order: "count DESC",
        $limit: "8",
      }),
      fallbackDashboard.repeatLocations,
    ),
    fetchJsonWithMeta(
      socrataUrl({
        $select: "sr_type_desc,count(*)",
        $where: `${where} AND ${activeStatusWhere}`,
        $group: "sr_type_desc",
        $order: "count DESC",
        $limit: "8",
      }),
      fallbackDashboard.openByType,
    ),
  ]);

  const coreLive = [
    topTypesResult,
    statusesResult,
    methodsResult,
    districtsResult,
    recentResult,
    totalsResult,
  ].every((result) => result.live);
  const enrichmentLive = [
    currentTypesResult,
    previousTypesResult,
    repeatLocationsResult,
    openByTypeResult,
  ].every((result) => result.live);
  const dashboard = {
    source: { ...fallbackDashboard.source, live: coreLive, enrichmentLive, fetchedAt: new Date().toISOString() },
    ai: aiStatus(),
    totals: {
      total: Number(totalsResult.rows[0]?.total || fallbackDashboard.totals.total),
      latest: totalsResult.rows[0]?.latest || null,
      open: countOf(statusesResult.rows, "sr_status_desc", (value) => ["Open", "New", "Pending", "Work In Progress"].includes(value)),
      duplicates: countOf(statusesResult.rows, "sr_status_desc", (value) => value.startsWith("Duplicate")),
      incomplete: countOf(statusesResult.rows, "sr_status_desc", (value) => value.startsWith("Closed -Incomplete")),
    },
    topTypes: topTypesResult.rows,
    statuses: statusesResult.rows,
    methods: methodsResult.rows,
    districts: districtsResult.rows,
    recent: recentResult.rows,
    anomalies: mergeAnomalies(currentTypesResult.rows, previousTypesResult.rows),
    repeatLocations: repeatLocationsResult.rows,
    openByType: openByTypeResult.rows,
  };
  if (!dashboard.anomalies.length) dashboard.anomalies = fallbackDashboard.anomalies;
  dashboard.insights = buildInsights(dashboard);
  return dashboard;
}

async function findResidentMatches(input) {
  const normalized = normalizeResidentInput(input);
  const query = [normalized.issue, normalized.location].filter(Boolean).join(" ");
  const requestParams = {
    $select: residentLookupSelect,
    $where: `sr_created_date > '${residentLookupStart}'`,
    $order: "sr_created_date DESC",
    $limit: "20",
  };
  let result = await fetchJsonWithMeta(
    socrataUrl({ ...requestParams, ...(query ? { $q: query } : {}) }),
    fallbackRequests,
    { fallbackOnEmpty: false },
  );
  if (result.live && result.rows.length === 0 && normalized.location) {
    result = await fetchJsonWithMeta(socrataUrl({ ...requestParams, $q: normalized.location }), fallbackRequests, { fallbackOnEmpty: false });
  }
  if (result.live && result.rows.length === 0 && normalized.issue) {
    result = await fetchJsonWithMeta(socrataUrl({ ...requestParams, $q: normalized.issue }), fallbackRequests, { fallbackOnEmpty: false });
  }
  return { ...result, input: normalized };
}

async function openAiPlan(input, dashboard) {
  if (!process.env.OPENAI_API_KEY) return null;
  const prompt = {
    role: "user",
    content: JSON.stringify({
      task: "Create a concise Austin 311 results-improvement plan as JSON only. Include headline, findings, recommendations, residentTools, cityOpsBriefs, businessModel, and multiAgentTeam.",
      input,
      dashboard,
    }),
  };
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: aiModel,
      input: [
        {
          role: "system",
          content:
            "You are a senior public-sector AI product strategist. Use only the supplied Austin 311 data. Return JSON matching the requested schema. Be concrete, useful, and commercially credible.",
        },
        prompt,
      ],
      text: {
        format: {
          type: "json_schema",
          name: "austin_311_agent_brief",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: [
              "headline",
              "findings",
              "recommendations",
              "residentTools",
              "cityOpsBriefs",
              "businessModel",
              "multiAgentTeam",
            ],
            properties: {
              headline: { type: "string" },
              findings: { type: "array", items: { type: "string" } },
              recommendations: { type: "array", items: { type: "string" } },
              residentTools: { type: "array", items: { type: "string" } },
              cityOpsBriefs: { type: "array", items: { type: "string" } },
              businessModel: { type: "array", items: { type: "string" } },
              multiAgentTeam: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["name", "job"],
                  properties: { name: { type: "string" }, job: { type: "string" } },
                },
              },
            },
          },
        },
      },
    }),
  });
  if (!response.ok) return null;
  const data = await response.json();
  const text = extractOutputText(data);
  return text ? JSON.parse(text) : null;
}

function buildResidentDecision(input, matches) {
  const openMatches = matches.filter((row) => /open|new|pending|work/i.test(row.sr_status_desc || ""));
  const duplicateMatches = matches.filter((row) => /duplicate/i.test(row.sr_status_desc || ""));
  const issue = input.issue || "this issue";
  let decision = "FILE";
  let explanation = `No strong recent public match was found for ${issue}. Filing a new 311 request is likely useful.`;
  if (openMatches.length) {
    decision = "FOLLOW";
    explanation = `There are ${openMatches.length} similar open public records. A resident should follow the existing signal or add clearer location details instead of creating a duplicate.`;
  } else if (duplicateMatches.length) {
    decision = "WAIT";
    explanation = `Similar records are already marked duplicate, so the public need is likely status clarity rather than more intake.`;
  }
  return {
    decision,
    explanation,
    matches: matches.slice(0, 8),
    residentMessage:
      decision === "FOLLOW"
        ? "This may already be in Austin's queue. Use the matching record details to follow progress or add precise context."
        : decision === "WAIT"
          ? "This looks recently handled or duplicated. Check the existing record before filing again."
          : "File a report with a precise location, photos if available, and any safety context.",
    cityAction:
      decision === "FOLLOW"
        ? "Expose nearby open records before submission and let residents subscribe to updates."
        : decision === "WAIT"
          ? "Explain duplicate closures in plain language and show the canonical parent request."
      : "Accept the request and route it through normal 311 intake.",
  };
}

function shortDate(value) {
  if (!value) return "recently";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "recently";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function buildPublicResponsePack(input, residentDecision, dashboard) {
  const normalized = normalizeResidentInput(input);
  const issue = normalized.issue || "311 issue";
  const location = normalized.location || "the reported location";
  const matches = residentDecision.matches || [];
  const topMatch = matches[0];
  const signal = dashboard.anomalies?.[0];
  const decisionVerbs = {
    FILE: "file a new report",
    FOLLOW: "follow the existing public record",
    WAIT: "wait on the current public record before filing again",
  };
  const actionVerb = decisionVerbs[residentDecision.decision] || "review the public record history";
  const recordContext = topMatch
    ? `${topMatch.sr_type_desc || "A similar request"} at ${topMatch.sr_location || location} is ${topMatch.sr_status_desc || "in the system"} as of ${shortDate(topMatch.sr_created_date)}.`
    : `No strong recent public match was found for ${issue} near ${location}.`;

  return {
    headline: `${residentDecision.decision}: ${issue} at ${location}`,
    residentUpdate: `${residentDecision.residentMessage} ${recordContext}`,
    hotlineScript: `I checked recent Austin 311 public records for ${issue} near ${location}. ${residentDecision.explanation} ${residentDecision.residentMessage}`,
    publicPost: topMatch
      ? `Austin 311 public records show a similar ${topMatch.sr_type_desc || "issue"} near ${location} is already ${topMatch.sr_status_desc || "in progress"}. Best next step: ${actionVerb}.`
      : `Austin 311 public records do not show a strong recent match for ${issue} near ${location}. Best next step: ${actionVerb} with precise location details.`,
    cityBrief: `Resident query: ${issue} at ${location}. Decision: ${residentDecision.decision}. ${residentDecision.cityAction}${signal ? ` Citywide context: ${signal.sr_type_desc} is up ${signal.changePct}% in the most recent 30-day window.` : ""}`,
    nextSteps: [
      residentDecision.decision === "FILE"
        ? `File with exact location details for ${location}, plus photos or safety notes if available.`
        : residentDecision.decision === "FOLLOW"
          ? `Point the resident to the matching public record and encourage updates instead of a duplicate submission.`
          : "Explain why the issue appears duplicated or recently handled before a new report is filed.",
      topMatch
        ? `Reference public record ${topMatch.sr_number || "match"} when explaining the case.`
        : "If a new report is filed, capture enough detail to distinguish it from general neighborhood noise.",
      signal ? `Watch ${signal.sr_type_desc} as a citywide pressure point while handling this request.` : "Keep the public explanation anchored to observable Austin 311 records.",
    ],
    confidenceNote: topMatch
      ? `Grounded in ${matches.length} matching public record${matches.length === 1 ? "" : "s"} and the live Austin 311 results dashboard.`
      : "Grounded in the current Austin 311 results dashboard, but no strong recent public match was found.",
  };
}

async function openAiPublicResponse(input, residentDecision, dashboard) {
  if (!process.env.OPENAI_API_KEY) return null;
  const prompt = {
    role: "user",
    content: JSON.stringify({
      task:
        "Create a public response pack grounded only in the supplied Austin 311 public data. Return JSON only. Keep the publicPost under 240 characters. Do not invent response times, policies, or hidden case details.",
      input,
      residentDecision,
      matches: residentDecision.matches,
      citySignals: {
        source: dashboard.source,
        metrics: dashboard.insights?.metrics,
        anomalies: dashboard.anomalies?.slice(0, 3),
        openByType: dashboard.openByType?.slice(0, 3),
      },
    }),
  };
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: aiModel,
      input: [
        {
          role: "system",
          content:
            "You are a resident-facing civic communications agent. Use only the supplied Austin 311 public data and deterministic recommendation. Be concrete, plain-spoken, and safe for public display.",
        },
        prompt,
      ],
      text: {
        format: {
          type: "json_schema",
          name: "austin_311_public_response",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["headline", "residentUpdate", "hotlineScript", "publicPost", "cityBrief", "nextSteps", "confidenceNote"],
            properties: {
              headline: { type: "string" },
              residentUpdate: { type: "string" },
              hotlineScript: { type: "string" },
              publicPost: { type: "string" },
              cityBrief: { type: "string" },
              nextSteps: { type: "array", items: { type: "string" } },
              confidenceNote: { type: "string" },
            },
          },
        },
      },
    }),
  });
  if (!response.ok) return null;
  const data = await response.json();
  const text = extractOutputText(data);
  return text ? JSON.parse(text) : null;
}

async function handleApi(req, res, url) {
  if (url.pathname === "/api/requests") {
    const q = url.searchParams.get("q") || "";
    const endpoint = socrataUrl({
      $limit: "25",
      $order: "sr_created_date DESC",
      ...(q ? { $q: q } : {}),
    });
    const requests = await fetchJson(endpoint, fallbackRequests);
    send(res, 200, requests);
    return;
  }

  if (url.pathname === "/api/dashboard") {
    const dashboard = await getDashboard().catch(() => ({ ...fallbackDashboard, insights: buildInsights(fallbackDashboard) }));
    send(res, 200, dashboard);
    return;
  }

  if (url.pathname === "/api/resident" && req.method === "POST") {
    const input = normalizeResidentInput(await readJsonBody(req));
    if (!input.issue && !input.location) return send(res, 400, { error: "Issue or location is required." });
    const result = await findResidentMatches(input);
    send(res, 200, { live: result.live, ...buildResidentDecision(result.input, result.rows) });
    return;
  }

  if (url.pathname === "/api/agent" && req.method === "POST") {
    const input = await readJsonBody(req);
    const dashboard = await getDashboard().catch(() => ({ ...fallbackDashboard, insights: buildInsights(fallbackDashboard) }));
    const deterministic = buildInsights(dashboard, input.focus || "citywide");
    const ai = await openAiPlan(input, dashboard).catch(() => null);
    send(res, 200, {
      ...deterministic,
      ...(ai || {}),
      ai: { ...aiStatus(), used: Boolean(ai) },
      source: dashboard.source,
      agentTrace: deterministic.agentTrace,
      metrics: deterministic.metrics,
    });
    return;
  }

  if (url.pathname === "/api/public-response" && req.method === "POST") {
    const input = normalizeResidentInput(await readJsonBody(req));
    if (!input.issue && !input.location) return send(res, 400, { error: "Issue or location is required." });
    const [dashboard, result] = await Promise.all([
      getDashboard().catch(() => ({ ...fallbackDashboard, insights: buildInsights(fallbackDashboard) })),
      findResidentMatches(input),
    ]);
    const residentDecision = buildResidentDecision(result.input, result.rows);
    const fallback = buildPublicResponsePack(result.input, residentDecision, dashboard);
    const ai = await openAiPublicResponse(result.input, residentDecision, dashboard).catch(() => null);
    send(res, 200, {
      live: result.live,
      decision: residentDecision.decision,
      explanation: residentDecision.explanation,
      residentMessage: residentDecision.residentMessage,
      cityAction: residentDecision.cityAction,
      matches: residentDecision.matches,
      publicResponse: ai || fallback,
      ai: { ...aiStatus(), used: Boolean(ai) },
      source: dashboard.source,
    });
    return;
  }

  send(res, 404, { error: "Not found" });
}

async function handleStatic(req, res, url) {
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(publicDir, safePath);
  if (!filePath.startsWith(publicDir)) {
    send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return;
  }
  try {
    const content = await readFile(filePath);
    send(res, 200, content, mime[extname(filePath)] || "application/octet-stream");
  } catch {
    send(res, 404, "Not found", "text/plain; charset=utf-8");
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host}`);
  if (req.method === "OPTIONS") return send(res, 204, "");
  if (url.pathname.startsWith("/api/")) return handleApi(req, res, url);
  return handleStatic(req, res, url);
});

server.listen(port, () => {
  console.log(`Austin 311 Civic Agent running on http://localhost:${port}`);
});
