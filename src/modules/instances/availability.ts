export function availability(input: {
  free: boolean; trialUsed: boolean; slots: boolean; stock: boolean; fits: boolean | null;
}) {
  if (input.free && input.trialUsed) return 'trial_used';
  if (input.free && !input.slots) return 'slots_full';
  if (!input.free && !input.stock) return 'sold_out';
  if (input.fits === null) return 'unknown';
  return input.fits ? 'available' : 'infrastructure_full';
}
