/**
 * Monotonic request tracker for Emergency Lights async operations.
 * Ensures stale, superseded, or aborted requests can never overwrite state
 * or restore outdated errors after a newer operation starts or succeeds.
 */

export interface EmergencyOperationHandle {
  readonly id: number;
  readonly controller: AbortController;
}

export interface EmergencyOperationTracker {
  /** Abort any prior active operation and mint a new monotonic handle. */
  begin(): EmergencyOperationHandle;
  /** True only while this handle is still the latest active non-aborted operation. */
  isCurrent(handle: EmergencyOperationHandle): boolean;
  /** True when an error from this handle should be displayed to the user. */
  shouldReportError(handle: EmergencyOperationHandle, error: unknown): boolean;
  /** Release the active controller reference if this handle still owns it. */
  release(handle: EmergencyOperationHandle): void;
  /** Abort any currently active operation and advance the sequence counter. */
  cancelAll(): void;
  /** Latest sequence number (for diagnostics/testing). */
  readonly latestId: number;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown; code?: unknown };
  return candidate.name === 'AbortError' || candidate.code === 'ABORT_ERR';
}

export function createEmergencyOperationTracker(): EmergencyOperationTracker {
  let seq = 0;
  let active: EmergencyOperationHandle | null = null;

  return {
    get latestId() {
      return seq;
    },
    begin(): EmergencyOperationHandle {
      active?.controller.abort();
      seq += 1;
      const handle: EmergencyOperationHandle = {
        id: seq,
        controller: new AbortController(),
      };
      active = handle;
      return handle;
    },
    isCurrent(handle: EmergencyOperationHandle): boolean {
      return !handle.controller.signal.aborted && handle.id === seq;
    },
    shouldReportError(handle: EmergencyOperationHandle, error: unknown): boolean {
      if (isAbortError(error)) return false;
      return !handle.controller.signal.aborted && handle.id === seq;
    },
    release(handle: EmergencyOperationHandle): void {
      if (active === handle) {
        active = null;
      }
    },
    cancelAll(): void {
      active?.controller.abort();
      active = null;
      seq += 1;
    },
  };
}
