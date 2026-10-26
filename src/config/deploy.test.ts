import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import deploy from "../../config/deploy.json";
import {
  fetchLatestFrom,
  UpdateConfigError,
} from "../../mobile/src/core/update";
import { manualTunnelPortBase, meshPortBase, requirePort } from "./deploy";

describe("deploy config", () => {
  it("keeps the desktop manual tunnel base on the documented profile", () => {
    expect(manualTunnelPortBase).toBe(deploy.manualTunnelPortBase);
    expect(meshPortBase).toBe(deploy.meshPortBase);
    expect(Math.abs(meshPortBase - manualTunnelPortBase)).toBeGreaterThanOrEqual(64);
  });

  it("keeps desktop and mobile update endpoints as two different lists", () => {
    const tauri = JSON.parse(
      readFileSync(new URL("../../src-tauri/tauri.conf.json", import.meta.url), "utf8"),
    ) as { plugins: { updater: { endpoints: string[] } } };
    expect(tauri.plugins.updater.endpoints).toEqual(deploy.desktopUpdateEndpoints);
    expect(deploy.mobileUpdateEndpoints).not.toEqual(deploy.desktopUpdateEndpoints);
    expect(deploy.desktopUpdateEndpoints.length).toBeGreaterThan(0);
  });

  it("rejects a zero port instead of treating it as a usable default", () => {
    expect(() => requirePort("manualTunnelPortBase", 0)).toThrow(/1 到 65535/);
  });

  it("reports a bad mobile update list before trying later endpoints", async () => {
    const calls: string[] = [];
    await expect(
      fetchLatestFrom(["https://", "https://updates.example/latest.json"], async (url) => {
        calls.push(url);
        return { version: "9", versionCode: 9, url };
      }),
    ).rejects.toBeInstanceOf(UpdateConfigError);
    expect(calls).toEqual([]);
  });

  it("keeps a network failure on a valid endpoint from hiding the next one", async () => {
    const found = await fetchLatestFrom(
      ["https://updates.example/a.json", "https://updates.example/b.json"],
      async (url) => (url.endsWith("/b.json") ? { version: "9", versionCode: 9, url } : null),
    );
    expect(found?.url).toBe("https://updates.example/b.json");
  });
});
