import { describe, expect, it } from "vitest";

import { gameDateAt, isGameDate } from "@/server/days/calendar";

const at = (iso: string) => gameDateAt(new Date(iso));

describe("gameDateAt", () => {
  it("turns over at midnight Eastern in winter (UTC-5)", () => {
    expect(at("2026-12-06T04:59:59Z")).toBe("2026-12-05");
    expect(at("2026-12-06T05:00:00Z")).toBe("2026-12-06");
  });

  it("turns over at midnight Eastern in summer (UTC-4)", () => {
    expect(at("2026-07-01T03:59:59Z")).toBe("2026-06-30");
    expect(at("2026-07-01T04:00:00Z")).toBe("2026-07-01");
  });

  it("stays at local midnight on the days the clocks change", () => {
    // Clocks spring forward at 2am on 8 March 2026: midnight is still EST.
    expect(at("2026-03-08T04:59:59Z")).toBe("2026-03-07");
    expect(at("2026-03-08T05:00:00Z")).toBe("2026-03-08");
    // And fall back at 2am on 1 November 2026: midnight is still EDT.
    expect(at("2026-11-01T03:59:59Z")).toBe("2026-10-31");
    expect(at("2026-11-01T04:00:00Z")).toBe("2026-11-01");
  });

  it("crosses the year", () => {
    expect(at("2027-01-01T04:59:59Z")).toBe("2026-12-31");
    expect(at("2027-01-01T05:00:00Z")).toBe("2027-01-01");
  });
});

describe("isGameDate", () => {
  it("accepts real calendar dates and rejects malformed ones", () => {
    expect(isGameDate("2026-11-02")).toBe(true);
    expect(isGameDate("2026-02-30")).toBe(false);
    expect(isGameDate("not-a-date")).toBe(false);
    expect(isGameDate(20261102)).toBe(false);
  });
});
