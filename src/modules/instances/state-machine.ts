import type { InstanceStatus } from '@prisma/client';

const T: Record<InstanceStatus, readonly InstanceStatus[]> = {
  PENDING: ['PROVISIONING', 'FAILED'],
  PROVISIONING: ['CONFIGURING', 'FAILED'],
  CONFIGURING: ['STARTING', 'FAILED'],
  STARTING: ['ACTIVE', 'DEGRADED', 'FAILED'],
  ACTIVE: ['DEGRADED', 'STOPPING', 'STARTING', 'DELETING', 'UPGRADING'],
  DEGRADED: ['ACTIVE', 'STOPPING', 'STARTING', 'DELETING', 'UPGRADING'],
  STOPPING: ['STOPPED'],
  STOPPED: ['STARTING', 'DELETING', 'UPGRADING'],
  UPGRADING: ['ACTIVE', 'DEGRADED', 'STOPPED'],
  FAILED: ['PROVISIONING', 'DELETING'],
  DELETING: ['DELETED'],
  DELETED: [],
};

export function canTransition(from: InstanceStatus, to: InstanceStatus): boolean {
  return T[from].includes(to);
}
