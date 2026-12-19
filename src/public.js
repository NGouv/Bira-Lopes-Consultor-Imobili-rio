import { getPublishedProperties, getPublishedPropertyBySlug } from "./services/propertyService.js";
import {
  catalogPageNumbers,
  catalogUrlForPage,
  readCatalogPage,
} from "./services/catalogPagination.js";
import {
  createPublicImageSignedUrls,
  createPublicVideoSignedUrl,
} from "./services/storageService.js";
import { submitLead } from "./services/leadService.js";
import {
  catalogSlug,
  filterPublishedProperties,
  getHomepageProperties,
  isExcludedTestProperty,
} from "./services/propertyFilters.js";
import { montarGaleria } from "./galeria-mosaico.js";
import "./galeria-mosaico.css";
import {
  getInstagramReelEmbedUrl,
  getYouTubeEmbedUrl,
} from "./services/validation.js";
import {
  loadFavoritePropertyIds,
  persistFavoritePropertyIds as saveFavoritePropertyIds,
} from "./services/favoriteProperties.js";
import consultantLogoUrl from "../assets/logo-trans-64.webp";

const WHATSAPP_PHONE = "559888659130";
const SITE_ORIGIN = "https://bira-lopes-consultor.vercel.app";
const PAGE_SIZE = 9;
const propertyTrack = document.querySelector("#property-track");
const catalogFilters = document.querySelector("#catalog-filters");
const detailContent = document.querySelector("#property-detail-content");
const menuToggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#navegacao");
let activeProperty = null;
let catalogPage = 1;
let catalogLoading = false;
let allCatalogProperties = [];
let visibleCatalogCount = PAGE_SIZE;
let turnstileWidgetId = null;
let turnstileToken = "";
const favoritePropertyIds = loadFavoritePropertyIds();

function persistFavoritePropertyIds() {
  saveFavoritePropertyIds(favoritePropertyIds);
}

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value != null) element.textContent = value;
  return element;
}

function locationLabel(property) {
  return [property.bairro, property.cidade, property.estado].filter(Boolean).join(", ");
}

function updateMetaContent(selector, attribute, key, content) {
  let meta = document.head.querySelector(selector);
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute(attribute, key);
    document.head.append(meta);
  }
  meta.content = content;
}

function updatePropertyMetadata(property, requestedSlug) {
  const slug = property.slug || requestedSlug;
  const canonicalUrl = new URL("/imovel", SITE_ORIGIN);
  canonicalUrl.searchParams.set("slug", slug);
  const canonical = document.head.querySelector('link[rel="canonical"]') ||
    document.head.appendChild(document.createElement("link"));
  canonical.rel = "canonical";
  canonical.href = canonicalUrl.href;

  const title = `${property.titulo} | Bira Lopes`;
  const description =
    property.descricao_seo ||
    `${property.titulo} em ${locationLabel(property) || "São Luís, MA"}. Conheça mais com Bira Lopes.`;
  const metaDescription = description.replace(/\s+/g, " ").trim().slice(0, 157).trimEnd();
  const boundedDescription =
    metaDescription.length < description.trim().length
      ? `${metaDescription}...`
      : metaDescription;

  document.title = title;
  updateMetaContent('meta[name="description"]', "name", "description", boundedDescription);
  updateMetaContent('meta[property="og:title"]', "property", "og:title", title);
  updateMetaContent('meta[property="og:description"]', "property", "og:description", boundedDescription);
  updateMetaContent('meta[property="og:url"]', "property", "og:url", canonicalUrl.href);
  updateMetaContent('meta[name="twitter:title"]', "name", "twitter:title", title);
  updateMetaContent('meta[name="twitter:description"]', "name", "twitter:description", boundedDescription);

  const residence = {
    "@type": "Residence",
    name: property.titulo,
  };
  if (property.cidade || property.estado) {
    residence.address = {
      "@type": "PostalAddress",
      ...(property.cidade ? { addressLocality: property.cidade } : {}),
      ...(property.estado ? { addressRegion: property.estado } : {}),
    };
  }
  const listing = {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    name: property.titulo,
    description: boundedDescription,
    url: canonicalUrl.href,
    mainEntity: residence,
  };
  let structuredData = document.querySelector("#property-structured-data");
  if (!structuredData) {
    structuredData = document.createElement("script");
    structuredData.id = "property-structured-data";
    structuredData.type = "application/ld+json";
    document.head.append(structuredData);
  }
  structuredData.textContent = JSON.stringify(listing);
}

function formatPrice(value, purpose) {
  if (value == null) return "Consulte valores";
  const formatted = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(Number(value));
  if (purpose === "aluguel") return `${formatted}/mês`;
  if (purpose === "lancamento") return `A partir de ${formatted}`;
  return formatted;
}

function purposeLabel(purpose) {
  return {
    venda: "Venda",
    aluguel: "Aluguel",
    lancamento: "Lançamento",
  }[purpose] || purpose;
}

function propertyIcon(name) {
  const paths = {
    area: ["M4 4h16v16H4z", "M9 4v4", "M15 4v4", "M4 10h4", "M4 16h4"],
    bedrooms: ["M3 19V5", "M3 15h18v4", "M7 15V9h5a3 3 0 0 1 3 3v3", "M15 11h3a3 3 0 0 1 3 3v1"],
    bathrooms: ["M4 12h16v2a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-2Z", "M7 12V6a2 2 0 0 1 4 0v1"],
    parking: ["M5 17 6.5 9h11l1.5 8", "M4 17h16v3H4z", "M7 13h.01", "M17 13h.01", "M9 12h6a2 2 0 0 0 0-4h-3v8"],
    pin: ["M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z", "M12 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"],
    image: ["M3 4h18v16H3z", "m3 15 5-5 4 4 3-3 6 6", "M8.5 8.5h.01"],
    heart: ["M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"],
  };
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("class", "property-feature-icon");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "1.5");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");
  icon.setAttribute("aria-hidden", "true");
  for (const data of paths[name] || []) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", data);
    icon.append(path);
  }
  return icon;
}

function appendPropertyFeatures(container, property, listClass = "property-card-metrics") {
  const features = [
    ["bedrooms", property.quartos, Number(property.quartos) === 1 ? "quarto" : "quartos"],
    ["bathrooms", property.banheiros, Number(property.banheiros) === 1 ? "banheiro" : "banheiros"],
    ["parking", property.vagas, Number(property.vagas) === 1 ? "vaga" : "vagas"],
  ].filter(([, value]) => value != null && value !== "");

  const list = node("ul", listClass);
  for (const [iconName, value, label] of features) {
    const item = node("li", "property-card-metric");
    item.append(
      propertyIcon(iconName),
      node("span", "", `${value} ${label}`),
    );
    list.append(item);
  }
  if (property.metragem != null && property.metragem !== "") {
    const area = node("li", "property-card-area");
    area.append(
      propertyIcon("area"),
      node(
        "span",
        "",
        `${Number(property.metragem).toLocaleString("pt-BR")} m²`,
      ),
    );
    list.append(area);
  }
  if (list.childElementCount) container.append(list);
}

function setCatalogStatus(message, state = "") {
  const status = document.querySelector("#catalog-status");
  if (!status) return;
  status.textContent = message;
  status.dataset.state = state;
}

function PropertyCardSkeleton() {
  const card = node("div", "property-card-skeleton");
  card.setAttribute("aria-hidden", "true");
  card.append(
    node("span", "property-skeleton-photo"),
    node("span", "property-skeleton-line property-skeleton-title"),
    node("span", "property-skeleton-line property-skeleton-location"),
    node("span", "property-skeleton-line"),
    node("span", "property-skeleton-line property-skeleton-line-short"),
    node("span", "property-skeleton-line property-skeleton-interest"),
    node("span", "property-skeleton-line property-skeleton-footer"),
  );
  return card;
}

function updateCatalogUrl(page, mode = "push") {
  const url = catalogUrlForPage(window.location.href, page);
  window.history[mode === "replace" ? "replaceState" : "pushState"](
    { catalogPage: page },
    "",
    url,
  );
}

function Pagination({ currentPage, totalPages, onPageChange }) {
  const navigation = node("nav", "catalog-pagination");
  navigation.id = "catalog-pagination";
  navigation.setAttribute("aria-label", "Paginação dos imóveis");
  navigation.hidden = totalPages <= 1;
  if (navigation.hidden) return navigation;

  const createPageButton = (page, label = String(page)) => {
    const button = node("button", "catalog-page-button", label);
    button.type = "button";
    button.setAttribute(
      "aria-label",
      label === "Anterior" || label === "Próximo" ? label : `Página ${page}`,
    );
    if (page === currentPage) {
      button.classList.add("is-current");
      button.setAttribute("aria-current", "page");
    }
    button.disabled =
      label === "Anterior"
        ? currentPage === 1
        : label === "Próximo"
          ? currentPage === totalPages
          : page === currentPage;
    button.addEventListener("click", () => onPageChange(page));
    return button;
  };

  navigation.append(createPageButton(currentPage - 1, "Anterior"));
  for (const page of catalogPageNumbers(currentPage, totalPages)) {
    if (page === null) {
      navigation.append(node("span", "catalog-page-ellipsis", "…"));
      continue;
    }
    navigation.append(createPageButton(page));
  }
  navigation.append(createPageButton(currentPage + 1, "Próximo"));
  return navigation;
}

function propertyDetailUrl(property) {
  const url = new URL("/imovel", window.location.origin);
  url.searchParams.set("slug", property.slug);
  if (catalogPage > 1) url.searchParams.set("pagina", String(catalogPage));
  return url.href;
}

function createFavoriteButton(property, className) {
  const propertyId = String(property.id);
  const favoriteButton = node("button", className);
  favoriteButton.type = "button";
  favoriteButton.dataset.propertyId = propertyId;
  const heart = propertyIcon("heart");
  favoriteButton.append(heart);

  const syncFavoriteState = () => {
    const isFavorite = favoritePropertyIds.has(propertyId);
    favoriteButton.setAttribute("aria-pressed", String(isFavorite));
    favoriteButton.setAttribute(
      "aria-label",
      isFavorite
        ? `Remover ${property.titulo} dos favoritos`
        : `Adicionar ${property.titulo} aos favoritos`,
    );
    heart.setAttribute("fill", isFavorite ? "currentColor" : "none");
  };
  syncFavoriteState();
  favoriteButton.addEventListener("click", () => {
    if (favoritePropertyIds.has(propertyId)) favoritePropertyIds.delete(propertyId);
    else favoritePropertyIds.add(propertyId);
    persistFavoritePropertyIds();
    document.querySelectorAll("[data-property-id]").forEach((button) => {
      if (button.dataset.propertyId !== propertyId) return;
      const isFavorite = favoritePropertyIds.has(propertyId);
      button.setAttribute("aria-pressed", String(isFavorite));
      button.setAttribute(
        "aria-label",
        isFavorite
          ? `Remover ${property.titulo} dos favoritos`
          : `Adicionar ${property.titulo} aos favoritos`,
      );
      button.querySelector("svg")?.setAttribute(
        "fill",
        isFavorite ? "currentColor" : "none",
      );
    });
  });
  return favoriteButton;
}

function PropertyCard({ property, coverUrl, imageCount }) {
  const article = node("article", "property-card");
  const detailUrl = propertyDetailUrl(property);

  const photoWrap = node("div", "property-photo-wrap");
  const cardLink = node("a", "property-card-link");
  cardLink.href = detailUrl;
  cardLink.setAttribute("aria-label", `Ver imóvel: ${property.titulo}`);
  if (coverUrl) {
    const image = node("img", "property-photo");
    image.src = coverUrl;
    const location = [property.bairro, property.cidade].filter(Boolean).join(", ");
    image.alt = location
      ? `${property.titulo}, ${location}`
      : property.titulo;
    image.loading = "lazy";
    image.decoding = "async";
    photoWrap.append(image);
  } else {
    photoWrap.append(
      node("span", "property-photo-placeholder", "Imagem não cadastrada"),
    );
  }
  const tags = node("div", "property-tags");
  if (property.destaque) {
    tags.append(node("span", "property-tag property-tag-featured", "Destaque"));
  }
  tags.append(node("span", "property-tag", purposeLabel(property.finalidade)));
  if ((property.video_ativo && property.video_url) || property.reel_url) {
    tags.append(node("span", "property-tag property-tag-video", "▶ Vídeo"));
  }
  photoWrap.append(tags);

  const numericImageCount = Number.isSafeInteger(Number(imageCount))
    ? Number(imageCount)
    : 0;
  const imageBadge = node("span", "property-photo-count");
  imageBadge.setAttribute(
    "aria-label",
    `${numericImageCount} ${numericImageCount === 1 ? "foto" : "fotos"}`,
  );
  imageBadge.append(
    propertyIcon("image"),
    node("span", "", String(numericImageCount)),
  );

  photoWrap.append(imageBadge);

  const copy = node("div", "property-copy");
  const locationText = [property.bairro, property.cidade].filter(Boolean).join(", ");
  if (locationText) {
    const location = node("p", "property-location");
    location.append(
      propertyIcon("pin"),
      node("span", "", locationText),
    );
    copy.append(location);
  }
  const heading = node("h3", "");
  heading.textContent = property.titulo;
  copy.append(heading);
  const featureDetails = node("div", "property-card-details");
  appendPropertyFeatures(featureDetails, property);
  copy.append(
    node("hr", "property-card-divider"),
    featureDetails,
    node("hr", "property-card-divider"),
  );
  const bottom = node("div", "property-bottom");
  const formattedPrice = formatPrice(property.preco, property.finalidade);
  const price = node("strong", "property-price");
  if (property.finalidade === "aluguel" && formattedPrice.endsWith("/mês")) {
    price.append(
      document.createTextNode(formattedPrice.slice(0, -4)),
      node("span", "property-price-period", "/mês"),
    );
  } else {
    price.textContent = formattedPrice;
  }
  bottom.append(price);
  const action = node("span", "property-action", "Ver imóvel →");
  bottom.append(action);
  cardLink.append(photoWrap, copy, bottom);
  article.append(cardLink);
  return article;
}

async function loadFeaturedProperties() {
  if (!propertyTrack || catalogLoading) return;
  catalogLoading = true;
  propertyTrack.dataset.state = "loading";
  propertyTrack.setAttribute("aria-busy", "true");
  propertyTrack.replaceChildren(
    PropertyCardSkeleton(),
    PropertyCardSkeleton(),
    PropertyCardSkeleton(),
  );
  setCatalogStatus("Carregando empreendimentos...", "loading");

  try {
    const featured = await getHomepageProperties(getPublishedProperties);
    propertyTrack.dataset.cardCount = String(featured.length);

    const covers = featured
      .filter((property) => property.cover_storage_path)
      .map((property) => property.cover_storage_path);
    const signed = await createPublicImageSignedUrls(covers);
    const signedByPath = new Map(signed.map((item) => [item.path, item.signedUrl]));

    propertyTrack.replaceChildren();
    for (const property of featured) {
      propertyTrack.append(
        PropertyCard({
          property,
          coverUrl: property.cover_storage_path
            ? signedByPath.get(property.cover_storage_path)
            : null,
          imageCount: property.image_count,
        }),
      );
    }
    propertyTrack.dataset.state = "loaded";
    setCatalogStatus(featured.length ? "" : "No momento, não há imóveis disponíveis para exibir.");
  } catch (error) {
    console.error("Falha ao carregar o catálogo:", error);
    propertyTrack.replaceChildren();
    propertyTrack.dataset.state = "error";

    const message = error?.message || "Erro desconhecido ao consultar o catálogo.";
    const isConfigIssue = /Supabase não configurado|VITE_SUPABASE_URL|VITE_SUPABASE_ANON_KEY/i.test(message);
    const isProjectIssue = /PGRST205|Could not find the table|schema cache|not found/i.test(message);

    setCatalogStatus(
      isConfigIssue
        ? "O catálogo está sem configuração do Supabase no ambiente atual. Verifique VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no deploy."
        : isProjectIssue
          ? "Não foi possível acessar o projeto Supabase correto ou a tabela de imóveis não está disponível. Verifique a URL do projeto e o schema do banco."
          : "Não foi possível carregar os empreendimentos. Tente novamente em instantes.",
      "error",
    );
    const retry = node("button", "button button-dark", "Tentar novamente");
    retry.type = "button";
    retry.addEventListener("click", loadFeaturedProperties);
    propertyTrack.append(retry);
  } finally {
    propertyTrack.setAttribute("aria-busy", "false");
    catalogLoading = false;
  }
}

function catalogFormValues() {
  return new FormData(catalogFilters);
}

function syncCatalogFormFromUrl() {
  const params = new URLSearchParams(window.location.search);
  for (const [name, value] of params) {
    const field = catalogFilters.elements.namedItem(name);
    const normalizedValue = name === "finalidade" && value === "alugar" ? "aluguel" : value;
    if (field instanceof RadioNodeList) {
      const radio = [...field].find((item) => item.value === normalizedValue);
      if (radio) radio.checked = true;
    } else if (field instanceof HTMLElement) {
      field.value = normalizedValue;
    }
  }
}

function updateCatalogFilterUrl() {
  const url = new URL(window.location.href);
  const values = catalogFormValues();
  const keys = [
    "finalidade", "tipo", "bairro", "precoMin", "precoMax",
    "quartos", "vagas", "busca", "ordem",
  ];
  for (const key of keys) url.searchParams.delete(key);
  for (const key of keys) {
    const rawValue = String(values.get(key) ?? "").trim();
    const value = key === "finalidade" && rawValue === "aluguel" ? "alugar" : rawValue;
    if (value && !(key === "ordem" && value === "recentes")) {
      url.searchParams.set(key, value);
    }
  }
  url.searchParams.delete("pagina");
  window.history.pushState({}, "", url);
}

function selectedCatalogProperties() {
  return filterPublishedProperties(allCatalogProperties, Object.fromEntries(catalogFormValues()));
}

function catalogFilterLabels() {
  const values = catalogFormValues();
  const labels = [];
  const purpose = String(values.get("finalidade") || "");
  const purposeLabels = { venda: "Comprar", aluguel: "Alugar" };
  if (purpose) labels.push(["finalidade", purposeLabels[purpose] || purpose]);
  const type = String(values.get("tipo") || "");
  if (type) labels.push(["tipo", type]);
  const neighborhood = document.querySelector("#catalog-neighborhood");
  if (values.get("bairro")) {
    labels.push(["bairro", neighborhood.selectedOptions[0]?.textContent || String(values.get("bairro"))]);
  }
  if (values.get("precoMin")) labels.push(["precoMin", `A partir de R$ ${Number(values.get("precoMin")).toLocaleString("pt-BR")}`]);
  if (values.get("precoMax")) labels.push(["precoMax", `Até R$ ${Number(values.get("precoMax")).toLocaleString("pt-BR")}`]);
  if (values.get("quartos")) labels.push(["quartos", `${values.get("quartos")}+ quartos`]);
  if (values.get("vagas")) labels.push(["vagas", `${values.get("vagas")}+ vagas`]);
  if (values.get("busca")) labels.push(["busca", `Busca: ${values.get("busca")}`]);
  return labels;
}

function clearCatalogFilter(name) {
  const field = catalogFilters.elements.namedItem(name);
  if (field instanceof RadioNodeList) {
    const empty = [...field].find((item) => item.value === "");
    if (empty) empty.checked = true;
  } else if (field instanceof HTMLElement) {
    field.value = "";
  }
}

function renderCatalogFilters() {
  const active = document.querySelector("#catalog-active-filters");
  active.replaceChildren();
  for (const [name, label] of catalogFilterLabels()) {
    const remove = node("button", "catalog-filter-chip", `${label} ×`);
    remove.type = "button";
    remove.setAttribute("aria-label", `Remover filtro ${label}`);
    remove.addEventListener("click", () => {
      clearCatalogFilter(name);
      updateCatalogFilterUrl();
      renderCatalogListing();
    });
    active.append(remove);
  }
}

function renderCatalogListing() {
  if (!catalogFilters || !propertyTrack) return;
  const matches = selectedCatalogProperties();
  const shown = matches.slice(0, visibleCatalogCount);
  const count = document.querySelector("#catalog-count");
  const loadMore = document.querySelector("#catalog-load-more");
  count.textContent = `${matches.length} ${matches.length === 1 ? "imóvel encontrado" : "imóveis encontrados"}`;
  propertyTrack.dataset.cardCount = String(shown.length);
  propertyTrack.replaceChildren();
  for (const property of shown) {
    propertyTrack.append(
      PropertyCard({
        property,
        coverUrl: property.cover_storage_path
          ? catalogImageUrls.get(property.cover_storage_path) || null
          : null,
        imageCount: property.image_count,
      }),
    );
  }
  renderCatalogFilters();
  loadMore.hidden = shown.length >= matches.length || matches.length === 0;
  if (!matches.length) {
    const empty = node("div", "catalog-empty-state");
    empty.append(
      node("p", "", "Nenhum imóvel encontrado com esses filtros."),
    );
    const clear = node("button", "button button-outline", "Limpar filtros");
    clear.type = "button";
    clear.addEventListener("click", clearCatalogFilters);
    const whatsapp = node("a", "button button-dark whatsapp-link", "Falar com o Bira no WhatsApp");
    whatsapp.href = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent("Olá, Bira! Não encontrei o imóvel que procuro e gostaria de ajuda.")}`;
    whatsapp.target = "_blank";
    whatsapp.rel = "noopener noreferrer";
    whatsapp.dataset.analyticsPosition = "catalog_empty";
    empty.append(clear, whatsapp);
    propertyTrack.append(empty);
    setCatalogStatus("");
  } else {
    setCatalogStatus("");
  }
  propertyTrack.dataset.state = "loaded";
  propertyTrack.setAttribute("aria-busy", "false");
}

const catalogImageUrls = new Map();

function clearCatalogFilters() {
  catalogFilters.reset();
  visibleCatalogCount = PAGE_SIZE;
  updateCatalogFilterUrl();
  renderCatalogListing();
}

function closeCatalogFilterPanel() {
  document.querySelector("#catalog-filters").classList.remove("is-open");
  document.querySelector("#catalog-filter-open").setAttribute("aria-expanded", "false");
  document.body.classList.remove("catalog-filters-visible");
}

async function loadAllCatalogProperties() {
  if (!propertyTrack || !catalogFilters || catalogLoading) return;
  catalogLoading = true;
  propertyTrack.dataset.state = "loading";
  propertyTrack.setAttribute("aria-busy", "true");
  propertyTrack.replaceChildren(PropertyCardSkeleton(), PropertyCardSkeleton(), PropertyCardSkeleton());
  setCatalogStatus("Carregando imóveis...", "loading");
  try {
    const first = await getPublishedProperties({ page: 1, pageSize: 24 });
    const properties = [...first.data];
    const pages = Math.ceil(first.count / 24);
    for (let page = 2; page <= pages; page += 1) {
      const result = await getPublishedProperties({ page, pageSize: 24 });
      properties.push(...result.data);
    }
    allCatalogProperties = properties.filter((property) => !isExcludedTestProperty(property));
    const neighborhoods = [...new Set(
      allCatalogProperties.map((property) => property.bairro).filter(Boolean),
    )];
    const neighborhoodSelect = document.querySelector("#catalog-neighborhood");
    for (const name of neighborhoods.sort((a, b) => a.localeCompare(b, "pt-BR"))) {
      const option = node("option", "", name);
      option.value = catalogSlug(name);
      neighborhoodSelect.append(option);
    }
    syncCatalogFormFromUrl();
    const paths = allCatalogProperties
      .map((property) => property.cover_storage_path)
      .filter(Boolean);
    const signed = await createPublicImageSignedUrls(paths);
    for (const image of signed) catalogImageUrls.set(image.path, image.signedUrl);
    renderCatalogListing();
  } catch (error) {
    console.error("Falha ao carregar todos os imóveis:", error);
    setCatalogStatus("Não foi possível carregar os imóveis. Tente novamente em instantes.", "error");
    const retry = node("button", "button button-dark", "Tentar novamente");
    retry.type = "button";
    retry.addEventListener("click", loadAllCatalogProperties);
    propertyTrack.replaceChildren(retry);
  } finally {
    propertyTrack.setAttribute("aria-busy", "false");
    catalogLoading = false;
  }
}

function createWhatsAppLink(message) {
  return `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`;
}

function propertyMessage(property) {
  const url = propertyDetailUrl(property);
  return `Olá, Bira! Gostaria de mais informações sobre ${property.titulo}. ${url}`;
}

function appendDetailFeatures(container, property) {
  const features = [
    ["area", property.metragem != null && `${Number(property.metragem).toLocaleString("pt-BR")} m²`, "Metragem"],
    ["bedrooms", property.quartos, "Quartos"],
    ["bathrooms", property.banheiros, "Banheiros"],
    ["parking", property.vagas, "Vagas"],
  ].filter(([, value]) => value != null && value !== "");

  if (!features.length) return;
  const list = node("ul", "detail-features detail-feature-cards");
  for (const [iconName, value, label] of features) {
    const item = node("li", "detail-feature");
    item.append(
      propertyIcon(iconName),
      node("strong", "", String(value)),
      node("span", "", label),
    );
    list.append(item);
  }
  container.append(list);
}

function createDetailBackLink() {
  const back = node("a", "detail-back-link", "← Voltar aos imóveis");
  const url = new URL("/imoveis", window.location.origin);
  back.href = url.href;
  return back;
}

function createDetailLocation(property) {
  const location = node("p", "detail-location");
  location.append(
    propertyIcon("pin"),
    node("span", "", locationLabel(property) || "Localização não informada"),
  );
  return location;
}

function createDetailPrice(className = "detail-price") {
  const price = node("div", className);
  price.append(
    node("span", "detail-price-label", "Preço"),
    node(
      "strong",
      "property-price",
      formatPrice(activeProperty.preco, activeProperty.finalidade),
    ),
  );
  return price;
}

function currentPropertyUrl() {
  return new URL(window.location.href).href;
}

async function copyPropertyLink(status) {
  const url = currentPropertyUrl();
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
  } else {
    const temporaryInput = node("textarea", "share-copy-input");
    temporaryInput.value = url;
    temporaryInput.setAttribute("readonly", "");
    temporaryInput.style.position = "fixed";
    temporaryInput.style.opacity = "0";
    document.body.append(temporaryInput);
    temporaryInput.select();
    const copied = document.execCommand("copy");
    temporaryInput.remove();
    if (!copied) throw new Error("Não foi possível copiar o link.");
  }
  status.textContent = "Link copiado.";
}

function createShareButton(status) {
  const share = node("button", "detail-icon-button");
  share.type = "button";
  share.setAttribute("aria-label", "Compartilhar imóvel");
  share.append(node("span", "", "↗"));
  share.addEventListener("click", async () => {
    const shareData = {
      title: `${activeProperty.titulo} | Bira Lopes`,
      text: `Confira este imóvel: ${activeProperty.titulo}`,
      url: currentPropertyUrl(),
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (error) {
        if (error?.name !== "AbortError") {
          console.error("Não foi possível compartilhar o imóvel.", error);
          status.textContent = "Não foi possível compartilhar o imóvel.";
        }
      }
      return;
    }
    try {
      await copyPropertyLink(status);
    } catch (error) {
      console.error("Não foi possível copiar o link do imóvel.", error);
      status.textContent = "Não foi possível copiar o link.";
    }
  });
  return share;
}

function createPropertyWhatsAppLink(label, message, className) {
  const link = node("a", `${className} whatsapp-link`, label);
  link.href = createWhatsAppLink(message);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.dataset.analyticsPosition = "property_detail";
  link.dataset.message = message;
  return link;
}

function createPropertyContactCard() {
  const contact = node("aside", "detail-contact-card");
  const identity = node("div", "detail-consultant");
  const logo = node("img", "detail-consultant-logo");
  logo.alt = "Bira Lopes";
  logo.width = 48;
  logo.height = 48;
  logo.loading = "lazy";
  logo.decoding = "async";
  logo.addEventListener(
    "error",
    () => {
      console.warn(
        "Não foi possível carregar a logo do consultor.",
        logo.currentSrc || logo.src,
      );
      const fallback = node("span", "detail-consultant-fallback", "BL");
      fallback.setAttribute("aria-hidden", "true");
      logo.replaceWith(fallback);
    },
    { once: true },
  );
  logo.src = consultantLogoUrl;
  identity.append(
    logo,
    node("div", "detail-consultant-copy"),
  );
  identity.querySelector(".detail-consultant-copy").append(
    node("strong", "", "Bira Lopes"),
    node("span", "", "Consultor imobiliário"),
  );
  contact.append(
    identity,
    node(
      "p",
      "detail-contact-copy",
      "Estou à disposição para ajudar você a conhecer melhor este imóvel.",
    ),
  );

  const baseMessage = propertyMessage(activeProperty);
  contact.append(
    createPropertyWhatsAppLink(
      "Falar no WhatsApp",
      baseMessage,
      "button button-dark detail-contact-primary",
    ),
    createPropertyWhatsAppLink(
      "Agendar visita",
      `Olá, Bira! Gostaria de agendar uma visita para conhecer ${activeProperty.titulo}. ${currentPropertyUrl()}`,
      "button detail-contact-secondary",
    ),
  );
  const phone = node("a", "detail-contact-phone", "+55 (98) 8865-9130");
  phone.href = "tel:+559888659130";
  contact.append(phone);
  return contact;
}

function createDetailVideoSection(property) {
  let videoData = null;
  if (property.video_file_path) {
    videoData = {
      type: "mp4",
      source: property.video_file_url,
      platformUrl: property.reel_url,
    };
  } else if (property.reel_url) {
    try {
      videoData = {
        type: "instagram",
        source: property.reel_url,
        platformUrl: property.reel_url,
        embed: getInstagramReelEmbedUrl(property.reel_url),
      };
    } catch (error) {
      console.error("URL de Reel inválida no cadastro:", error);
      videoData = { type: "instagram", platformUrl: property.reel_url, embed: null };
    }
  } else if (property.video_ativo && property.video_url) {
    try {
      videoData = {
        type: "youtube",
        source: property.video_url,
        platformUrl: property.video_url,
        embed: getYouTubeEmbedUrl(property.video_url),
      };
    } catch (error) {
      console.error("URL de vídeo inválida no cadastro:", error);
      videoData = { type: "youtube", platformUrl: property.video_url, embed: null };
    }
  }
  if (!videoData) return null;

  const section = node("section", "property-video-section");
  const eyebrow = node("p", "eyebrow", "Vídeo");
  const title = node("h2", "", "Conheça este imóvel em vídeo");
  const description = node(
    "p",
    "property-video-description",
    "Veja os detalhes do imóvel e imagine sua próxima visita.",
  );
  const frame = node("div", `property-video-frame property-video-frame-${videoData.type}`);
  const copy = node("div", "property-video-copy");
  const skeleton = node("div", "property-video-skeleton");
  skeleton.setAttribute("aria-hidden", "true");
  skeleton.append(node("span", "", "▶"));
  frame.append(skeleton);

  const poster =
    property.gallery?.find((image) => image.is_cover)?.url ?? property.gallery?.[0]?.url ?? "";
  let media;
  if (videoData.type === "mp4") {
    media = node("video", "property-video property-video-native");
    media.controls = true;
    media.playsInline = true;
    media.preload = "none";
    if (poster) media.poster = poster;
    if (videoData.source) media.dataset.src = videoData.source;
    media.addEventListener("loadeddata", () => {
      skeleton.hidden = true;
    });
  } else if (videoData.embed) {
    media = node(
      "iframe",
      videoData.type === "instagram"
        ? "property-video property-video-instagram"
        : "property-video",
    );
    media.dataset.src = videoData.embed;
    media.width = 360;
    media.height = 640;
    media.setAttribute("scrolling", "no");
    media.style.overflow = "hidden";
    media.title = `${videoData.type === "instagram" ? "Reel" : "Vídeo"}: ${property.titulo}`;
    media.referrerPolicy = "strict-origin-when-cross-origin";
    media.allow =
      "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    media.allowFullscreen = true;
    media.loading = "lazy";
    media.addEventListener("load", () => {
      if (media.dataset.loaded === "true") skeleton.hidden = true;
    });
    if ("ResizeObserver" in window) {
      const resizeObserver = new ResizeObserver(() => {
        media.height = Math.ceil(frame.clientWidth * (16 / 9));
      });
      resizeObserver.observe(frame);
    }
  }

  const fallback = node("p", "detail-video-fallback", "Não foi possível carregar o vídeo.");
  fallback.hidden = true;
  const platformLink = node(
    "a",
    "button button-light",
    videoData.type === "instagram"
      ? "Assistir no Instagram ↗"
      : videoData.type === "youtube"
        ? "Assistir no YouTube ↗"
        : "Assistir no Instagram ↗",
  );
  let platformUrl = "";
  try {
    const sourceUrl = new URL(videoData.platformUrl ?? "");
    const allowedHosts =
      videoData.type === "instagram" || videoData.type === "mp4"
        ? ["instagram.com", "www.instagram.com"]
        : ["youtube.com", "www.youtube.com", "youtu.be", "www.youtu.be"];
    if (sourceUrl.protocol === "https:" && allowedHosts.includes(sourceUrl.hostname)) {
      platformUrl = sourceUrl.href;
    }
  } catch (error) {
    if (videoData.platformUrl) {
      console.error("URL externa de vídeo inválida no cadastro:", error);
    }
  }
  if (platformUrl) {
    platformLink.href = platformUrl;
    platformLink.target = "_blank";
    platformLink.rel = "noopener noreferrer";
  } else {
    platformLink.hidden = true;
  }

  if (media) {
    media.addEventListener("error", () => {
      skeleton.hidden = true;
      fallback.hidden = false;
    });
    frame.append(media);
  } else {
    skeleton.hidden = true;
    fallback.hidden = false;
  }
  if (media && !media.dataset.src) {
    media.remove();
    media = null;
  }
  fallback.hidden = Boolean(media);
  frame.append(fallback);

  const actions = node("div", "property-video-actions");
  actions.append(
    platformLink,
    createPropertyWhatsAppLink(
      "Falar no WhatsApp",
      propertyMessage(property),
      "button button-dark",
    ),
  );
  copy.append(eyebrow, title, description, actions);
  section.append(frame, copy);

  if (media?.dataset.src) {
    const loadMedia = () => {
      if (media.dataset.loaded === "true") return;
      media.dataset.loaded = "true";
      if (media instanceof HTMLVideoElement) {
        media.src = media.dataset.src;
        media.load();
      } else {
        media.src = media.dataset.src;
      }
    };
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer.disconnect();
          loadMedia();
        },
        { rootMargin: "0px" },
      );
      observer.observe(section);
    } else {
      loadMedia();
    }
  }
  return section;
}

async function showPropertyDetail() {
  if (!detailContent) return;

  detailContent.replaceChildren(node("p", "catalog-status", "Carregando empreendimento..."));
  const slug = new URLSearchParams(window.location.search).get("slug");
  if (!slug) {
    renderPropertyNotFound("Este endereço não identifica um empreendimento.");
    return;
  }

  try {
    activeProperty = await getPublishedPropertyBySlug(slug);
    if (!activeProperty || isExcludedTestProperty(activeProperty)) {
      renderPropertyNotFound("Este empreendimento não existe ou não está publicado.");
      return;
    }

    updatePropertyMetadata(activeProperty, slug);

    const paths = (activeProperty.empreendimento_imagens ?? [])
      .sort((a, b) => a.ordem - b.ordem)
      .map((image) => image.storage_path);
    const signed = await createPublicImageSignedUrls(paths);
    const signedByPath = new Map(signed.map((item) => [item.path, item.signedUrl]));
    const galleryImages = (activeProperty.empreendimento_imagens ?? [])
      .sort((a, b) => a.ordem - b.ordem)
      .map((image) => ({ ...image, url: signedByPath.get(image.storage_path) }))
      .filter((image) => image.url);
    activeProperty.gallery = galleryImages;
    if (activeProperty.video_file_path) {
      try {
        activeProperty.video_file_url = await createPublicVideoSignedUrl(activeProperty.video_file_path);
      } catch (error) {
        console.warn("N\u00e3o foi poss\u00edvel carregar o v\u00eddeo deste im\u00f3vel.", error);
        activeProperty.video_file_url = null;
      }
    }

    renderPropertyDetail();
  } catch (error) {
    console.error("Falha ao carregar o empreendimento:", error);
    const message = error?.message || "Erro desconhecido ao consultar o empreendimento.";
    const isConfigIssue = /Supabase não configurado|VITE_SUPABASE_URL|VITE_SUPABASE_ANON_KEY/i.test(message);
    const isProjectIssue = /PGRST205|Could not find the table|schema cache|not found/i.test(message);
    detailContent.replaceChildren(
      node(
        "p",
        "catalog-status",
        isConfigIssue
          ? "Os detalhes deste empreendimento dependem do ambiente do Supabase. Verifique VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY antes do deploy."
          : isProjectIssue
            ? "O projeto Supabase conectado está inconsistente ou a tabela do catálogo não está disponível. Verifique o schema e a URL do projeto."
            : "Não foi possível carregar este empreendimento. Tente novamente em instantes.",
      ),
    );
    const retry = node("button", "button button-dark", "Tentar novamente");
    retry.type = "button";
    retry.addEventListener("click", showPropertyDetail);
    detailContent.append(retry);
  }
}

function renderPropertyNotFound(message) {
  const wrapper = node("div", "property-not-found");
  const back = createDetailBackLink();
  wrapper.append(
    back,
    node("p", "eyebrow", "Empreendimento indisponível"),
    node("h1", "", message),
  );
  detailContent.replaceChildren(wrapper);
}

function renderPropertyDetail() {
  const detail = node("div", "property-detail-content");
  detail.append(createDetailBackLink());
  const heading = node("header", "detail-heading");
  const titleContent = node("div", "detail-title-content");
  const labels = node("div", "detail-labels detail-pills");
  labels.append(
    node("span", "detail-purpose", purposeLabel(activeProperty.finalidade)),
    node("span", "detail-type", activeProperty.tipo),
  );
  titleContent.append(
    labels,
    node("h1", "", activeProperty.titulo),
    createDetailLocation(activeProperty),
  );
  const priceTools = node("div", "detail-price-tools");
  priceTools.append(createDetailPrice("detail-summary-price"));
  const actions = node("div", "detail-icon-actions");
  const shareStatus = node("p", "detail-share-status");
  shareStatus.setAttribute("role", "status");
  shareStatus.setAttribute("aria-live", "polite");
  actions.append(
    createShareButton(shareStatus),
    createFavoriteButton(activeProperty, "detail-icon-button detail-favorite"),
  );
  priceTools.append(actions, shareStatus);
  heading.append(titleContent, priceTools);

  const fotos = [...(activeProperty.gallery ?? [])].sort(
    (a, b) => Number(b.is_cover) - Number(a.is_cover),
  );
  const galeria = montarGaleria(
    fotos,
    activeProperty.titulo,
    locationLabel(activeProperty),
  );

  const contentGrid = node("div", "detail-content-grid");
  const mainContent = node("div", "detail-main-content");
  appendDetailFeatures(mainContent, activeProperty);
  const about = node("section", "detail-about detail-section");
  about.append(
    node("p", "eyebrow", "Sobre o imóvel"),
    node("h2", "", "Um espaço para chamar de seu."),
    node(
      "p",
      "detail-description",
      activeProperty.descricao || "Descrição não informada.",
    ),
  );
  mainContent.append(about);
  contentGrid.append(mainContent, createPropertyContactCard());

  const mobileBar = node("div", "detail-mobile-bar");
  const mobilePrice = createDetailPrice("detail-mobile-price");
  const mobileWhatsapp = createPropertyWhatsAppLink(
    "WhatsApp",
    propertyMessage(activeProperty),
    "button button-dark",
  );
  mobileBar.append(mobilePrice, mobileWhatsapp);

  detail.append(heading, galeria);
  const mediaSection = createDetailVideoSection(activeProperty);
  if (mediaSection) detail.append(mediaSection);
  detail.append(contentGrid, mobileBar);
  detailContent.replaceChildren(detail);
}

function rememberAttribution() {
  const current = new URLSearchParams(window.location.search);
  const keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
  const attribution = {};
  for (const key of keys) {
    attribution[key] = current.get(key) || "";
  }

  try {
    const saved = JSON.parse(sessionStorage.getItem("bira-attribution") || "{}");
    for (const key of keys) {
      if (!attribution[key] && typeof saved[key] === "string") {
        attribution[key] = saved[key];
      }
    }
    attribution.landing_page =
      typeof saved.landing_page === "string" && saved.landing_page
        ? saved.landing_page
        : window.location.href;
    attribution.referrer =
      typeof saved.referrer === "string" ? saved.referrer : document.referrer || "";
    sessionStorage.setItem("bira-attribution", JSON.stringify(attribution));
  } catch (error) {
    console.warn("Não foi possível preservar os parâmetros de origem da visita.", error);
    attribution.landing_page = window.location.href;
    attribution.referrer = document.referrer || "";
  }
  return attribution;
}

function initializeTurnstile() {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const form = document.querySelector("#lead-form");
  const submit = document.querySelector("#lead-submit");
  const note = document.querySelector("#lead-form-note");
  if (!form || !submit || !note) return;
  if (!siteKey) {
    note.textContent =
      "O formulário aguarda configuração de segurança. Você ainda pode entrar em contato pelo WhatsApp.";
    return;
  }

  note.textContent = "Confirme a verificação de segurança para enviar sua mensagem.";
  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  script.async = true;
  script.defer = true;
  script.onload = () => {
    if (!window.turnstile) {
      note.textContent = "Não foi possível carregar a verificação. Tente novamente mais tarde.";
      return;
    }
    turnstileWidgetId = window.turnstile.render("#turnstile-container", {
      sitekey: siteKey,
      callback: (token) => {
        turnstileToken = token;
      },
      "expired-callback": () => {
        turnstileToken = "";
      },
      "error-callback": () => {
        turnstileToken = "";
        note.textContent = "Verificação indisponível. Tente novamente.";
      },
    });
  };
  script.onerror = () => {
    note.textContent = "Não foi possível carregar a verificação de segurança.";
  };
  document.head.append(script);
}

function initializeLeadForm() {
  const form = document.querySelector("#lead-form");
  const submitButton = document.querySelector("#lead-submit");
  const status = document.querySelector("#lead-form-status");
  if (!form || !submitButton || !status) return;

  rememberAttribution();
  const selectedProperty = new URLSearchParams(window.location.search).get("empreendimento");
  if (selectedProperty) {
    form.elements.namedItem("empreendimento_id").value = selectedProperty;
    form.elements.namedItem("tipo_interesse").value = "empreendimento";
  }
  initializeTurnstile();
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (!turnstileToken) {
      status.textContent = "Marque a caixa 'Confirme que é humano' para enviar";
      return;
    }

    const values = new FormData(form);
    const attribution = rememberAttribution();
    const lead = {
      nome: values.get("nome"),
      telefone: values.get("telefone"),
      email: values.get("email"),
      tipo_interesse: values.get("tipo_interesse"),
      mensagem: values.get("mensagem"),
      empreendimento_id: values.get("empreendimento_id") || null,
      ...attribution,
      landing_page: attribution.landing_page,
      referrer: attribution.referrer || null,
    };

    submitButton.disabled = true;
    status.textContent = "Enviando sua mensagem...";
    try {
      await submitLead(lead, turnstileToken, values.get("website"));
      try {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ event: "generate_lead", form_id: "lead-form" });
      } catch (error) {
        console.error("Falha ao registrar conversão de lead:", error);
      }
      form.reset();
      status.textContent = "Mensagem enviada. Obrigado pelo contato!";
      if (window.turnstile && turnstileWidgetId != null) {
        window.turnstile.reset(turnstileWidgetId);
      }
      turnstileToken = "";
    } catch (error) {
      console.error("Falha ao enviar mensagem de contato:", error);
      status.textContent =
        error?.message || "Não foi possível enviar. Seus dados continuam no formulário.";
      if (window.turnstile && turnstileWidgetId != null) {
        window.turnstile.reset(turnstileWidgetId);
      }
      turnstileToken = "";
    } finally {
      submitButton.disabled = false;
    }
  });
}

if (propertyTrack && catalogFilters) {
  const filterPanel = catalogFilters;
  document.querySelector("#catalog-filter-open").addEventListener("click", () => {
    filterPanel.classList.add("is-open");
    document.body.classList.add("catalog-filters-visible");
    document.querySelector("#catalog-filter-open").setAttribute("aria-expanded", "true");
    document.querySelector("#catalog-filter-close").focus();
  });
  document.querySelector("#catalog-filter-close").addEventListener("click", closeCatalogFilterPanel);
  document.querySelector("#catalog-filter-apply").addEventListener("click", () => {
    updateCatalogFilterUrl();
    visibleCatalogCount = PAGE_SIZE;
    renderCatalogListing();
    closeCatalogFilterPanel();
  });
  filterPanel.addEventListener("submit", (event) => {
    event.preventDefault();
    updateCatalogFilterUrl();
    visibleCatalogCount = PAGE_SIZE;
    renderCatalogListing();
    closeCatalogFilterPanel();
  });
  filterPanel.addEventListener("reset", () => {
    window.setTimeout(() => {
      visibleCatalogCount = PAGE_SIZE;
      updateCatalogFilterUrl();
      renderCatalogListing();
    });
  });
  document.querySelector("#catalog-load-more").addEventListener("click", () => {
    visibleCatalogCount += PAGE_SIZE;
    renderCatalogListing();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && filterPanel.classList.contains("is-open")) {
      closeCatalogFilterPanel();
      document.querySelector("#catalog-filter-open").focus();
    }
  });
  window.addEventListener("popstate", () => {
    for (const field of filterPanel.querySelectorAll("input, select")) {
      if (field.type === "radio") field.checked = field.value === "";
      else field.value = "";
    }
    syncCatalogFormFromUrl();
    visibleCatalogCount = PAGE_SIZE;
    renderCatalogListing();
  });
  loadAllCatalogProperties();
} else if (propertyTrack) {
  catalogPage = readCatalogPage(window.location.search);
  loadFeaturedProperties();
}
if (detailContent) showPropertyDetail();
rememberAttribution();
initializeLeadForm();

window.addEventListener(
  "scroll",
  () => {
    const header = document.querySelector(".site-header");
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 24);
  },
  { passive: true },
);

if (menuToggle && navigation) {
  const closeNavigation = () => {
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Abrir menu");
    navigation.classList.remove("is-open");
  };

  menuToggle.addEventListener("click", () => {
    const isExpanded = menuToggle.getAttribute("aria-expanded") === "true";
    if (isExpanded) {
      closeNavigation();
      return;
    }
    menuToggle.setAttribute("aria-expanded", "true");
    menuToggle.setAttribute("aria-label", "Fechar menu");
    navigation.classList.add("is-open");
  });

  navigation.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) closeNavigation();
  });

  document.addEventListener("click", (event) => {
    if (
      menuToggle.getAttribute("aria-expanded") === "true" &&
      event.target instanceof Node &&
      !menuToggle.contains(event.target) &&
      !navigation.contains(event.target)
    ) {
      closeNavigation();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || menuToggle.getAttribute("aria-expanded") !== "true") return;
    closeNavigation();
    menuToggle.focus();
  });
}

document.addEventListener("click", (event) => {
  const whatsappLink =
    event.target instanceof Element
      ? event.target.closest(".whatsapp-link, a[href*='wa.me/']")
      : null;
  if (!whatsappLink) return;

  const eventData = {
    event: "whatsapp_click",
    page_path: window.location.pathname,
    page_type: detailContent ? "property_detail" : catalogFilters ? "catalog" : "home",
    button_position: whatsappLink.dataset.analyticsPosition || "unspecified",
  };
  if (detailContent && activeProperty) {
    eventData.property_id = activeProperty.id;
    eventData.property_slug = activeProperty.slug;
  }
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(eventData);

  if (!whatsappLink.matches(".whatsapp-link")) return;
  event.preventDefault();
  window.open(
    createWhatsAppLink(
      whatsappLink.dataset.message ||
        "Olá, Bira! Gostaria de conversar sobre imóveis em São Luís.",
    ),
    "_blank",
    "noopener,noreferrer",
  );
});

const footerYear = document.querySelector("#footer-year");
if (footerYear) {
  const currentYear = new Date().getFullYear();
  footerYear.textContent = String(currentYear);
  footerYear.dateTime = String(currentYear);
}
