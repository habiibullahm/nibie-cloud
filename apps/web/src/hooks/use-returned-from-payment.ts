import { useSearchParams } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { getApi, type BillingSubscription } from "@/lib/api"
import { evaluateReturn } from "@/lib/billing"
import { keys } from "./use-hermes"

export function useReturnedFromPayment(subs: BillingSubscription[] | undefined, instanceId?: string) {
  const params = useSearchParams().getAll("payment")
  const order = params.length === 1 && /^nc-[a-f0-9]{32}$/.test(params[0]!) ? params[0] : undefined
  const qc = useQueryClient()
  const payment = useQuery({
    queryKey: ["returned-payment", order],
    enabled: !!order && !!getApi().billing.returnedPayment,
    queryFn: () => getApi().billing.returnedPayment!(order!),
    retry: false,
    gcTime: 0,
    refetchInterval: q => q.state.data?.status === "PENDING" && q.state.dataUpdateCount < 100 ? 3000 : false,
  })
  useEffect(() => {
    if (payment.data?.status !== "PAID") return
    void qc.invalidateQueries({ queryKey: keys.subscriptions })
    void qc.invalidateQueries({ queryKey: keys.instances })
  }, [payment.data, qc])
  if (!params.length || !subs) return null
  if (order && payment.isLoading) return { state: "waiting" as const, order: null }
  return (!payment.isError && evaluateReturn(subs, payment.data, instanceId)) || { state: "unknown" as const, order: null }
}
