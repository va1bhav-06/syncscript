import { USER_COLORS } from "../config";

const STORAGE_KEY = "syncscript-user-profile";
const ADJECTIVES = ["Swift", "Cosmic", "Neon", "Silent", "Brave", "Clever", "Bright", "Lunar"];
const NOUNS = ["Falcon", "Pixel", "Panther", "Voyager", "Echo", "Atlas", "Spark", "Nova"];

function randomUsername() {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${adj}${noun}${num}`;
}

function randomColor() {
  return USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];
}

export function buildAvatarUrl(name) {
  return `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${encodeURIComponent(name)}`;
}

export function getOrCreateLocalUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.name && parsed?.color) {
        return {
          ...parsed,
          avtar_url: buildAvatarUrl(parsed.name),
        };
      }
    }
  } catch {
    // Ignore localStorage parse/access errors
  }

  const name = randomUsername();
  const user = {
    name,
    color: randomColor(),
    avtar_url: buildAvatarUrl(name),
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors
  }

  return user;
}

export function saveLocalUser({ name, color }) {
  const trimmedName = (name || "").trim() || randomUsername();
  const next = {
    name: trimmedName,
    color: color || randomColor(),
    avtar_url: buildAvatarUrl(trimmedName),
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }

  return next;
}
