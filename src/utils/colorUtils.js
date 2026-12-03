// utils/colorUtils.js

/**
 * Determines background color based on a given value and thresholds.
 * @param {number} value - The value to compare.
 * @param {Array<{limit: number, color: string}>} thresholds - Array of thresholds with limit and color.
 * @returns {string} - The color corresponding to the matched threshold.
 */
export const normalizeThresholds = (thresholds = []) => {
    return Array.isArray(thresholds) ? thresholds : [];
};

export const FALLBACK_THRESHOLD_COLOR = "#e0e0e0";

export const getRenderableThresholdColor = (color) => {
    if (typeof color !== "string") return FALLBACK_THRESHOLD_COLOR;

    const trimmed = color.trim();
    const isSupportedMuiColor =
      /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed) ||
      /^rgba?\(/i.test(trimmed) ||
      /^hsla?\(/i.test(trimmed) ||
      /^color\(/i.test(trimmed);

    return isSupportedMuiColor ? trimmed : FALLBACK_THRESHOLD_COLOR;
};

export const getColorByThreshold = (value, thresholds = []) => {
    const normalizedThresholds = normalizeThresholds(thresholds);

    const sorted = [...normalizedThresholds].sort((a, b) => b.limit - a.limit);
    for (const threshold of sorted) {
      if (value >= threshold.limit) {
        return threshold.color;
      }
    }
    return "inherit";
  };
  

const parseColorToRgb = (color) => {
    if (typeof color !== "string") return null;
    const value = color.trim();
    const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
        const digits = hex[1].length === 3 ? hex[1].split("").map((d) => d + d).join("") : hex[1];
        return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16));
    }
    const rgb = value.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
    if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    return null;
};

/**
 * Picks dark or light text so numbers stay readable on any threshold color.
 * Display-only helper; returns "inherit" for colors it can't parse.
 */
export const getReadableTextColor = (backgroundColor) => {
    const rgb = parseColorToRgb(backgroundColor);
    if (!rgb) return "inherit";
    const [r, g, b] = rgb.map((channel) => {
        const c = channel / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return luminance > 0.4 ? "#0f172a" : "#ffffff";
};
