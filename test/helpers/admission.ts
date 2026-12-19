import { readBackupMetadata } from '../../src/modules/instances/backup-metadata.js';
import { NodeScheduler } from '../../src/modules/instances/node-scheduler.js';
import type { NodeCapacity } from '../../src/modules/runtime/fleet.js';

/** A real scheduler with room for the stated workload, independent of the legacy beta setting. */
export function admission(nodeId: string, plan: NodeCapacity, count: number) {
  const fleet = {
    placementNodes: () => [{
      id: nodeId, cpuMillis: count * plan.cpuMillis, memoryMb: count * plan.memoryMb,
      storageMb: (count + 1) * plan.storageMb,
    }],
    backup: readBackupMetadata,
  };
  return { fleet, placement: new NodeScheduler(fleet.placementNodes) };
}
