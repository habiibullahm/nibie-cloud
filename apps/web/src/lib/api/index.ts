import { ApiError, type ApiMode, type HermesApi } from "./client"
import { createCustomerApi } from "./customer"
import { authConfigured, getSupabase } from "@/lib/auth/supabase"
import { createLiveInstancesApi, createUnavailableBillingApi } from "./live"
import { createMockApi, isMockScenario, type MockScenario } from "./mock"
import { createUnavailableTicketsApi } from "./tickets"

export * from "./client"
export * from "./types"
export * from "./tickets"

let singleton: HermesApi | null = null
const SCENARIO_KEY = "nibie.mock.scenario"

function readMockScenario(): MockScenario | undefined {
  if (typeof window === "undefined") return undefined
  const param = new URLSearchParams(window.location.search).get("scenario")
  try {
    if (param === "reset") {
      sessionStorage.removeItem(SCENARIO_KEY)
      return undefined
    }
    if (param && isMockScenario(param)) {
      sessionStorage.setItem(SCENARIO_KEY, param)
      return param
    }
    const stored = sessionStorage.getItem(SCENARIO_KEY)
    return stored && isMockScenario(stored) ? stored : undefined
  } catch {
    return param && isMockScenario(param) ? param : undefined
  }
}

export function apiMode(): ApiMode {
  const m = process.env.NEXT_PUBLIC_HERMES_API_MODE
  if (m === "live") return "live"
  // The customer API needs a base URL and Supabase sign-in; without them stay on labelled mock data.
  if (m === "customer" && process.env.NEXT_PUBLIC_HERMES_API_URL && authConfigured()) return "customer"
  return "mock"
}

async function accessToken(): Promise<string | null> {
  const { data } = (await getSupabase()?.auth.getSession()) ?? { data: null }
  return data?.session?.access_token ?? null
}

/** Browser-side API. Customer mode never serves sample data; mock and live (dev only) mock the preview endpoints. */
export function getApi(): HermesApi {
  if (singleton) return singleton
  const mode = apiMode()
  if (mode === "customer") {
    singleton = createCustomerApi({ baseUrl: process.env.NEXT_PUBLIC_HERMES_API_URL ?? "", getToken: accessToken })
  } else if (mode === "live") {
    const mock = createMockApi({ empty: true, synthesizeUnknown: true })
    singleton = {
      mode: "live",
      instances: createLiveInstancesApi(),
      billing: createUnavailableBillingApi(),
      tickets: createUnavailableTicketsApi(),
      preview: mock.preview,
    }
  } else {
    const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null
    const scenario = readMockScenario()
    const mock = createMockApi({ empty: params?.has("empty") ?? false, scenario })
    // `?fail` makes every preview endpoint reject, to check the error states (antislop R-27).
    singleton = params?.has("fail") ? { ...mock, preview: failingPreview(mock.preview) } : mock
  }
  return singleton
}

/** Same shape as `preview`, but every call rejects with a 503. */
export function failingPreview(preview: HermesApi["preview"]): HermesApi["preview"] {
  const fail = () => Promise.reject(new ApiError(503, "unavailable", "The preview service is unavailable."))
  return Object.fromEntries(Object.keys(preview).map((k) => [k, fail])) as unknown as HermesApi["preview"]
}
