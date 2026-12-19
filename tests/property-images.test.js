import test from "node:test";
import assert from "node:assert/strict";
import {
  createImageSignedUrls,
  successfulSignedImageUrls,
} from "../src/services/storageService.js";

function clientReturning(result) {
  return {
    storage: {
      from: () => ({ createSignedUrls: async () => result }),
    },
  };
}

test("keeps successfully signed images when another image fails", () => {
  const result = successfulSignedImageUrls([
    { path: "property/cover.webp", signedUrl: "https://storage.test/cover" },
    { path: "property/missing.webp", signedUrl: null, error: "Object not found" },
    { path: "property/invalid.webp", signedUrl: null },
  ]);

  assert.deepEqual(result, [
    { path: "property/cover.webp", signedUrl: "https://storage.test/cover" },
  ]);
});

test("returns an empty image list when there are no usable signed URLs", () => {
  assert.deepEqual(successfulSignedImageUrls([]), []);
  assert.deepEqual(successfulSignedImageUrls(null), []);
});

test("public-style signing keeps valid URLs when individual objects fail", async () => {
  const result = await createImageSignedUrls(clientReturning({
    data: [
      { path: "property/cover.webp", signedUrl: "https://storage.test/cover" },
      { path: "property/missing.webp", signedUrl: null, error: "Object not found" },
    ],
    error: null,
  }), ["property/cover.webp", "property/missing.webp"], { allowPartial: true });

  assert.deepEqual(result, [
    { path: "property/cover.webp", signedUrl: "https://storage.test/cover" },
  ]);
});

test("public-style signing degrades to no images when the signing request fails", async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const result = await createImageSignedUrls(clientReturning({
      data: null,
      error: new Error("Storage unavailable"),
    }), ["property/cover.webp"], { allowPartial: true });
    assert.deepEqual(result, []);
  } finally {
    console.warn = originalWarn;
  }
});

test("strict signing still rejects failures for administrative callers", async () => {
  await assert.rejects(
    createImageSignedUrls(clientReturning({
      data: [{ path: "property/missing.webp", signedUrl: null, error: "Object not found" }],
      error: null,
    }), ["property/missing.webp"]),
    /links temporários das imagens/,
  );
});
