import {
  AUTH_TOKEN_KEYS,
  clearAuthTokenCookies,
  readAuthTokenCookies,
  saveAuthTokenCookies,
} from "~/utils/auth-token-cookie";

export default function ({ $axios, $config, app, redirect, route, req }) {
  const reauthenticationPath = "/reauthentication_required";
  const loginPath = "/api/auth/sign_in";

  // 共通認証では、APIのセッションCookieだけで認証する。以前のトークンは残さない
  if ($config.keycloakLogin) {
    if (process.client) {
      AUTH_TOKEN_KEYS.forEach((key) => window.localStorage.removeItem(key));
      clearAuthTokenCookies();
    }
    $axios.onRequest((config) => {
      AUTH_TOKEN_KEYS.forEach((key) => delete config.headers[key]);
      // APIは管理画面以外の Origin からの書き込みを拒否する。検索はPOSTで、SSRからも呼ぶが、
      // ブラウザを通らないSSRのリクエストには Origin が付かない
      if (!process.client) {
        config.headers.Origin = new URL($config.appUrl).origin;
      }
    });
  } else {
    attachAuthTokens({ $axios, req });
  }

  $axios.onError((error) => {
    const status = error?.response?.status;
    const requestUrl = error?.config?.url || "";
    const currentPath = process.client
      ? app.router?.currentRoute?.path
      : route?.path;
    const isLoginRequest =
      requestUrl === loginPath || requestUrl.endsWith(loginPath);
    // ログイン画面でも共通レイアウトがAPIを呼ぶ。そこから再ログイン画面へ送ると、
    // ログイン後の戻り先が再ログイン画面に置き換わってしまう
    const isKeycloakLoginPage = $config.keycloakLogin && currentPath === "/";

    if (
      status === 401 &&
      !isLoginRequest &&
      !isKeycloakLoginPage &&
      !error.config?.skipReauthentication &&
      currentPath !== reauthenticationPath
    ) {
      if (process.client) {
        app.router.replace(reauthenticationPath);
      } else {
        redirect(reauthenticationPath);
      }
    }

    return Promise.reject(error);
  });
}

// パスワードログイン（devise_token_auth）のトークンを、保存してリクエストに付ける
function attachAuthTokens({ $axios, req }) {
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
}
