import test from "node:test";
import assert from "node:assert/strict";
import {
  loadFavoritePropertyIds,
  persistFavoritePropertyIds,
} from "../src/services/favoriteProperties.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
  };
}

test("loads and persists favorite property IDs", () => {
  const storage = memoryStorage({ "bira-favorite-properties": '["one", "two"]' });
  const ids = loadFavoritePropertyIds(storage);
  assert.deepEqual([...ids], ["one", "two"]);

  ids.add("three");
  assert.equal(persistFavoritePropertyIds(ids, storage), true);
  assert.deepEqual([...loadFavoritePropertyIds(storage)], ["one", "two", "three"]);
});

test("recovers from malformed or unavailable browser storage", () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.deepEqual([...loadFavoritePropertyIds(memoryStorage({
      "bira-favorite-properties": "not-json",
    }))], []);
    assert.equal(persistFavoritePropertyIds(new Set(["one"]), {
      setItem() { throw new Error("storage disabled"); },
    }), false);
  } finally {
    console.warn = originalWarn;
  }
});
