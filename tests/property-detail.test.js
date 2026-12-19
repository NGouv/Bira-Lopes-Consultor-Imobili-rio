import test from "node:test";
import assert from "node:assert/strict";
import { getPublishedPropertyBySlug } from "../src/services/propertyService.js";

function mockClient({ property = null, error = null } = {}) {
  const query = { filters: {}, orders: [], columns: "" };
  return {
    query,
    from(table) {
      assert.equal(table, "empreendimentos");
      return {
        select(columns) {
          query.columns = columns;
          return this;
        },
        eq(column, value) {
          query.filters[column] = value;
          return this;
        },
        order(column, options) {
          query.orders.push({ column, options });
          return this;
        },
        async maybeSingle() {
          if (error) return { data: null, error };
          if (!property || property.slug !== query.filters.slug ||
            property.status !== query.filters.status) {
            return { data: null, error: null };
          }
          return { data: property, error: null };
        },
      };
    },
  };
}

const publishedProperty = {
  id: "property-id",
  slug: "tete",
  status: "publicado",
  titulo: "Tete",
  empreendimento_imagens: [
    { id: "image-id", storage_path: "property/cover.webp", ordem: 0, is_cover: true },
  ],
};

test("loads a published property using the exact URL slug and image relation", async () => {
  const client = mockClient({ property: publishedProperty });

  const result = await getPublishedPropertyBySlug("tete", { client });

  assert.equal(result, publishedProperty);
  assert.equal(client.query.filters.slug, "tete");
  assert.equal(client.query.filters.status, "publicado");
  assert.match(client.query.columns, /empreendimento_imagens\(id,storage_path,ordem,is_cover\)/);
});

test("returns null for a slug that does not exist", async () => {
  const result = await getPublishedPropertyBySlug("inexistente", {
    client: mockClient({ property: publishedProperty }),
  });

  assert.equal(result, null);
});

test("does not return an unpublished property", async () => {
  const draft = { ...publishedProperty, status: "rascunho" };
  const result = await getPublishedPropertyBySlug("tete", {
    client: mockClient({ property: draft }),
  });

  assert.equal(result, null);
});

test("propagates Supabase query errors instead of treating them as not found", async () => {
  const queryError = Object.assign(new Error("permission denied"), { code: "42501" });
  await assert.rejects(
    getPublishedPropertyBySlug("tete", { client: mockClient({ error: queryError }) }),
    (error) => error === queryError,
  );
});
