/** Read-only VoiceLink account check. Run with `node --env-file=.env.voicelink.local scripts/check-voicelink-account.mjs`. */
const base = "https://app.voicelink.co.in/api/v1";
const username = process.env.VOICELINK_USERNAME;
const password = process.env.VOICELINK_PASSWORD;
const configuredToken = process.env.VOICELINK_ACCESS_TOKEN;

if (!configuredToken && (!username || !password)) {
  console.error("Set VOICELINK_USERNAME and VOICELINK_PASSWORD (or VOICELINK_ACCESS_TOKEN) in .env.voicelink.local");
  process.exit(2);
}

async function request(path, { token, method = "GET", body } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  const envelope = await response.json();
  if (envelope?.status !== true) throw new Error(`${path}: provider rejected request`);
  return envelope.data;
}

try {
  const token = configuredToken ?? (await request("/auth/login", {
    method: "POST",
    body: { username, password },
  }))?.access_token;
  if (!token) throw new Error("Login did not return an access token");

  const profile = await request("/reseller/profile", { token });
  const clients = await request("/reseller/clients", { token });
  const list = Array.isArray(clients) ? clients : clients?.data;
  if (!Array.isArray(list)) throw new Error("Unexpected client-list response shape");
  if (list.length < 1) throw new Error("Reseller account has no calling clients");
  const ownClientId = list[0]?.id;
  if (!Number.isInteger(ownClientId)) throw new Error("Own client ID is missing");
  const [kyc, didTypes, purchased, billing] = await Promise.all([
    request(`/reseller/kyc/status?client_id=${ownClientId}`, { token }),
    request("/reseller/did-types", { token }),
    request(`/reseller/did/purchased?client_id=${ownClientId}`, { token }),
    request("/reseller/billing", { token }),
  ]);
  const catalog = Array.isArray(didTypes) ? didTypes : didTypes?.data;
  const numbers = Array.isArray(purchased) ? purchased : purchased?.data;

  // Only report operational facts. Do not print credentials, identity data,
  // client names/numbers, wallet balances, or raw provider responses.
  console.log(JSON.stringify({
    resellerApiAccessible: true,
    kycApproved: profile?.is_verified === true,
    clientKycComplete: kyc?.is_complete === true,
    currency: profile?.currency ?? profile?.wallet?.currency ?? null,
    billingMode: profile?.billing_mode ?? null,
    planType: profile?.active_plan?.plan_type ?? null,
    availableChannels: profile?.channels?.available ?? null,
    clientCount: list.length,
    allocatedClientChannels: list.reduce((total, client) => total + (Number(client?.channels?.allocated) || 0), 0),
    assignedNumberCount: list.reduce((total, client) => total + (Array.isArray(client?.dids) ? client.dids.length : 0), 0),
    clientsWithAssignedNumbers: list.filter((client) => Array.isArray(client?.dids) && client.dids.length > 0).length,
    didCatalogAccessible: Array.isArray(catalog),
    purchasedNumbersReadable: Array.isArray(numbers),
    billingAccessible: typeof billing === "object" && billing !== null,
  }, null, 2));
} catch (error) {
  // Never print a provider response: it may contain a token or KYC details.
  console.error(`VoiceLink read-only check failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
}
