// @ts-check
/**
 * A TypeDoc plugin for the API reference: the modules take the names they
 * are imported by, instead of their file names (`mod`, `document`,
 * `formats/greek`…), and `string & {}`, which offers the members of a union
 * to an editor while it takes any string, is written as such, where the
 * Markdown theme wrote `string & object`, which reads as no string at all.
 */
import {
  Converter,
  IntersectionType,
  ReflectionKind,
  ReflectionType,
  UnknownType,
} from "typedoc";

const NAMES = {
  mod: "@humanities/greek-conversion",
  document: "@humanities/greek-conversion/document",
  core: "@humanities/greek-conversion/core",
  "formats/greek": "@humanities/greek-conversion/greek",
  "formats/beta_code": "@humanities/greek-conversion/beta-code",
  "formats/transliteration": "@humanities/greek-conversion/transliteration",
  prepared_presets: "@humanities/greek-conversion/presets",
};

/**
 * `type`, with each `string & {}` in it written as such.
 * @param {any} type
 * @returns {any}
 */
function anyString(type) {
  if (type === null || typeof type !== "object") return type;
  if (
    type instanceof IntersectionType && type.types.length === 2 &&
    type.types[0].type === "intrinsic" && type.types[0].name === "string" &&
    type.types[1] instanceof ReflectionType &&
    !type.types[1].declaration.children?.length &&
    !type.types[1].declaration.signatures?.length
  ) return new UnknownType("string & {}");
  if (Array.isArray(type.types)) type.types = type.types.map(anyString);
  if (type.elementType) type.elementType = anyString(type.elementType);
  // A `readonly` array: the operator's target, not a reference's.
  if (type.type === "typeOperator") type.target = anyString(type.target);
  return type;
}

/** @param {import("typedoc").Application} app */
export function load(app) {
  app.converter.on(Converter.EVENT_RESOLVE_BEGIN, (context) => {
    for (const module of context.project.getReflectionsByKind(ReflectionKind.Module)) {
      const name = NAMES[/** @type {keyof typeof NAMES} */ (module.name)];
      if (name !== undefined) module.name = name;
    }
    for (const reflection of Object.values(context.project.reflections)) {
      const typed = /** @type {any} */ (reflection);
      if (typed.type) typed.type = anyString(typed.type);
    }
  });
}
