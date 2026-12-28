export function availability(input: {
  /** The account already has its instance: it changes plan on that instance, whatever room or stock is left. */
  accountLimit?: boolean;
  free: boolean; trialUsed: boolean; trialClosed?: boolean; stock: boolean; fits: boolean | null;
  /** Deprecated legacy input; active routes no longer gate Starter Free by a fixed slot count. */
  slots?: boolean;
}) {
  if (input.accountLimit) return 'account_limit';
  if (input.free && input.trialUsed) return 'trial_used';
  if (input.free && input.trialClosed) return 'trial_closed';
  if (input.free && input.slots === false) return 'slots_full';
  if (!input.free && !input.stock) return 'sold_out';
  if (input.fits === null) return 'unknown';
  return input.fits ? 'available' : 'infrastructure_full';
}
