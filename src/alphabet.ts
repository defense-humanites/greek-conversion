import type { Diacritic, Letter } from "./model.ts";

export interface Forms {
  greek: string;
  beta: string;
  tr: string;
}

export const ALPHABET: Record<Letter, Forms> = {
  alpha: { greek: "α", beta: "a", tr: "a" },
  beta: { greek: "β", beta: "b", tr: "b" },
  gamma: { greek: "γ", beta: "g", tr: "g" },
  delta: { greek: "δ", beta: "d", tr: "d" },
  epsilon: { greek: "ε", beta: "e", tr: "e" },
  zeta: { greek: "ζ", beta: "z", tr: "z" },
  eta: { greek: "η", beta: "h", tr: "ē" },
  theta: { greek: "θ", beta: "q", tr: "th" },
  iota: { greek: "ι", beta: "i", tr: "i" },
  kappa: { greek: "κ", beta: "k", tr: "k" },
  lambda: { greek: "λ", beta: "l", tr: "l" },
  mu: { greek: "μ", beta: "m", tr: "m" },
  nu: { greek: "ν", beta: "n", tr: "n" },
  xi: { greek: "ξ", beta: "c", tr: "x" },
  omicron: { greek: "ο", beta: "o", tr: "o" },
  pi: { greek: "π", beta: "p", tr: "p" },
  rho: { greek: "ρ", beta: "r", tr: "r" },
  sigma: { greek: "σ", beta: "s", tr: "s" },
  tau: { greek: "τ", beta: "t", tr: "t" },
  upsilon: { greek: "υ", beta: "u", tr: "u" },
  phi: { greek: "φ", beta: "f", tr: "ph" },
  chi: { greek: "χ", beta: "x", tr: "ch" },
  psi: { greek: "ψ", beta: "y", tr: "ps" },
  omega: { greek: "ω", beta: "w", tr: "ō" },
  digamma: { greek: "ϝ", beta: "v", tr: "w" },
  yot: { greek: "\u03F3", beta: "#401", tr: "j" },
  stigma: { greek: "ϛ", beta: "#2", tr: "c\u0304" },
  koppa: { greek: "ϟ", beta: "#1", tr: "q" },
  "archaic-koppa": { greek: "ϙ", beta: "#3", tr: "k\u0323" },
  sampi: { greek: "ϡ", beta: "#5", tr: "s\u0304" },
};

const reverse = (key: keyof Forms) =>
  new Map(
    Object.entries(ALPHABET).map((
      [letter, forms],
    ) => [forms[key], letter as Letter]),
  );

// The tables below are built in annotated functions, whole: esbuild keeps a
// call, or a table changed after it is made, in a bundle that does not use
// the table (a reader of Greek and a writer of transliteration need no table
// of Beta Code).
export const BY_GREEK: Map<string, Letter> = /* @__PURE__ */ (() => {
  const byGreek = reverse("greek");
  byGreek.set("ϐ", "beta");
  byGreek.set("ϲ", "sigma");
  // The symbol forms of letters, which Unicode folds to them under NFKC, are
  // read as those letters, as ϐ is (U+03D2, a capital upsilon, through
  // greekLower). The capital theta symbol U+03F4 already lowercases to θ.
  for (
    const [symbol, letter] of [
      ["\u03D1", "theta"], // ϑ
      ["\u03D5", "phi"], // ϕ
      ["\u03D6", "pi"], // ϖ
      ["\u03F0", "kappa"], // ϰ
      ["\u03F1", "rho"], // ϱ
      ["\u03F5", "epsilon"], // ϵ
    ] as const
  ) byGreek.set(symbol, letter);
  return byGreek;
})();
// The parser looks up single units only: it reads the `#` codes, such as
// `#401` for yot, itself. `j` is a sigma, as the Perseids mapping reads it:
// the parser reads the small `j` as a final sigma, as `s2`.
export const BY_BETA: Map<string, Letter> = /* @__PURE__ */ (() => {
  const byBeta = reverse("beta");
  byBeta.set("j", "sigma");
  return byBeta;
})();

export const GREEK_MARKS = new Map<string, Diacritic>([
  ["\u0313", "smooth"],
  ["\u0314", "rough"],
  ["\u0301", "acute"],
  ["\u0300", "grave"],
  ["\u0342", "circumflex"],
  // The Latin circumflex and tilde, which some Greek text has for the
  // perispomeni, as transliteration has.
  ["\u0302", "circumflex"],
  ["\u0303", "circumflex"],
  ["\u0308", "diaeresis"],
  ["\u0345", "iota-subscript"],
  ["\u0304", "macron"],
  ["\u0306", "breve"],
  ["\u0305", "overline"],
]);

export const GREEK_FOR: Record<Diacritic, string> = {
  smooth: "\u0313",
  coronis: "\u0313",
  rough: "\u0314",
  acute: "\u0301",
  grave: "\u0300",
  circumflex: "\u0342",
  diaeresis: "\u0308",
  "iota-subscript": "\u0345",
  macron: "\u0304",
  breve: "\u0306",
  overline: "\u0305",
};

export const BETA_FOR: Record<Diacritic, string> = {
  smooth: ")",
  coronis: ")",
  rough: "(",
  acute: "/",
  grave: "\\",
  circumflex: "=",
  diaeresis: "+",
  "iota-subscript": "|",
  // TLG percent codes for the combining macron and breve. In TLG Beta Code,
  // `&` shifts to the Latin font and `'` is the apostrophe.
  macron: "%26",
  breve: "%27",
  // The TLG writes the overline over a run of letters, `<` before and `>`
  // after it, which the reader and the writer handle themselves.
  overline: "",
};

export const BETA_MARKS: Map<string, Diacritic> = /* @__PURE__ */ (() => {
  const marks = new Map(
    Object.entries(BETA_FOR)
      .filter(([, mark]) => mark !== "")
      .map(([name, mark]) => [mark, name as Diacritic]),
  );
  marks.set(")", "smooth");
  return marks;
})();

/**
 * Order of combining marks in Greek output: quantity first, then breathing,
 * diaeresis, accent, overline, and iota subscript.
 *
 * Marks of the same canonical combining class stack outward from the letter
 * in sequence order, so the macron or breve sits on the vowel and the
 * breathing and accent above it, as Greek is typeset (`ᾱ́`, `ᾱ̓`). NFC then
 * composes the precomposed long or short vowel (`ᾱ` U+1FB1) and keeps the
 * other marks as combining characters.
 */
export const GREEK_ORDER: readonly Diacritic[] = [
  "macron",
  "breve",
  "smooth",
  "coronis",
  "rough",
  "diaeresis",
  "acute",
  "grave",
  "circumflex",
  "overline",
  "iota-subscript",
];

/**
 * Order of Beta Code marks, after the TLG placement rules. Defined in
 * `model.ts`, where it also fixes the bits of the shared diacritic sets.
 */
export { ORDER } from "./model.ts";
