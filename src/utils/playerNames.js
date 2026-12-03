// Player names are used directly as Firestore document IDs, so they must be
// valid document IDs. This only validates input; it never rewrites saved data.

export const cleanPlayerName = (name = "") => String(name ?? "").trim();

/**
 * Returns an error message for an invalid player name, or "" when valid.
 */
export const getPlayerNameError = (name = "") => {
  const cleaned = cleanPlayerName(name);
  if (!cleaned) return "Enter a player name.";
  if (cleaned.includes("/")) return "Player names can't contain \"/\".";
  if (cleaned === "." || cleaned === "..") return "Player names can't be \".\" or \"..\".";
  if (/^__.*__$/.test(cleaned)) return "Player names can't start and end with \"__\".";
  return "";
};

/**
 * Finds an existing name that matches ignoring case and surrounding spaces.
 */
export const findExistingPlayerName = (name, existingNames = []) => {
  const target = cleanPlayerName(name).toLowerCase();
  if (!target) return null;
  return existingNames.find((existing) => cleanPlayerName(existing).toLowerCase() === target) || null;
};
