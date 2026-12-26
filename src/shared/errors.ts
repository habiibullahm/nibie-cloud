export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400, 'validation_error');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'not_found');
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = 'conflict') {
    super(message, 409, code);
  }
}

/** A pre-upgrade volume backup could not be created or verified. No tenant container was changed. */
export class ImageBackupError extends AppError {
  constructor(message = 'Image pre-upgrade backup failed') {
    super(message, 500, 'image_backup_failed');
  }
}

/** Restoring a verified pre-upgrade backup into the tenant volume failed. */
export class ImageRestoreError extends AppError {
  constructor(message = 'Image pre-upgrade backup restore failed') {
    super(message, 500, 'image_restore_failed');
  }
}

export class RuntimeUnavailableError extends AppError {
  constructor(message = 'Runtime is temporarily unavailable') {
    super(message, 503, 'runtime_unavailable');
  }
}

/** The runtime agent answered the ready handshake with an unsupported protocol version. */
export class RuntimeAgentOutdatedError extends RuntimeUnavailableError {
  constructor() {
    super('Runtime agent is outdated');
  }
}

/** An existing tenant volume has no disk quota while quotas are enforced; it must never run unbounded. */
export class VolumeQuotaMissingError extends AppError {
  constructor(message = 'Tenant volume has no disk quota') {
    super(message, 409, 'volume_quota_missing');
  }
}

/**
 * The tenant network does not carry the bridge name the host egress ruleset matches (an old network, or
 * a name collision), so enforcing the policy is impossible. Docker cannot rename a bridge in place:
 * delete and reprovision.
 */
export class NetworkPolicyMissingError extends AppError {
  constructor(message = 'Tenant network does not match the egress policy') {
    super(message, 409, 'network_policy_missing');
  }
}

/** One opaque error for every authentication failure: no detail from the token or the library. */
export class UnauthorizedError extends AppError {
  constructor() {
    super('Unauthorized', 401, 'unauthorized');
  }
}

/** The identity provider's key set could not be fetched: our side or theirs, not the caller's token. */
export class AuthUnavailableError extends AppError {
  constructor() {
    super('Authentication is temporarily unavailable', 503, 'auth_unavailable');
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string, code = 'forbidden') {
    super(message, 403, code);
  }
}

export class BetaFullError extends AppError {
  constructor() {
    super('The free plan is full right now. Try again later or choose a paid plan.', 409, 'beta_full');
  }
}

export class CapacityFullError extends AppError {
  constructor() {
    super('Nibie Cloud is at capacity right now. Please try again later.', 409, 'capacity_full');
  }
}

/** The plan's stock (set by an admin) is used up. Other plans may still be for sale. */
export class PlanSoldOutError extends AppError {
  constructor() {
    super('This plan is sold out right now. Please pick another plan or try again later.', 409, 'plan_sold_out');
  }
}

export class InstanceLimitError extends AppError {
  constructor() {
    super('Instance limit reached for this account', 409, 'instance_limit_reached');
  }
}

/** The account already had its one free trial (an instance on the free plan), also if that instance was deleted. */
export class FreeTrialUsedError extends AppError {
  constructor() {
    super('This account has already used its free trial. Choose a paid plan to continue.', 409, 'free_trial_used');
  }
}

/** No new free trial starts any more (`FREE_TRIAL_CLOSES_AT`). Trials that already run are not affected. */
export class FreeTrialClosedError extends AppError {
  constructor() {
    super('New free trials are closed. Choose a paid plan to continue.', 409, 'free_trial_closed');
  }
}

/** The free trial of this instance has ended: it comes back only through a paid plan. */
export class FreeTrialEndedError extends AppError {
  constructor() {
    super('The free trial of this instance has ended. Upgrade to a paid plan to keep it running.', 409, 'free_trial_ended');
  }
}

/** Redis cannot be reached, so the operation was not accepted and nothing changed. */
export class QueueUnavailableError extends AppError {
  constructor() {
    super('Job queue is temporarily unavailable', 503, 'queue_unavailable');
  }
}

/** A customer-supplied URL resolved to, or redirected to, an address the control plane must never reach. */
export class OutboundBlockedError extends AppError {
  constructor() {
    super('The address is not allowed', 400, 'outbound_blocked');
  }
}

/** An outbound call failed. `reason` is coarse on purpose: no URL, address, header or body detail. */
export class OutboundFailedError extends AppError {
  constructor(readonly reason: 'timeout' | 'too_large' | 'unreachable' | 'redirect') {
    super('The remote service could not be reached', 502, 'outbound_failed');
  }
}

/** No key-encryption key is configured, so credentials can be neither stored nor read. */
export class SecretsUnavailableError extends AppError {
  constructor() {
    super('Secret storage is not configured', 503, 'secrets_unavailable');
  }
}

/** The payment provider could not be reached or timed out. Nothing was charged; the caller may retry. */
export class PaymentProviderUnavailableError extends AppError {
  constructor() {
    super('The payment provider is temporarily unavailable', 503, 'payment_provider_unavailable');
  }
}

/** The payment provider answered but refused the request. The message is fixed on purpose: no provider text is passed on. */
export class PaymentProviderRejectedError extends AppError {
  constructor() {
    super('The payment provider rejected the request', 502, 'payment_provider_rejected');
  }
}

/** NibieRouter could not be reached, timed out, or refused the call. Fixed text on purpose: no router message is passed on. */
export class RouterUnavailableError extends AppError {
  constructor(readonly reason: 'unreachable' | 'rejected' | 'unexpected' | 'busy' = 'unreachable') {
    super('The AI router is temporarily unavailable', 503, 'router_unavailable');
  }
}
