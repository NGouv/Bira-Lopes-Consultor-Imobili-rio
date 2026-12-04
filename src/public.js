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
import { montarGaleria } from "./galeria-mosaico.js";
import "./galeria-mosaico.css";
import {
  getInstagramReelEmbedUrl,
  getYouTubeEmbedUrl,
} from "./services/validation.js";
import consultantLogoUrl from "../assets/logo-trans-64.webp";

const WHATSAPP_PHONE = "559888659130";
const SITE_ORIGIN = "https://bira-lopes-consultor.vercel.app";
const PAGE_SIZE = 9;
const FAVORITES_STORAGE_KEY = "bira-property-favorites";
const propertyTrack = document.querySelector("#property-track");
const detailContent = document.querySelector("#property-detail-content");
const menuToggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#navegacao");
let activeProperty = null;
let catalogPage = 1;
let catalogLoading = false;
let turnstileWidgetId = null;
let turnstileToken = "";
const favoritePropertyIds = readFavoritePropertyIds();

function readFavoritePropertyIds() {
  try {
    const stored = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (stored === null) return new Set();
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed) || parsed.some((id) => typeof id !== "string")) {
      throw new TypeError("A lista de imóveis favoritos está inválida.");
    }
    return new Set(parsed);
  } catch (error) {
    console.warn("Não foi possível carregar os imóveis favoritos.", error);
    return new Set();
  }
}

function persistFavoritePropertyIds() {
  try {
    window.localStorage.setItem(
      FAVORITES_STORAGE_KEY,
      JSON.stringify([...favoritePropertyIds]),
    );
  } catch (error) {
    console.error("Não foi possível salvar os imóveis favoritos.", error);
  }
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
  const canonicalUrl = new URL("/imovel.html", SITE_ORIGIN);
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

  if (features.length) {
    const list = node("ul", listClass);
    for (const [iconName, value, label] of features) {
      const item = node("li", "property-card-metric");
      item.append(
        propertyIcon(iconName),
        node("span", "", `${value} ${label}`),
      );
      list.append(item);
    }
    container.append(list);
  }

  if (property.metragem != null && property.metragem !== "") {
    const area = node("p", "property-card-area");
    area.append(
      propertyIcon("area"),
      node(
        "span",
        "",
        `${Number(property.metragem).toLocaleString("pt-BR")} m²`,
      ),
    );
    container.append(area);
  }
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
  const url = new URL("imovel.html", window.location.href);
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
  const photoLink = node("a", "property-photo-link");
  photoLink.href = detailUrl;
  photoLink.setAttribute("aria-label", `Ver imóvel: ${property.titulo}`);
  if (coverUrl) {
    const image = node("img", "property-photo");
    image.src = coverUrl;
    const location = [property.bairro, property.cidade].filter(Boolean).join(", ");
    image.alt = location
      ? `${property.titulo}, ${location}`
      : property.titulo;
    image.loading = "lazy";
    image.decoding = "async";
    photoLink.append(image);
  } else {
    photoLink.append(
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
  photoLink.append(tags);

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

  const favoriteButton = createFavoriteButton(property, "property-favorite");
  photoWrap.append(photoLink, imageBadge, favoriteButton);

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
  const titleLink = node("a", "", property.titulo);
  titleLink.href = detailUrl;
  heading.append(titleLink);
  copy.append(heading);
  const featureDetails = node("div", "property-card-details");
  appendPropertyFeatures(featureDetails, property);
  copy.append(
    node("hr", "property-card-divider"),
    featureDetails,
    node("hr", "property-card-divider"),
  );
  const interestLink = createPropertyWhatsAppLink(
    "Tenho interesse ↗",
    propertyMessage(property),
    "property-interest-link",
  );
  interestLink.dataset.analyticsPosition = "property_catalog";
  copy.append(interestLink);

  const bottom = node("div", "property-bottom");
  bottom.append(
    node("strong", "property-price", formatPrice(property.preco, property.finalidade)),
  );
  const action = node("a", "property-action", "Ver imóvel →");
  action.href = detailUrl;
  action.setAttribute("aria-label", `Ver imóvel: ${property.titulo}`);
  bottom.append(action);
  article.append(photoWrap, copy, bottom);
  return article;
}

async function loadCatalog(
  page = catalogPage,
  { historyMode = "push" } = {},
) {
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
  const paginationContainer = document.querySelector("#catalog-pagination");
  if (paginationContainer) paginationContainer.hidden = true;

  try {
    let result = await getPublishedProperties({ page, pageSize: PAGE_SIZE });
    const totalPages = Math.max(1, Math.ceil(result.count / PAGE_SIZE));
    if (page > totalPages) {
      page = totalPages;
      result = await getPublishedProperties({ page, pageSize: PAGE_SIZE });
      historyMode = "replace";
    }
    catalogPage = result.page;
    propertyTrack.dataset.cardCount = String(result.data.length);
    updateCatalogUrl(catalogPage, historyMode);

    const covers = result.data
      .filter((property) => property.cover_storage_path)
      .map((property) => property.cover_storage_path);
    const signed = await createPublicImageSignedUrls(covers);
    const signedByPath = new Map(signed.map((item) => [item.path, item.signedUrl]));

    propertyTrack.replaceChildren();
    for (const property of result.data) {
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
    if (result.data.length === 0) {
      setCatalogStatus(
        page > 1
          ? "Não há mais empreendimentos nesta página."
          : "No momento, não há empreendimentos publicados.",
      );
    } else {
      setCatalogStatus("");
    }

    if (paginationContainer) {
      paginationContainer.replaceWith(
        Pagination({
          currentPage: result.page,
          totalPages,
          onPageChange: (nextPage) => loadCatalog(nextPage),
        }),
      );
      const currentPagination = document.querySelector("#catalog-pagination");
      if (currentPagination) currentPagination.id = "catalog-pagination";
    }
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
    retry.addEventListener("click", () => loadCatalog(page, { historyMode: "replace" }));
    propertyTrack.append(retry);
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
  const url = new URL("index.html", window.location.href);
  const page = new URLSearchParams(window.location.search).get("pagina");
  if (page && Number.isSafeInteger(Number(page)) && Number(page) > 1) {
    url.searchParams.set("pagina", page);
  }
  url.hash = "imoveis";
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
    if (!activeProperty) {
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
      activeProperty.video_file_url = await createPublicVideoSignedUrl(activeProperty.video_file_path);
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
        submit.disabled = false;
      },
      "expired-callback": () => {
        turnstileToken = "";
        submit.disabled = true;
      },
      "error-callback": () => {
        turnstileToken = "";
        submit.disabled = true;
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
      status.textContent = "Conclua a verificação de segurança antes de enviar.";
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
      submitButton.disabled = !turnstileToken;
    }
  });
}

if (propertyTrack) {
  catalogPage = readCatalogPage(window.location.search);
  loadCatalog(catalogPage, { historyMode: "replace" });
  window.addEventListener("popstate", () => {
    loadCatalog(readCatalogPage(window.location.search), { historyMode: "replace" });
  });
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
    page_type: detailContent ? "property_detail" : "home",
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
