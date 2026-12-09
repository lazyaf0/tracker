import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoGetDashboard, demoParseText, demoReset } from "./demo";
import { trackerDateKey } from "./date";

const store = new Map<string, string>();
const localStorageMock: Storage = {
  get length() {
    return store.size;
  },
  clear: () => store.clear(),
  getItem: (key) => store.get(key) ?? null,
  key: (index) => Array.from(store.keys())[index] ?? null,
  removeItem: (key) => {
    store.delete(key);
  },
  setItem: (key, value) => {
    store.set(key, value);
  }
};

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", localStorageMock);
  demoReset();
});

describe("demo ingredient memory", () => {
  it("resolves eggs, egg whites and chapatis with their own portions", () => {
    const items = demoParseText("5 whole eggs and 3 egg whites and 3 chapatis");

    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ quantity: 5, unit: "egg", grams: 250 });
    expect(items[1]).toMatchObject({ quantity: 3, unit: "egg", grams: 99 });
    expect(items[2]).toMatchObject({ quantity: 3, unit: "piece", grams: 180 });
    expect(items[0].name).toContain("Eggs");
    expect(items[1].name).toContain("Egg whites");
    expect(items[2].name).toContain("Chapati");
    expect(new Set(items.map((item) => item.per100g.calories)).size).toBe(3);
  });

  it("splits two ingredients written without 'and'", () => {
    const items = demoParseText("2 eggs 3 chappatis");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ quantity: 2, grams: 100 });
    expect(items[1]).toMatchObject({ quantity: 3, grams: 180 });
  });

  it("does not fuzzy-match chicken bone in to chicken breast", () => {
    const items = demoParseText("200 gm chicken bone in");
    expect(items).toHaveLength(1);
    expect(items[0].name.toLowerCase()).not.toContain("breast");
    expect(items[0]).toMatchObject({ grams: 200 });
    expect(items[0].confidence).toBeLessThan(0.65);
  });

  it("keeps the seeded day at the screenshot total", () => {
    const today = trackerDateKey(new Date(), "Asia/Kolkata", 6);
    const dashboard = demoGetDashboard(today);
    expect(dashboard.totals.calories).toBeCloseTo(1004, 5);
    expect(dashboard.totals.carbs).toBeCloseTo(106, 0);
    expect(dashboard.totals.protein).toBeCloseTo(85, 0);
    expect(dashboard.totals.fat).toBeCloseTo(29, 0);
  });
});
