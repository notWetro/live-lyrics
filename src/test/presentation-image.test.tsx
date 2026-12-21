import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pendingStorage = vi.hoisted(() => new Map<string, (val: string | null) => void>());
const store = vi.hoisted(() => new Map<string, string>());

vi.mock("@/services", () => ({
  services: {
    storage: {
      get: (key: string) =>
        store.has(key)
          ? Promise.resolve(store.get(key) ?? null)
          : new Promise<string | null>((resolve) => {
              pendingStorage.set(key, resolve);
            }),
      set: async (key: string, value: string) => {
        store.set(key, value);
      },
      remove: async (key: string) => {
        store.delete(key);
      },
    },
  },
}));

import { PresentationImage } from "@/components/output/PresentationImage";
import { clearPresentationRenderCache, usePresentations } from "@/state/presentations";

const originalDecode = HTMLImageElement.prototype.decode;

beforeEach(() => {
  store.clear();
  pendingStorage.clear();
  clearPresentationRenderCache();
  usePresentations.setState({ metas: {}, pages: {} });
});

afterEach(() => {
  HTMLImageElement.prototype.decode = originalDecode;
});

describe("PresentationImage double-buffering", () => {
  it("keeps the previous slide visible while the next slide loads and decodes, then promotes the same DOM node", async () => {
    const decodeResolvers = new Map<string, () => void>();
    HTMLImageElement.prototype.decode = function decodeMock(this: HTMLImageElement) {
      return new Promise<void>((resolve) => {
        decodeResolvers.set(this.getAttribute("src") ?? "", resolve);
      });
    };

    usePresentations.setState({
      metas: {},
      pages: { "deck:0": "data:slide-0" },
    });

    const { container, rerender } = render(
      <PresentationImage presentation={{ id: "deck", page: 0 }} />,
    );

    const imgs0 = container.querySelectorAll("img");
    expect(imgs0).toHaveLength(1);
    expect(imgs0[0]?.getAttribute("src")).toBe("data:slide-0");
    expect(imgs0[0]?.style.zIndex).toBe("1");

    // Advance to slide 1 before it has been loaded from storage:
    // slide 0 MUST remain visible on top (never flash to an empty black placeholder).
    rerender(<PresentationImage presentation={{ id: "deck", page: 1 }} />);
    const imgsWaitingStorage = container.querySelectorAll("img");
    expect(imgsWaitingStorage).toHaveLength(1);
    expect(imgsWaitingStorage[0]?.getAttribute("src")).toBe("data:slide-0");
    expect(imgsWaitingStorage[0]?.style.zIndex).toBe("1");

    // Deliver slide 1 from storage: slide 1 mounts underneath (zIndex 0) while slide 0 stays on top (zIndex 1).
    await act(async () => {
      pendingStorage.get("live-lyrics-presentation:deck:page:1")?.("data:slide-1");
      await Promise.resolve();
    });

    const imgsDecoding = container.querySelectorAll("img");
    expect(imgsDecoding).toHaveLength(2);
    expect(imgsDecoding[0]?.getAttribute("src")).toBe("data:slide-0");
    expect(imgsDecoding[0]?.style.zIndex).toBe("1");
    const incomingNode = imgsDecoding[1];
    expect(incomingNode?.getAttribute("src")).toBe("data:slide-1");
    expect(incomingNode?.style.zIndex).toBe("0");

    // Finish decoding slide 1: the exact same DOM <img> element is promoted to zIndex 1 and slide 0 is removed.
    await act(async () => {
      decodeResolvers.get("data:slide-1")?.();
      await Promise.resolve();
    });

    const imgsPromoted = container.querySelectorAll("img");
    expect(imgsPromoted).toHaveLength(1);
    expect(imgsPromoted[0]).toBe(incomingNode);
    expect(imgsPromoted[0]?.getAttribute("src")).toBe("data:slide-1");
    expect(imgsPromoted[0]?.style.zIndex).toBe("1");
  });

  it("ignores stale decode completions during rapid slide stepping", async () => {
    const decodeResolvers = new Map<string, () => void>();
    HTMLImageElement.prototype.decode = function decodeMock(this: HTMLImageElement) {
      return new Promise<void>((resolve) => {
        decodeResolvers.set(this.getAttribute("src") ?? "", resolve);
      });
    };

    usePresentations.setState({
      metas: {},
      pages: {
        "deck:0": "data:slide-0",
        "deck:1": "data:slide-1",
        "deck:2": "data:slide-2",
      },
    });

    const { container, rerender } = render(
      <PresentationImage presentation={{ id: "deck", page: 0 }} />,
    );

    // Click Next twice rapidly before slide 1 finishes decoding.
    rerender(<PresentationImage presentation={{ id: "deck", page: 1 }} />);
    rerender(<PresentationImage presentation={{ id: "deck", page: 2 }} />);

    // Stale slide 1 decode resolves first: must NOT overwrite slide 0 or hijack slide 2.
    await act(async () => {
      decodeResolvers.get("data:slide-1")?.();
      await Promise.resolve();
    });
    const midImgs = Array.from(container.querySelectorAll("img"));
    expect(midImgs.map((el) => el.getAttribute("src"))).toEqual(["data:slide-0", "data:slide-2"]);

    // Slide 2 decode resolves: cleanly promotes to slide 2.
    await act(async () => {
      decodeResolvers.get("data:slide-2")?.();
      await Promise.resolve();
    });
    const finalImgs = container.querySelectorAll("img");
    expect(finalImgs).toHaveLength(1);
    expect(finalImgs[0]?.getAttribute("src")).toBe("data:slide-2");
    expect(finalImgs[0]?.style.zIndex).toBe("1");
  });
});
