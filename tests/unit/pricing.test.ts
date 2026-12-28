import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRICING_SLABS as slabs,
  monthlyCostPaise,
  reportMonth,
  slabForReport,
  validateSlabs,
} from "../../src/lib/pricing";

describe("monthly marginal report pricing", () => {
  it.each([
    [500, 100],
    [501, 75],
    [2000, 75],
    [2001, 50],
  ])("report %i uses %i paise", (report, rate) => {
    expect(slabForReport(slabs, report).ratePaise).toBe(rate);
  });
  it.each([
    [0, 0n],
    [400, 40000n],
    [500, 50000n],
    [501, 50075n],
    [2000, 162500n],
    [2001, 162550n],
    [2500, 187500n],
  ])("%i reports cost %s paise", (reports, total) => {
    expect(monthlyCostPaise(reports, slabs)).toBe(total);
  });
  it("rolls the month over at IST midnight", () => {
    expect(reportMonth(new Date("2026-11-30T18:29:59.999Z"))).toBe("2026-11");
    expect(reportMonth(new Date("2026-11-30T18:30:00Z"))).toBe("2026-12");
    expect(reportMonth(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01");
  });
  it.each([
    [{ from: 2, to: null, ratePaise: 100 }],
    [
      { from: 1, to: 300, ratePaise: 200 },
      { from: 302, to: null, ratePaise: 100 },
    ],
    [
      { from: 1, to: 300, ratePaise: 200 },
      { from: 300, to: null, ratePaise: 100 },
    ],
    [{ from: 1, to: 300, ratePaise: 200 }],
    [{ from: 1, to: null, ratePaise: -1 }],
    [{ from: 1, to: null, ratePaise: 1.5 }],
    [
      { from: 1, to: null, ratePaise: 200 },
      { from: 2, to: null, ratePaise: 100 },
    ],
  ])("rejects invalid slabs %j", (...value) => {
    // it.each spreads each array into the callback arguments.
    expect(() => validateSlabs(value)).toThrow();
  });
  it("accepts zero rates and rejects invalid report counts", () => {
    expect(validateSlabs([{ from: 1, to: null, ratePaise: 0 }])).toHaveLength(
      1,
    );
    for (const count of [-1, 1.5, NaN, Infinity])
      expect(() => monthlyCostPaise(count, slabs)).toThrow();
  });
});
