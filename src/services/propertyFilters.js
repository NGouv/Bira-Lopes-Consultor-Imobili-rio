export function catalogSlug(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function isExcludedTestProperty(property) {
  return property.titulo?.trim().toLocaleLowerCase("pt-BR") === "teste" &&
    property.bairro?.trim().toLocaleLowerCase("pt-BR") === "teste";
}

export function selectHomepageProperties(properties) {
  const eligible = properties.filter((property) => !isExcludedTestProperty(property));
  const featured = eligible.filter((property) => property.destaque === true);
  return (featured.length ? featured : eligible).slice(0, 6);
}

export async function getHomepageProperties(fetchPublishedProperties) {
  const result = await fetchPublishedProperties({ page: 1, pageSize: 24 });
  return selectHomepageProperties(result.data);
}

function numericValue(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function filterPublishedProperties(properties, filters) {
  const purpose = filters.finalidade === "alugar" ? "aluguel" : filters.finalidade;
  const type = catalogSlug(filters.tipo);
  const neighborhood = String(filters.bairro || "");
  const priceMin = numericValue(filters.precoMin);
  const priceMax = numericValue(filters.precoMax);
  const bedrooms = numericValue(filters.quartos);
  const parking = numericValue(filters.vagas);
  const search = catalogSlug(filters.busca);

  const filtered = properties.filter((property) => {
    if (isExcludedTestProperty(property)) return false;
    if (
      purpose &&
      property.finalidade !== purpose &&
      !(purpose === "venda" && property.finalidade === "lancamento")
    ) return false;
    if (type && catalogSlug(property.tipo) !== type) return false;
    if (neighborhood && catalogSlug(property.bairro) !== neighborhood) return false;
    const price = numericValue(property.preco);
    if (priceMin != null && (price == null || price < priceMin)) return false;
    if (priceMax != null && (price == null || price > priceMax)) return false;
    if (bedrooms != null && (numericValue(property.quartos) ?? 0) < bedrooms) return false;
    if (parking != null && (numericValue(property.vagas) ?? 0) < parking) return false;
    if (search && !catalogSlug(`${property.titulo} ${property.bairro}`).includes(search)) {
      return false;
    }
    return true;
  });

  const order = filters.ordem || "recentes";
  filtered.sort((left, right) => {
    if (order === "menor-preco" || order === "maior-preco") {
      const direction = order === "menor-preco" ? 1 : -1;
      const leftPrice = numericValue(left.preco);
      const rightPrice = numericValue(right.preco);
      if (leftPrice == null) return rightPrice == null ? 0 : 1;
      if (rightPrice == null) return -1;
      return direction * (leftPrice - rightPrice);
    }
    if (order === "maior-area") {
      return (numericValue(right.metragem) ?? 0) - (numericValue(left.metragem) ?? 0);
    }
    return new Date(right.created_at || 0) - new Date(left.created_at || 0);
  });
  return filtered;
}
