import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const leadIntakeSource = readFileSync(
  resolve(__dirname, "../../supabase/functions/lead-intake/index.ts"),
  "utf8",
);

describe("lead intake characterization", () => {
  it("keeps the current public webhook safety checks", () => {
    expect(leadIntakeSource).toContain('Deno.env.get("WEBHOOK_SHARED_SECRET")');
    expect(leadIntakeSource).toContain('req.headers.get("x-webhook-secret")');
    expect(leadIntakeSource).toContain('skipped: "bad_secret"');
    expect(leadIntakeSource).toContain('req.method !== "POST"');
  });

  it("preserves current lead deduplication rules", () => {
    expect(leadIntakeSource).toContain("thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)");
    expect(leadIntakeSource).toContain('neq("status", "perdido")');
    expect(leadIntakeSource).toContain("cleanPhone.slice(-6)");
    expect(leadIntakeSource).toContain("phoneVariants");
  });

  it("keeps rental leads out of normal sales distribution", () => {
    expect(leadIntakeSource).toContain('transaction_type")');
    expect(leadIntakeSource).toContain('propData?.transaction_type === "Aluguel"');
    expect(leadIntakeSource).toContain('LEAD_RENTAL_AUTO_REDIRECTED');
    expect(leadIntakeSource).toContain("distributed: false");
  });

  it("keeps no-phone leads held in the pool until admin completion", () => {
    expect(leadIntakeSource).toContain("has no phone");
    expect(leadIntakeSource).toContain("LEAD_HELD_NO_PHONE");
    expect(leadIntakeSource).toContain('held_reason: "no_phone"');
  });

  it("classifies rental leads before sales distribution", () => {
    const rentalCheck = leadIntakeSource.indexOf("if (isRentalProperty)");
    const distribution = leadIntakeSource.indexOf('supabase.rpc("auto_distribute_lead"', rentalCheck);

    expect(rentalCheck).toBeGreaterThan(-1);
    expect(distribution).toBeGreaterThan(rentalCheck);
  });
});
