import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const configured = String(process.env.DEPLOY_ENV || "").trim().toLowerCase();
  const environment = configured === "production" || configured === "prod" ? "production"
    : configured === "qa" || configured === "test" ? "qa"
      : "development";

  return NextResponse.json(
    { environment },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
