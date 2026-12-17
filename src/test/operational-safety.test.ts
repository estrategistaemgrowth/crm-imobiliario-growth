import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");

function readProjectFile(path: string) {
  return readFileSync(resolve(root, path), "utf8");
}

describe("operational safety guardrails", () => {
  it("does not pin Linux-only native packages as runtime dependencies", () => {
    const pkg = JSON.parse(readProjectFile("package.json")) as {
      dependencies?: Record<string, string>;
    };

    expect(pkg.dependencies).not.toHaveProperty("@rollup/rollup-linux-x64-musl");
    expect(pkg.dependencies).not.toHaveProperty("@swc/core-linux-x64-musl");
  });

  it("keeps verify_jwt=false functions explicitly reviewed", () => {
    const config = readProjectFile("supabase/config.toml");
    const reviewedFunctions = [
      "imoview-sync-activities",
      "zapi-admin",
      "zapi-webhook",
      "imoview-sync",
      "ai-property-advisor",
      "ai-lead-analyzer",
      "send-rental-notification",
      "backfill-campaign-tags",
      "imoview-import-leads",
      "imoview-sync-properties",
      "imoview-sync-catchup",
      "meta-sync-catalog",
      "notify-agent-whatsapp",
      "send-push",
      "send-captacao-notification",
      "resolve-lid-phones",
      "imoview-pre-distribute",
    ].sort();

    const exposedFunctions = [...config.matchAll(/\[functions\.([^\]]+)\]\s+verify_jwt\s*=\s*false/g)]
      .map((match) => match[1])
      .sort();

    expect(exposedFunctions).toEqual(reviewedFunctions);
  });
});
