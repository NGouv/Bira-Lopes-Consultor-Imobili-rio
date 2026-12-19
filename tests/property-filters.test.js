import test from "node:test";
import assert from "node:assert/strict";
import {
  catalogSlug,
  filterPublishedProperties,
  getHomepageProperties,
  isExcludedTestProperty,
  selectHomepageProperties,
} from "../src/services/propertyFilters.js";

const properties = [
  {
    id: "1",
    titulo: "Apartamento na Ponta d'Areia",
    tipo: "Apartamento",
    finalidade: "aluguel",
    bairro: "Ponta d'Areia",
    preco: 2700,
    quartos: 2,
    vagas: 1,
    metragem: 75,
    created_at: "2026-01-01",
  },
  {
    id: "2",
    titulo: "Casa no Calhau",
    tipo: "Casa",
    finalidade: "venda",
    bairro: "Calhau",
    preco: 850000,
    quartos: 3,
    vagas: 2,
    metragem: 180,
    created_at: "2026-02-01",
  },
  { id: "3", titulo: "Teste", bairro: "Teste", finalidade: "venda" },
  { id: "4", titulo: "Teste", bairro: "Calhau", finalidade: "venda" },
];

test("normalizes accent marks and excludes only the exact test property", () => {
  assert.equal(catalogSlug("Ponta d'Areia"), "ponta-d-areia");
  assert.equal(isExcludedTestProperty(properties[2]), true);
  assert.equal(isExcludedTestProperty(properties[3]), false);
});

test("filters by shareable rental purpose, neighborhood, and numeric range", () => {
  const result = filterPublishedProperties(properties, {
    finalidade: "alugar",
    bairro: "ponta-d-areia",
    precoMin: "2000",
    precoMax: "3000",
  });
  assert.deepEqual(result.map((property) => property.id), ["1"]);
});

test("includes launches when the buyer selects purchase", () => {
  const launch = { id: "6", finalidade: "lancamento", titulo: "Lançamento", bairro: "Calhau" };
  assert.deepEqual(
    filterPublishedProperties([...properties, launch], { finalidade: "venda" })
      .map((property) => property.id),
    ["2", "4", "6"],
  );
});

test("sorts by price while keeping properties with no price last", () => {
  const result = filterPublishedProperties(
    [...properties, { id: "5", titulo: "Imóvel sem preço", bairro: "Renascença" }],
    { ordem: "menor-preco" },
  );
  assert.deepEqual(result.map((property) => property.id), ["1", "2", "4", "5"]);
});

test("homepage prefers highlighted published results and keeps the six-card limit", () => {
  const properties = Array.from({ length: 8 }, (_, index) => ({
    id: String(index + 1),
    titulo: `Imóvel ${index + 1}`,
    destaque: index < 7,
  }));
  properties.push({ id: "test", titulo: "Teste", bairro: "Teste", destaque: true });

  assert.deepEqual(
    selectHomepageProperties(properties).map((property) => property.id),
    ["1", "2", "3", "4", "5", "6"],
  );
});

test("homepage falls back to eligible published results when none are highlighted", () => {
  const properties = [
    { id: "1", titulo: "Apartamento", destaque: false },
    { id: "2", titulo: "Casa", destaque: false },
    { id: "test", titulo: "Teste", bairro: "Teste", destaque: false },
  ];

  assert.deepEqual(
    selectHomepageProperties(properties).map((property) => property.id),
    ["1", "2"],
  );
});

test("homepage has no cards when there are no eligible published properties", () => {
  assert.deepEqual(selectHomepageProperties([]), []);
  assert.deepEqual(selectHomepageProperties([
    { id: "test", titulo: "Teste", bairro: "Teste", destaque: false },
  ]), []);
});

test("homepage query failures remain errors instead of becoming an empty result", async () => {
  const queryError = Object.assign(new Error("permission denied"), { code: "42501" });
  await assert.rejects(
    getHomepageProperties(async () => { throw queryError; }),
    (error) => error === queryError,
  );
});
