/** Wayla ends a choice question with [[options: A | B | C]]; we turn it into tap-to-choose chips. */
export function splitSuggestions(raw: string): { text: string; suggestions: string[] } {
  const re = /\[\[\s*options?\s*:([^\]]*)\]\]/gi;
  const suggestions: string[] = [];
  for (const m of raw.matchAll(re)) {
    for (const o of m[1].split('|')) {
      const v = o.trim().replace(/^["'*\s]+|["'*\s]+$/g, '').slice(0, 40);
      if (v && !suggestions.some((x) => x.toLowerCase() === v.toLowerCase())) suggestions.push(v);
    }
  }
  return { text: raw.replace(re, '').replace(/\n{3,}/g, '\n\n').trim(), suggestions: suggestions.slice(0, 6) };
}
