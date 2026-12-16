import { Link } from "@solidjs/meta";
import { createMemo, JSXElement } from "solid-js";

import { Theme } from "../../constants/themes";
import { isDevEnvironment } from "../../utils/env";

export function FavIcon(props: { theme: Theme }): JSXElement {
  const icon = createMemo<string>(() => {
    let { main, bg } = props.theme;
    if (isDevEnvironment()) {
      [main, bg] = [bg, main];
    }
    if (bg === main) {
      bg = "#111";
      main = "#eee";
    }

    // the header's mark (static/images/logo-mark.svg) in the theme's colours
    const svgPre = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <rect width="200" height="200" rx="44" fill="${bg}"/>
      <g fill="none" stroke="${main}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round">
        <rect x="22" y="22" width="156" height="156" rx="30"/>
        <polyline points="62,70 98,100 62,130"/>
        <line x1="110" y1="132" x2="142" y2="132"/>
      </g>
    </svg>
    `;
    return `data:image/svg+xml;base64,${btoa(svgPre)}`;
  });

  return (
    <Link id="favicon" rel="shortcut icon" type="image/svg+xml" href={icon()} />
  );
}
