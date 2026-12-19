const STORAGE_KEY = "bira-favorite-properties";

export function loadFavoritePropertyIds(storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    const saved = JSON.parse(target.getItem(STORAGE_KEY) || "[]");
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : []);
  } catch (error) {
    console.warn("N\u00e3o foi poss\u00edvel carregar os im\u00f3veis favoritos.", error);
    return new Set();
  }
}

export function persistFavoritePropertyIds(ids, storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    target.setItem(STORAGE_KEY, JSON.stringify([...ids]));
    return true;
  } catch (error) {
    console.warn("N\u00e3o foi poss\u00edvel salvar os im\u00f3veis favoritos.", error);
    return false;
  }
}
