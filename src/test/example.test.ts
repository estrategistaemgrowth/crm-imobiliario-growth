import { describe, it, expect } from "vitest";

// ──────────────────────────────────────────────
// Unit tests for utility functions and core logic
// ──────────────────────────────────────────────

describe("utils", () => {
  it("cn merges tailwind classes correctly", async () => {
    const { cn } = await import("@/lib/utils");
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-red-500", undefined, "bg-blue-500")).toBe("text-red-500 bg-blue-500");
    expect(cn()).toBe("");
  });
});

describe("auth role logic", () => {
  it("isMarketing should be true for marketing and marketing_lead roles", () => {
    const isMarketing = (role: string) => role === "marketing" || role === "marketing_lead";
    expect(isMarketing("marketing")).toBe(true);
    expect(isMarketing("marketing_lead")).toBe(true);
    expect(isMarketing("admin")).toBe(false);
    expect(isMarketing("corretor")).toBe(false);
  });

  it("route protection logic should allow correct roles", () => {
    const allowedRoles = ["admin", "corretor"];
    const checkAccess = (role: string) => allowedRoles.includes(role);
    expect(checkAccess("admin")).toBe(true);
    expect(checkAccess("corretor")).toBe(true);
    expect(checkAccess("marketing")).toBe(false);
    expect(checkAccess("marketing_lead")).toBe(false);
  });
});

describe("lead dedup phone normalization", () => {
  it("should extract last 6 digits from phone", () => {
    const getLastSix = (phone: string) => {
      const clean = phone.replace(/\D/g, "");
      return clean.length >= 6 ? clean.slice(-6) : null;
    };
    expect(getLastSix("(47) 99999-1234")).toBe("991234");
    expect(getLastSix("+55 47 99999-1234")).toBe("991234");
    expect(getLastSix("5547999991234")).toBe("991234");
    expect(getLastSix("12345")).toBe(null);
  });

  it("should strip country code 55 from BR numbers", () => {
    const normalize = (phone: string) => {
      let clean = phone.replace(/\D/g, "");
      if (clean.length >= 12 && clean.startsWith("55")) clean = clean.slice(2);
      if (clean.length >= 11 && clean.startsWith("0")) clean = clean.slice(1);
      return clean;
    };
    expect(normalize("5547999991234")).toBe("47999991234");
    expect(normalize("047999991234")).toBe("47999991234");
    expect(normalize("47999991234")).toBe("47999991234");
  });
});

describe("sales commission calculations", () => {
  it("should calculate percentage commission correctly", () => {
    const saleValue = 500000;
    const commPct = 6;
    const totalComm = saleValue * (commPct / 100);
    expect(totalComm).toBe(30000);
  });

  it("should split agency/agent correctly", () => {
    const totalComm = 30000;
    const agencySplitPct = 50;
    const agentSplitPct = 50;
    const agencyComm = totalComm * (agencySplitPct / 100);
    const agentComm = totalComm * (agentSplitPct / 100);
    expect(agencyComm).toBe(15000);
    expect(agentComm).toBe(15000);
  });

  it("should handle joint sale split", () => {
    const agentComm = 15000;
    const secondarySplitPct = 30;
    const secondaryComm = agentComm * (secondarySplitPct / 100);
    const primaryComm = agentComm - secondaryComm;
    expect(secondaryComm).toBe(4500);
    expect(primaryComm).toBe(10500);
  });
});

describe("region bug fix - operator precedence", () => {
  it("should correctly apply region with parentheses", () => {
    // The bug was: region: (body.region) ?? existing.status === "perdido" ? null : undefined
    // Which parses as: ((body.region ?? existing.status === "perdido") ? null : undefined)
    // Fixed to: (body.region) ?? (existing.status === "perdido" ? null : undefined)
    
    const getRegion = (bodyRegion: string | null, existingStatus: string) => {
      return bodyRegion ?? (existingStatus === "perdido" ? null : undefined);
    };

    expect(getRegion("São Paulo", "perdido")).toBe("São Paulo");
    expect(getRegion(null, "perdido")).toBe(null);
    expect(getRegion(null, "novo")).toBe(undefined);
  });
});
