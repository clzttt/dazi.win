import { AnyFieldApi } from "@tanstack/solid-form";
import { Accessor, onCleanup, onMount } from "solid-js";

import { tr } from "../../../i18n";
import { getCaptchaSiteKey } from "../../../states/captcha";
import { showErrorNotification } from "../../../states/notifications";

const errorText = tr(
  "人机验证加载失败：可能是网络请求被拦截。请刷新页面重试。",
  "Failed to load captcha: the request may have been blocked. Please refresh the page and try again.",
);

type Turnstile = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      language?: string;
      theme?: "auto" | "light" | "dark";
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
};

/** True when the site has captcha (Cloudflare Turnstile) on: the server
 * gave a site key (states/captcha.ts). Without one, forms skip the captcha
 * (the server checks none either). */
export function isCaptchaEnabled(): boolean {
  return getCaptchaSiteKey() !== "";
}

let scriptLoad: Promise<Turnstile> | undefined;

/** Turnstile's script, loaded the first time a captcha shows. */
async function loadTurnstile(): Promise<Turnstile> {
  scriptLoad ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => {
      const turnstile = (window as { turnstile?: Turnstile }).turnstile;
      if (turnstile === undefined) reject(new Error("turnstile missing"));
      else resolve(turnstile);
    };
    script.onerror = () => reject(new Error("turnstile failed to load"));
    document.head.append(script);
  }).catch((e: unknown) => {
    // a later captcha tries again
    scriptLoad = undefined;
    throw e;
  });
  return scriptLoad;
}

export function Captcha(props: {
  field: Accessor<AnyFieldApi>;
  class?: string;
  onSuccess?: (responseToken: string) => void;
}) {
  let captchaRef: HTMLDivElement | undefined;
  let widgetId: string | undefined;
  let turnstile: Turnstile | undefined;

  onMount(() => {
    if (!isCaptchaEnabled()) return;
    loadTurnstile()
      .then((loaded) => {
        if (captchaRef === undefined) return;
        turnstile = loaded;
        widgetId = loaded.render(captchaRef, {
          sitekey: getCaptchaSiteKey(),
          language: "zh-cn",
          theme: "auto",
          callback: (token) => {
            props.field().setValue(token);
            props.onSuccess?.(token);
          },
          "expired-callback": () => props.field().setValue(""),
        });
      })
      .catch(() => {
        if (captchaRef !== undefined) captchaRef.textContent = errorText;
        showErrorNotification(errorText);
      });
  });

  onCleanup(() => {
    if (widgetId !== undefined) turnstile?.remove(widgetId);
  });

  return <div ref={(el) => (captchaRef = el)} class={props.class}></div>;
}
