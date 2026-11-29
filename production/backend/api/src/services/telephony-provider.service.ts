import { db } from "@sonrat/database";
import { getConfig } from "@sonrat/config";

export type OrganizationTelephonyProvider = "voicelink" | "mock";

/**
 * Resolve provider selection from durable organisation state.
 * The environment value remains only a backwards-compatible fallback for
 * organisations created before provider selection was persisted.
 */
export async function getOrganizationTelephonyProvider(
  organizationId: string,
): Promise<OrganizationTelephonyProvider> {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
    select: { telephonyProvider: true },
  });
  const configured = organization?.telephonyProvider;
  if (configured === "voicelink" || configured === "mock") {
    return getConfig().MOCK_TELEPHONY ? "mock" : configured;
  }
  const config = getConfig();
  return config.MOCK_TELEPHONY
    ? "mock"
    : (config.DEFAULT_ORG_TELEPHONY_PROVIDER ?? config.TELEPHONY_PROVIDER);
}
