import test from "node:test";
import assert from "node:assert/strict";
import { weatherPick } from "../src/genie/weather";

test("weather ideas fall back to meal time for missing or mild weather", () => {
  assert.equal(weatherPick(26, 0), null);
  assert.equal(weatherPick(NaN, 63), null);
  assert.equal(weatherPick(32, 1)?.idea, "A light meal");
  assert.equal(weatherPick(15, 0)?.idea, "Chai");
  assert.equal(weatherPick(22, 61)?.idea, "Samosa");
});
