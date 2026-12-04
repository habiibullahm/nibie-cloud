export type KeySlot = { sig: string; key: string }

// The backend replays an order for a repeated key, so a changed name, plan or model needs a new key; a retry of the same body keeps it.
export function keyForBody(
  slot: KeySlot | null,
  body: { name: string; planId: string; model: string },
  newKey: () => string = () => crypto.randomUUID()
): KeySlot {
  const sig = JSON.stringify([body.name, body.planId, body.model])
  return slot?.sig === sig ? slot : { sig, key: newKey() }
}
