import test from "node:test";
import assert from "node:assert/strict";
import {
  catalogPageNumbers,
  catalogUrlForPage,
  readCatalogPage,
} from "../src/services/catalogPagination.js";

test("reads only positive safe page numbers from the URL", () => {
  assert.equal(readCatalogPage("?pagina=3"), 3);
  assert.equal(readCatalogPage("?pagina=0"), 1);
  assert.equal(readCatalogPage("?pagina=-2"), 1);
  assert.equal(readCatalogPage("?pagina=1.5"), 1);
  assert.equal(readCatalogPage("?pagina=9007199254740992"), 1);
});

test("shows nearby page numbers with ellipses for large catalogs", () => {
  assert.deepEqual(catalogPageNumbers(2, 3), [1, 2, 3]);
  assert.deepEqual(catalogPageNumbers(5, 10), [1, null, 4, 5, 6, null, 10]);
  assert.deepEqual(catalogPageNumbers(1, 0), []);
});

test("updates the page query while retaining attribution and section anchors", () => {
  const secondPage = catalogUrlForPage(
    "https://example.test/?utm_source=site#contato",
    2,
  );
  assert.equal(secondPage.searchParams.get("pagina"), "2");
  assert.equal(secondPage.pathname, "/");
  assert.equal(secondPage.searchParams.get("utm_source"), "site");
  assert.equal(secondPage.hash, "#contato");

  const firstPage = catalogUrlForPage(secondPage, 1);
  assert.equal(firstPage.searchParams.has("pagina"), false);
  assert.equal(firstPage.searchParams.get("utm_source"), "site");
  assert.equal(firstPage.hash, "#contato");
});
