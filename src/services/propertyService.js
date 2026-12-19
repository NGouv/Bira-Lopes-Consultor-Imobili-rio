import { getPublicSupabaseClient } from "../config/supabaseClient.js";
import { validatePropertySlug } from "./validation.js";

const PAGE_SIZE_DEFAULT = 9;
const PAGE_SIZE_MAX = 24;
const PROPERTY_BASE_COLUMNS = [
  "id",
  "titulo",
  "slug",
  "descricao",
  "tipo",
  "finalidade",
  "bairro",
  "cidade",
  "estado",
  "metragem",
  "quartos",
  "banheiros",
  "vagas",
  "preco",
  "destaque",
  "descricao_seo",
  "video_url",
  "video_ativo",
  "created_at",
].join(",");

const PROPERTY_OPTIONAL_MEDIA_COLUMNS = ["reel_url", "video_file_path"];
const PROPERTY_COLUMNS = [PROPERTY_BASE_COLUMNS, ...PROPERTY_OPTIONAL_MEDIA_COLUMNS].join(",");

function isMissingOptionalMediaColumn(error) {
  const message = `${error?.message ?? ""} ${error?.details ?? ""}`;
  return ["42703", "PGRST204"].includes(error?.code) &&
    PROPERTY_OPTIONAL_MEDIA_COLUMNS.some((column) => message.includes(column));
}

async function selectProperties(query) {
  const result = await query(PROPERTY_COLUMNS);
  if (!result.error) return result;
  if (!isMissingOptionalMediaColumn(result.error)) throw result.error;
  console.warn("Optional property media columns are missing; retrying without them.", result.error);
  const fallback = await query(PROPERTY_BASE_COLUMNS);
  if (fallback.error) throw fallback.error;
  return fallback;
}

export async function getPublishedProperties({ page = 1, pageSize = PAGE_SIZE_DEFAULT } = {}) {
  if (!Number.isSafeInteger(page) || page < 1) {
    throw new RangeError("A página deve ser um inteiro positivo.");
  }
  if (
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > PAGE_SIZE_MAX
  ) {
    throw new RangeError(`O tamanho da página deve estar entre 1 e ${PAGE_SIZE_MAX}.`);
  }

  const client = getPublicSupabaseClient();
  const from = (page - 1) * pageSize;
  const query = (columns) => client
    .from("empreendimentos")
    .select(columns, { count: "exact" })
    .eq("status", "publicado")
    .order("destaque", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + pageSize - 1);
  const { data, count } = await selectProperties(query);

  if (data.length === 0) {
    return { data: [], count: count ?? 0, page, pageSize };
  }

  const propertyIds = data.map((property) => property.id);
  const { data: images, error: imagesError } = await client
    .from("empreendimento_imagens")
    .select("empreendimento_id,storage_path,is_cover,ordem")
    .in("empreendimento_id", propertyIds)
    .order("ordem", { ascending: true });

  if (imagesError) {
    console.warn("Could not load property images; continuing with property cards.", imagesError);
  }

  const imagesByProperty = new Map();
  for (const image of images ?? []) {
    const propertyImages = imagesByProperty.get(image.empreendimento_id) ?? [];
    propertyImages.push(image);
    imagesByProperty.set(image.empreendimento_id, propertyImages);
  }

  return {
    data: data.map((property) => {
      const propertyImages = imagesByProperty.get(property.id) ?? [];
      const cover =
        propertyImages.find((image) => image.is_cover) ?? propertyImages[0];
      return {
        ...property,
        cover_storage_path: cover?.storage_path ?? null,
        image_count: propertyImages.length,
      };
    }),
    count: count ?? 0,
    page,
    pageSize,
  };
}

export async function getPublishedPropertyBySlug(slug, { client = getPublicSupabaseClient() } = {}) {
  validatePropertySlug(slug);

  const query = (columns, withImages = true) => {
    let request = client
      .from("empreendimentos")
      .select(withImages
        ? `${columns},empreendimento_imagens(id,storage_path,ordem,is_cover)`
        : columns)
      .eq("slug", slug)
      .eq("status", "publicado");
    if (withImages) {
      request = request.order("ordem", {
        ascending: true,
        referencedTable: "empreendimento_imagens",
      });
    }
    return request.maybeSingle();
  };
  try {
    const { data } = await selectProperties((columns) => query(columns));
    return data;
  } catch (error) {
    const message = `${error?.message ?? ""} ${error?.details ?? ""}`;
    if (!message.includes("empreendimento_imagens") ||
      !["PGRST200", "PGRST201", "PGRST205"].includes(error?.code)) {
      throw error;
    }
    console.warn("Property image relation is unavailable; loading property details without its gallery.", error);
    const { data } = await selectProperties((columns) => query(columns, false));
    return data ? { ...data, empreendimento_imagens: [] } : data;
  }
}
