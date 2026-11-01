export function scopedSvgMarkup(svg: string, key: string) {
  let body = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  const prefix = `placed-${Array.from(key)
    .map((char) => char.codePointAt(0)!.toString(16))
    .join("-")}-`;
  for (const [, id] of [...body.matchAll(/\bid="([^"]+)"/g)])
    body = body
      .replaceAll(`id="${id}"`, `id="${prefix}${id}"`)
      .replaceAll(`url(#${id})`, `url(#${prefix}${id})`)
      .replaceAll(`href="#${id}"`, `href="#${prefix}${id}"`);
  return body;
}
