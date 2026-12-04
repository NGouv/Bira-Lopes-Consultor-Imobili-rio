import { getPublicSupabaseClient } from "../config/supabaseClient.js";
import { validatePropertySlug } from "./validation.js";

const PAGE_SIZE_DEFAULT = 9;
const PAGE_SIZE_MAX = 24;
const PROPERTY_COLUMNS = [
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
  "reel_url",
  "video_file_path",
  "created_at",
].join(",");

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
  const { data, error, count } = await client
    .from("empreendimentos")
    .select(PROPERTY_COLUMNS, { count: "exact" })
    .eq("status", "publicado")
    .order("destaque", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + pageSize - 1);

  if (error) throw error;

  if (data.length === 0) {
    return { data: [], count: count ?? 0, page, pageSize };
  }

  const propertyIds = data.map((property) => property.id);
  const { data: images, error: imagesError } = await client
    .from("empreendimento_imagens")
    .select("empreendimento_id,storage_path,is_cover,ordem")
    .in("empreendimento_id", propertyIds)
    .order("ordem", { ascending: true });

  if (imagesError) throw imagesError;

  const imagesByProperty = new Map();
  for (const image of images) {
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

export async function getPublishedPropertyBySlug(slug) {
  validatePropertySlug(slug);

  const { data, error } = await getPublicSupabaseClient()
    .from("empreendimentos")
    .select(`${PROPERTY_COLUMNS},empreendimento_imagens(id,storage_path,ordem,is_cover)`)
    .eq("slug", slug)
    .eq("status", "publicado")
    .order("ordem", {
      ascending: true,
      referencedTable: "empreendimento_imagens",
    })
    .maybeSingle();

  if (error) throw error;
  return data;
}
