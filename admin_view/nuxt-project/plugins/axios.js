import {
  AUTH_TOKEN_KEYS,
  readAuthTokenCookies,
  saveAuthTokenCookies,
} from "~/utils/auth-token-cookie";

export default function ({ $axios, app, redirect, route, req }) {
  const reauthenticationPath = "/reauthentication_required";
  const loginPath = "/api/auth/sign_in";

  // Cookie 保存を入れる前にログインしていた場合に備え、localStorage の値を Cookie に写す
  if (process.client && window.localStorage.getItem("access-token")) {
    const tokens = readAuthTokenCookies(document.cookie);
    if (!tokens["access-token"]) {
      saveAuthTokenCookies(
        Object.fromEntries(
          AUTH_TOKEN_KEYS.map((key) => [key, window.localStorage.getItem(key)])
        )
      );
    }
  }

  // SSR 時は localStorage を読めないため、ブラウザから届いた Cookie から付ける。
  // プラグインはリクエストごとに実行され req は変わらないので、ここで1回だけ読む
  const ssrTokens = process.client
    ? {}
    : readAuthTokenCookies(req?.headers?.cookie);

  $axios.onRequest((config) => {
    if (!process.client) {
      AUTH_TOKEN_KEYS.forEach((key) => {
        if (ssrTokens[key]) config.headers[key] = ssrTokens[key];
      });
      return;
    }

    config.headers.client = window.localStorage.getItem("client");
    config.headers["access-token"] =
      window.localStorage.getItem("access-token");
    config.headers.uid = window.localStorage.getItem("uid");
    config.headers["token-type"] = window.localStorage.getItem("token-type");
  });

  $axios.onResponse((response) => {
    if (!process.client) return;

    if (response.headers.client) {
      localStorage.setItem("access-token", response.headers["access-token"]);
      localStorage.setItem("client", response.headers.client);
      localStorage.setItem("uid", response.headers.uid);
      localStorage.setItem("token-type", response.headers["token-type"]);
      saveAuthTokenCookies(response.headers);
    }
  });

  // 再ログイン後に戻るページを @nuxtjs/auth の rewriteRedirects 用に保存する。
  // ログイン後の redirect("home") がこの値を読み出して消す。
  const saveRedirectPath = (currentRoute) => {
    const fullPath = currentRoute?.fullPath;
    const isRelativePath =
      typeof fullPath === "string" &&
      fullPath.startsWith("/") &&
      !fullPath.startsWith("//");

    if (
      !isRelativePath ||
      currentRoute.path === (app.$auth?.options?.redirect?.login || "/") ||
      currentRoute.path === reauthenticationPath
    ) {
      return;
    }

    app.$auth?.$storage?.setUniversal("redirect", fullPath);
  };

  $axios.onError((error) => {
    const status = error?.response?.status;
    const requestUrl = error?.config?.url || "";
    const currentPath = process.client
      ? app.router?.currentRoute?.path
      : route?.path;
    const isLoginRequest =
      requestUrl === loginPath || requestUrl.endsWith(loginPath);

    if (
      status === 401 &&
      !isLoginRequest &&
      currentPath !== reauthenticationPath
    ) {
      // 画面遷移中の asyncData では router.currentRoute が遷移元のままなので、
      // Nuxt が遷移開始時に更新する context.route（遷移先）を保存する。
      saveRedirectPath(process.client ? app.context?.route : route);

      if (process.client) {
        app.router.replace(reauthenticationPath);
      } else {
        redirect(reauthenticationPath);
      }
    }

    return Promise.reject(error);
  });
}
