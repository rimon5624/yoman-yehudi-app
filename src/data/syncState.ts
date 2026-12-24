import type { SyncOp } from './types';
/** 'waiting' – not sent yet; 'failed' – gave up after several attempts; null – nothing pending. */
export function syncStateOf(eventId: string, queue: SyncOp[]): 'waiting' | 'failed' | null {
  const op = queue.find(q => q.eventId === eventId && q.op !== 'delete');
  return !op ? null : op.failed ? 'failed' : 'waiting';
}
