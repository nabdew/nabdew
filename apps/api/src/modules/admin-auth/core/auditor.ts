import type { AuditSink } from './store';
import type { AuditEntry, RequestContext } from './types';

export type Auditor = (
  event: AuditEntry['event'],
  outcome: AuditEntry['outcome'],
  ctx: RequestContext,
  detail?: Partial<AuditEntry>
) => Promise<void>;

/**
 * Audit writer shared by the session and reauthentication services. A failing
 * audit store is reported but never turns into an authorization decision.
 */
export function createAuditor(
  sink: AuditSink,
  now: () => Date,
  onError: (error: unknown) => void = () => undefined
): Auditor {
  return async (event, outcome, ctx, detail = {}) => {
    try {
      await sink.record({
        event,
        outcome,
        ipAddress: ctx.ip,
        userAgent: ctx.userAgent,
        ...detail,
        at: now()
      });
    } catch (error) {
      onError(error);
    }
  };
}
