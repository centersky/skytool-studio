import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmergencyOperationTracker, isAbortError } from './emergencyOperationState';

test('emergency operation tracker prevents outdated failed requests from reporting errors after a newer operation succeeds', () => {
  const tracker = createEmergencyOperationTracker();
  const staleOp = tracker.begin();
  assert.equal(tracker.isCurrent(staleOp), true);

  // Newer conversion/inspection starts: aborts stale op and advances generation.
  const currentOp = tracker.begin();
  assert.equal(staleOp.controller.signal.aborted, true);
  assert.equal(tracker.isCurrent(staleOp), false);
  assert.equal(tracker.isCurrent(currentOp), true);

  // Even if staleOp rejects with a non-AbortError (e.g. a delayed 404 after response.text()),
  // it must NOT overwrite emergencyError.
  assert.equal(tracker.shouldReportError(staleOp, new Error('API endpoint not found')), false);

  // Genuine error on the active request IS still reported.
  assert.equal(tracker.shouldReportError(currentOp, new Error('Missing base YFT')), true);
  // Explicit AbortError on active request is suppressed.
  assert.equal(tracker.shouldReportError(currentOp, new DOMException('Cancelled', 'AbortError')), false);

  // Releasing currentOp leaves latestId intact, and cancelAll invalidates in-flight handles.
  tracker.release(currentOp);
  assert.equal(tracker.isCurrent(currentOp), true);
  tracker.cancelAll();
  assert.equal(tracker.isCurrent(currentOp), false);
  assert.equal(tracker.shouldReportError(currentOp, new Error('Late failure')), false);
});

test('isAbortError detects DOMException and Node ABORT_ERR reliably', () => {
  assert.equal(isAbortError(new DOMException('aborted', 'AbortError')), true);
  assert.equal(isAbortError({ code: 'ABORT_ERR' }), true);
  assert.equal(isAbortError(new Error('API endpoint not found')), false);
  assert.equal(isAbortError(null), false);
});
