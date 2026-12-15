const MIRROR_PROPERTIES = [
  "direction",
  "boxSizing",
  "width",
  "overflowX",
  "overflowY",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "fontStyle",
  "fontVariant",
  "fontWeight",
  "fontStretch",
  "fontSize",
  "fontSizeAdjust",
  "lineHeight",
  "fontFamily",
  "textAlign",
  "textTransform",
  "textIndent",
  "textDecoration",
  "letterSpacing",
  "wordSpacing",
  "tabSize",
  "MozTabSize",
];

/**
 * Computes pixel coordinates (relative to the textarea box) for a character index
 * using a hidden DOM mirror that replicates the textarea's exact typography and wrapping.
 */
export function getCaretCoordinates(textarea, position) {
  if (!textarea || typeof window === "undefined") return null;

  const clampedPos = Math.max(0, Math.min(position, textarea.value.length));
  const style = window.getComputedStyle(textarea);

  const mirror = document.createElement("div");
  mirror.style.position = "absolute";
  mirror.style.visibility = "hidden";
  mirror.style.pointerEvents = "none";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.wordWrap = "break-word";
  mirror.style.top = "-9999px";
  mirror.style.left = "-9999px";

  for (const prop of MIRROR_PROPERTIES) {
    mirror.style[prop] = style[prop];
  }
  mirror.style.width = `${textarea.clientWidth}px`;
  mirror.style.height = "auto";
  mirror.style.overflow = "hidden";

  mirror.textContent = textarea.value.slice(0, clampedPos);

  const marker = document.createElement("span");
  marker.textContent = textarea.value.slice(clampedPos, clampedPos + 1) || "\u200b";
  mirror.appendChild(marker);

  document.body.appendChild(mirror);
  const top = marker.offsetTop - textarea.scrollTop;
  const left = marker.offsetLeft - textarea.scrollLeft;
  const height = marker.offsetHeight || parseFloat(style.lineHeight) || 22;
  document.body.removeChild(mirror);

  return { top, left, height };
}
