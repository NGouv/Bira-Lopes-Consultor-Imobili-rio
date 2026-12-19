import {
  getAdminSupabaseClient,
  getPublicSupabaseClient,
} from "../config/supabaseClient.js";
import { validateImageFile, validateVideoFile } from "./validation.js";

const BUCKET = "empreendimento-imagens";
const VIDEO_BUCKET = "empreendimento-videos";
const SIGNED_URL_TTL_SECONDS = 300;

export function successfulSignedImageUrls(data) {
  return (data ?? [])
    .filter((item) => item.path && item.signedUrl && !item.error)
    .map(({ path, signedUrl }) => ({ path, signedUrl }));
}

export async function createImageSignedUrls(client, paths, { allowPartial = false } = {}) {
  if (!Array.isArray(paths) || paths.some((path) => typeof path !== "string")) {
    throw new TypeError("Os caminhos das imagens são inválidos.");
  }
  if (paths.length === 0) return [];

  const { data, error } = await client
    .storage.from(BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

  if (error) {
    if (!allowPartial) throw error;
    console.warn("Could not generate signed URLs for public property images.", error);
    return [];
  }
  const failed = data.filter((item) => item.error || !item.signedUrl);
  if (failed.length && !allowPartial) {
    throw new Error("Não foi possível gerar os links temporários das imagens.");
  }

  if (failed.length) console.warn(`${failed.length} public image URL(s) could not be signed.`);
  return successfulSignedImageUrls(data);
}

export function createPublicImageSignedUrls(paths) {
  return createImageSignedUrls(getPublicSupabaseClient(), paths, { allowPartial: true });
}

export function createAdminImageSignedUrls(paths) {
  return createImageSignedUrls(getAdminSupabaseClient(), paths);
}

export async function createPublicVideoSignedUrl(path) {
  if (typeof path !== "string" || !path) {
    throw new TypeError("O caminho do vídeo é inválido.");
  }

  const { data, error } = await getPublicSupabaseClient()
    .storage.from(VIDEO_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error) throw error;
  if (!data?.signedUrl) throw new Error("Não foi possível gerar o link temporário do vídeo.");
  return data.signedUrl;
}

export async function uploadPropertyImage(
  propertyId,
  file,
  uploadId = crypto.randomUUID(),
) {
  const extension = validateImageFile(file);
  if (
    typeof uploadId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      uploadId,
    )
  ) {
    throw new TypeError("O identificador do envio da imagem é inválido.");
  }

  const path = `${propertyId}/${uploadId}.${extension}`;
  const client = getAdminSupabaseClient();
  const { data: existingImage, error: existingImageError } = await client
    .from("empreendimento_imagens")
    .select("id,empreendimento_id,storage_path,ordem,is_cover,created_at")
    .eq("empreendimento_id", propertyId)
    .eq("storage_path", path)
    .maybeSingle();
  if (existingImageError) throw existingImageError;
  if (existingImage) return existingImage;

  const { error: uploadError } = await client.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });

  if (uploadError) throw uploadError;

  const { data: existing, error: existingError } = await client
    .from("empreendimento_imagens")
    .select("id,ordem")
    .eq("empreendimento_id", propertyId)
    .order("ordem", { ascending: false })
    .limit(1);

  if (existingError) {
    const { error: cleanupError } = await client.storage.from(BUCKET).remove([path]);
    if (cleanupError) {
      throw new AggregateError(
        [existingError, cleanupError],
        "Falha ao carregar os metadados; o arquivo também não pôde ser removido.",
      );
    }
    throw existingError;
  }

  const order = (existing[0]?.ordem ?? -1) + 1;
  const { data: image, error: insertError } = await client
    .from("empreendimento_imagens")
    .insert({
      empreendimento_id: propertyId,
      storage_path: path,
      ordem: order,
      is_cover: existing.length === 0,
    })
    .select("id,empreendimento_id,storage_path,ordem,is_cover,created_at")
    .single();

  if (insertError) {
    const { error: cleanupError } = await client.storage.from(BUCKET).remove([path]);
    if (cleanupError) {
      throw new AggregateError(
        [insertError, cleanupError],
        "Falha ao salvar a imagem; o arquivo também não pôde ser removido.",
      );
    }
    throw insertError;
  }

  return image;
}

export async function uploadPropertyVideo(propertyId, file) {
  validateVideoFile(file);
  const path = `${propertyId}/videos/${crypto.randomUUID()}.mp4`;
  const client = getAdminSupabaseClient();
  const { data: current, error: currentError } = await client
    .from("empreendimentos")
    .select("video_file_path")
    .eq("id", propertyId)
    .single();
  if (currentError) throw currentError;

  const { error: uploadError } = await client.storage
    .from(VIDEO_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) throw uploadError;

  const { error: updateError } = await client
    .from("empreendimentos")
    .update({ video_file_path: path })
    .eq("id", propertyId)
    .select("id")
    .single();
  if (updateError) {
    const { error: cleanupError } = await client.storage.from(VIDEO_BUCKET).remove([path]);
    if (cleanupError) {
      throw new AggregateError(
        [updateError, cleanupError],
        "Falha ao salvar o vídeo; o arquivo enviado também não pôde ser removido.",
      );
    }
    throw updateError;
  }

  let cleanupError = null;
  if (current.video_file_path) {
    const { error } = await client.storage.from(VIDEO_BUCKET).remove([current.video_file_path]);
    cleanupError = error;
  }
  return { path, cleanupError };
}

export async function deletePropertyVideo(propertyId) {
  const client = getAdminSupabaseClient();
  const { data: property, error: readError } = await client
    .from("empreendimentos")
    .select("video_file_path")
    .eq("id", propertyId)
    .single();
  if (readError) throw readError;
  if (!property.video_file_path) return;

  const { error: updateError } = await client
    .from("empreendimentos")
    .update({ video_file_path: null })
    .eq("id", propertyId)
    .select("id")
    .single();
  if (updateError) throw updateError;

  const { error: storageError } = await client.storage
    .from(VIDEO_BUCKET)
    .remove([property.video_file_path]);
  if (!storageError) return;

  const { error: restoreError } = await client
    .from("empreendimentos")
    .update({ video_file_path: property.video_file_path })
    .eq("id", propertyId)
    .select("id")
    .single();
  if (restoreError) {
    throw new AggregateError(
      [storageError, restoreError],
      "Falha ao remover o vídeo e ao restaurar sua referência no empreendimento.",
    );
  }
  throw new Error(`O vídeo não foi removido e continua cadastrado. ${storageError.message}`);
}

export async function deletePropertyImage(image) {
  if (!image?.id || !image?.storage_path) {
    throw new TypeError("Os dados da imagem são inválidos.");
  }

  const client = getAdminSupabaseClient();
  const bucket = client.storage.from(BUCKET);
  const { data: backup, error: downloadError } = await bucket.download(image.storage_path);
  if (downloadError) throw downloadError;

  const { error: storageError } = await bucket.remove([image.storage_path]);
  if (storageError) throw storageError;

  const { error: metadataError } = await client
    .from("empreendimento_imagens")
    .delete()
    .eq("id", image.id);

  if (metadataError) {
    const { error: restoreError } = await bucket.upload(image.storage_path, backup, {
      contentType: backup.type,
      upsert: true,
    });
    if (restoreError) {
      throw new AggregateError(
        [metadataError, restoreError],
        "A imagem foi removida do Storage, e não foi possível atualizar os metadados nem restaurar o arquivo.",
      );
    }
    throw new Error(
      `A remoção foi cancelada e o arquivo foi restaurado. ${metadataError.message}`,
    );
  }
}

export async function setPropertyCover(imageId) {
  const { error } = await getAdminSupabaseClient().rpc("set_empreendimento_cover", {
    p_image_id: imageId,
  });
  if (error) throw error;
}

export async function reorderPropertyImages(propertyId, imageIds) {
  const { error } = await getAdminSupabaseClient().rpc("reorder_empreendimento_images", {
    p_empreendimento_id: propertyId,
    p_image_ids: imageIds,
  });
  if (error) throw error;
}

export async function deletePropertyWithImages(propertyId) {
  const client = getAdminSupabaseClient();
  const [{ data: images, error: listError }, { data: property, error: propertyReadError }] =
    await Promise.all([
      client
        .from("empreendimento_imagens")
        .select("storage_path")
        .eq("empreendimento_id", propertyId),
      client
        .from("empreendimentos")
        .select("video_file_path")
        .eq("id", propertyId)
        .single(),
    ]);
  if (listError) throw listError;
  if (propertyReadError) throw propertyReadError;

  const imagePaths = images.map((image) => image.storage_path);
  for (let offset = 0; offset < imagePaths.length; offset += 100) {
    const paths = imagePaths.slice(offset, offset + 100);
    if (paths.length === 0) continue;

    const { error: storageError } = await client.storage.from(BUCKET).remove(paths);
    if (storageError) {
      throw new Error(
        `Não foi possível remover todas as mídias. O empreendimento foi mantido. ${storageError.message}`,
      );
    }
  }

  if (property.video_file_path) {
    const { error: videoStorageError } = await client.storage
      .from(VIDEO_BUCKET)
      .remove([property.video_file_path]);
    if (videoStorageError) {
      throw new Error(
        `Não foi possível remover o vídeo. O empreendimento foi mantido. ${videoStorageError.message}`,
      );
    }
  }

  const { error: propertyError } = await client
    .from("empreendimentos")
    .delete()
    .eq("id", propertyId);
  if (propertyError) {
    throw new Error(
      `As mídias foram removidas, mas o empreendimento não foi excluído. ${propertyError.message}`,
    );
  }
}
