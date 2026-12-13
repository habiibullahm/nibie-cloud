import { createClient } from "@supabase/supabase-js"
import { NextResponse } from "next/server"
import { exchangeCloudSsoTicket, isServiceRoleMaterial } from "@/lib/auth/nibie-sso"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  let body: { ticket?: unknown } = {}
  try {
    body = (await request.json()) as { ticket?: unknown }
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: "invalid_request", message: "Invalid JSON body" } },
      { status: 400, headers: { "cache-control": "no-store" } },
    )
  }

  const enabled = process.env.NIBIE_SSO_ENABLED === "true"
  const secret = process.env.NIBIE_SSO_SECRET
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

  const adminClient =
    supabaseUrl && serviceKey && isServiceRoleMaterial(serviceKey)
      ? createClient(supabaseUrl, serviceKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        })
      : null

  const result = await exchangeCloudSsoTicket({
    ticket: body.ticket,
    enabled,
    secret,
    adminClient,
  })

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: { code: result.code, message: result.message } },
      { status: result.status, headers: { "cache-control": "no-store" } },
    )
  }

  return NextResponse.json(
    { ok: true, tokenHash: result.tokenHash, next: result.next },
    { status: 200, headers: { "cache-control": "no-store" } },
  )
}
