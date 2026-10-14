import assert from "node:assert/strict";
import test from "node:test";
import { resolveReportPeriod, shiftReportMonth } from "../lib/report-period.ts";

test("owner reports default to the supplied current resort month", () => {
  assert.deepEqual(resolveReportPeriod({}, "2026-10"), { mode: "month", month: "2026-10", from: "2026-10-01", to: "2026-10-31" });
});

test("monthly reports include the last day and handle leap years and year boundaries", () => {
  assert.equal(resolveReportPeriod({ month: "2028-02" }, "2026-10").to, "2028-02-29");
  assert.equal(resolveReportPeriod({ month: "2027-02" }, "2026-10").to, "2027-02-28");
  assert.equal(resolveReportPeriod({ month: "2026-12" }, "2026-10").to, "2026-12-31");
  assert.equal(shiftReportMonth("2026-12", 1), "2027-01");
  assert.equal(shiftReportMonth("2027-01", -1), "2026-12");
});

test("All dates is explicit and legacy custom date links still work", () => {
  assert.deepEqual(resolveReportPeriod({ month: "all" }, "2026-10"), { mode: "all", month: "all", from: "", to: "" });
  assert.deepEqual(resolveReportPeriod({ from: "2026-07-10", to: "2026-08-15" }, "2026-10"), { mode: "custom", month: "", from: "2026-07-10", to: "2026-08-15" });
});

test("invalid month/date ranges fall back to the current month", () => {
  for (const params of [{ month: "2026-13" }, { from: "2026-02-31" }, { from: "2026-08-10", to: "2026-07-10" }]) {
    assert.equal(resolveReportPeriod(params, "2026-10").month, "2026-10");
  }
});
