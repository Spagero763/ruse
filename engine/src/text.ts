const LEET: Record<string, string> = { "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s" };

// Latin lookalikes from Cyrillic, Greek and IPA blocks that show up in IDN phishing.
const CONFUSABLE: Record<string, string> = {
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ј": "j", "ԁ": "d", "ѕ": "s", "һ": "h", "ӏ": "l", "к": "k", "м": "m", "т": "t", "в": "b", "н": "h", "ո": "n", "ս": "u",
  "α": "a", "ο": "o", "ρ": "p", "ν": "v", "τ": "t", "ι": "i", "κ": "k", "χ": "x", "ε": "e", "υ": "u",
  "ɡ": "g", "ɑ": "a", "ı": "i", "ʟ": "l", "ɩ": "i", "ɴ": "n",
  "á": "a", "à": "a", "â": "a", "ä": "a", "ã": "a", "å": "a", "é": "e", "è": "e", "ê": "e", "ë": "e", "í": "i", "ì": "i", "î": "i", "ï": "i",
  "ó": "o", "ò": "o", "ô": "o", "ö": "o", "õ": "o", "ú": "u", "ù": "u", "û": "u", "ü": "u", "ç": "c", "ñ": "n", "ý": "y", "ÿ": "y", "ś": "s", "ł": "l", "ż": "z", "ź": "z", "ğ": "g",
};

export function skeleton(s: string): string {
  let out = "";
  for (const ch of s.toLowerCase()) out += CONFUSABLE[ch] ?? ch;
  return out;
}

export function flat(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function deleet(s: string): string {
  let out = "";
  for (const ch of s.toLowerCase()) out += LEET[ch] ?? ch;
  return out.replace(/rn/g, "m").replace(/vv/g, "w").replace(/[^a-z]/g, "");
}

export function segments(s: string): string[] {
  return s.toLowerCase().split(/[^a-z]+/).filter(Boolean);
}

// Optimal string alignment distance: insertions, deletions, substitutions, adjacent swaps.
export function editDistance(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
