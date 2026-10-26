import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const unmountCallbacks: Array<() => void> = [];
vi.mock("vue", () => ({
  onUnmounted: (cb: () => void) => unmountCallbacks.push(cb),
}));

import { usePolling } from "./usePolling";

class FakeDocument extends EventTarget {
  hidden = false;
}

describe("usePolling", () => {
  let documentStub: FakeDocument;

  beforeEach(() => {
    vi.useFakeTimers();
    documentStub = new FakeDocument();
    vi.stubGlobal("document", documentStub);
  });

  afterEach(() => {
    while (unmountCallbacks.length) unmountCallbacks.pop()?.();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("waits for an async poll to finish before scheduling the next one", async () => {
    let finish!: () => void;
    const poll = vi.fn(
      () => new Promise<void>((resolve) => {
        finish = resolve;
      })
    );
    const handle = usePolling(poll, 1_000);

    handle.start();
    expect(poll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(poll).toHaveBeenCalledTimes(1);

    finish();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(999);
    expect(poll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(poll).toHaveBeenCalledTimes(2);
  });

  it("pauses while hidden and refreshes immediately when visible again", async () => {
    const poll = vi.fn();
    const handle = usePolling(poll, 1_000);

    documentStub.hidden = true;
    handle.start();
    expect(poll).not.toHaveBeenCalled();

    documentStub.hidden = false;
    documentStub.dispatchEvent(new Event("visibilitychange"));
    expect(poll).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(poll).toHaveBeenCalledTimes(2);
  });
});
