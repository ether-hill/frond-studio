/** "Dear Maria," from a link like /projects/heads-in-harmony/dear-maria-marques (first name only). */
export function greetingName(slug?: string) {
  if (!slug) return null;
  const words = decodeURIComponent(slug).toLowerCase().split("-").filter(Boolean);
  if (words[0] === "dear") words.shift();
  const first = words[0];
  if (!first) return null;
  return first.charAt(0).toUpperCase() + first.slice(1);
}
