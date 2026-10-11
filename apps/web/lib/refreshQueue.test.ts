import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRefreshQueue } from "./refreshQueue";

function deferred(): { promise: Promise<void>; resolve: () => void; reject: (e: unknown) => void } {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("createRefreshQueue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("coalesces scrub requests into a single load", async () => {
    const load = vi.fn().mockResolvedValue(undefined);
    const queue = createRefreshQueue({ load, minIntervalMs: 1500, debounceMs: 300 });

    queue.request();
    queue.request();
    queue.request();
    expect(load).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(300);
    expect(load).toHaveBeenCalledTimes(1);

    queue.request();
    await vi.advanceTimersByTimeAsync(299);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("never runs two loads at the same time", async () => {
    const first = deferred();
    const load = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    const queue = createRefreshQueue({ load, minIntervalMs: 0, debounceMs: 0 });

    queue.requestIfDue();
    await flushMicrotasks();
    expect(load).toHaveBeenCalledTimes(1);
    expect(queue.inFlight).toBe(true);

    queue.request();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(queue.inFlight).toBe(true);

    first.resolve();
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    expect(queue.inFlight).toBe(false);
  });

  it("collapses every request that arrives mid-flight into one follow-up", async () => {
    const first = deferred();
    const load = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    const queue = createRefreshQueue({ load, minIntervalMs: 0, debounceMs: 0 });

    queue.requestIfDue();
    await flushMicrotasks();
    queue.request();
    queue.request();
    queue.request();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);

    first.resolve();
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);

    queue.request();
    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("rate-limits playback with minIntervalMs", async () => {
    const load = vi.fn().mockResolvedValue(undefined);
    const queue = createRefreshQueue({ load, minIntervalMs: 1500, debounceMs: 300 });

    queue.requestIfDue();
    await flushMicrotasks();
    expect(load).toHaveBeenCalledTimes(1);

    queue.requestIfDue();
    await flushMicrotasks();
    expect(load).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1500);
    queue.requestIfDue();
    await flushMicrotasks();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps working after a load rejects", async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue(undefined);
    const queue = createRefreshQueue({ load, minIntervalMs: 0, debounceMs: 0 });

    queue.requestIfDue();
    await flushMicrotasks();
    expect(load).toHaveBeenCalledTimes(1);
    expect(queue.inFlight).toBe(false);

    queue.requestIfDue();
    await flushMicrotasks();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("an immediate request skips the debounce delay", async () => {
    const load = vi.fn().mockResolvedValue(undefined);
    const queue = createRefreshQueue({ load, minIntervalMs: 1500, debounceMs: 0 });

    queue.request();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
