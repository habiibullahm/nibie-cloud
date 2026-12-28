import { useSyncExternalStore } from "react"

/** True when the payment gateway sent the customer back here (`?payment=<order id>`, see backend returnUrl). */
export function useReturnedFromPayment(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).has("payment"),
    () => false
  )
}
