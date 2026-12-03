export function readCatalogPage(search) {
  const rawPage = new URLSearchParams(search).get("pagina");
  if (!rawPage || !/^[1-9]\d*$/.test(rawPage)) return 1;

  const page = Number(rawPage);
  return Number.isSafeInteger(page) ? page : 1;
}

export function catalogPageNumbers(currentPage, totalPages) {
  if (totalPages < 1) return [];
  const pages =
    totalPages <= 7
      ? Array.from({ length: totalPages }, (_, index) => index + 1)
      : [...new Set([1, currentPage - 1, currentPage, currentPage + 1, totalPages])]
          .filter((page) => page >= 1 && page <= totalPages)
          .sort((left, right) => left - right);

  const visiblePages = [];
  let previousPage = 0;
  for (const page of pages) {
    if (page - previousPage > 1) visiblePages.push(null);
    visiblePages.push(page);
    previousPage = page;
  }
  return visiblePages;
}

export function catalogUrlForPage(currentUrl, page) {
  const url = new URL(currentUrl);
  if (page > 1) {
    url.searchParams.set("pagina", String(page));
    url.hash = "imoveis";
  } else {
    url.searchParams.delete("pagina");
  }
  return url;
}
