// 共通認証（Keycloak）ログインのフラグ。起動時に読むため、切り替えは再起動だけで済む（再ビルドは不要）。
// 有効なときは、ブラウザからのAPI呼び出しをこのサーバーが中継し、セッションCookieを同じオリジンで扱う。
// 詳しくは docs/admin_keycloak_login.md
const keycloakLogin = process.env.ADMIN_OIDC_LOGIN_ENABLED === "true";
const API_PROXY_PREFIX = "/gm-api";

if (keycloakLogin) {
  ["VUE_APP_API_URL", "APP_URL"].forEach((name) => {
    if (!process.env[name]) {
      throw new Error(`ADMIN_OIDC_LOGIN_ENABLED=true には ${name} が必要です`);
    }
  });
}

const apiProxy = {
  target: process.env.VUE_APP_API_URL,
  ws: false,
  onProxyReq: (proxyReq) => {
    // Cloudflareを通ったリクエストを、またCloudflareの先のAPIへ送る。経由の印が残っていると
    // ループとみなされるため外す。APIのホスト判定に使われる x-forwarded-* も引き継がない
    [
      "cdn-loop",
      "cf-connecting-ip",
      "cf-ray",
      "cf-visitor",
      "x-forwarded-host",
      "x-forwarded-proto",
    ].forEach((name) => proxyReq.removeHeader(name));
  },
};

export default {
  // Global page headers (https://go.nuxtjs.dev/config-head)
  server: {
    host: "0.0.0.0",
    port: 8000,
  },
  watchQuery: ["page"],
  head: {
    titleTemplate: "参加団体管理アプリ-管理者ページ",
    title: "管理者ページ",
    meta: [
      { charset: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { hid: "description", name: "description", content: "" },
    ],
    link: [
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico?v=2" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/icon?family=Material+Icons",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css?family=Noto+Sans+JP",
      },
    ],
  },

  publicRuntimeConfig: {
    // CSV・PDFのURLに使う。中継するときは $axios の baseURL に任せる
    apiURL: keycloakLogin ? "" : process.env.VUE_APP_URL,
    keycloakLogin,
    ...(keycloakLogin && { axios: { browserBaseURL: API_PROXY_PREFIX } }),
    imgurClientId: process.env.NEXT_PUBLIC_IMGUR_CLIENT_ID,
  },

  privateRuntimeConfig: {
    // 管理画面自身のURL。SSRのリクエストに Origin として付ける
    appUrl: process.env.APP_URL,
  },

  router: {
    middleware: ["keycloak", "auth"],
  },

  // Global CSS (https://go.nuxtjs.dev/config-css)
  css: ["~/assets/main.scss"],

  // Plugins to run before rendering page (https://go.nuxtjs.dev/config-plugins)
  plugins: [
    { src: "~/plugins/axios.js" },
    { src: "~/plugins/fileter.js", ssr: false },
    { src: "~/plugins/firebase.js" },
    { src: "~/plugins/role" },
  ],

  // Auto import components (https://go.nuxtjs.dev/config-components)
  components: true,

  // Modules for dev and build (recommended) (https://go.nuxtjs.dev/config-modules)
  buildModules: [
    // https://go.nuxtjs.dev/vuetify
    "@nuxtjs/vuetify",
  ],
  // Modules (https://go.nuxtjs.dev/config-modules)
  modules: [
    "@nuxtjs/axios",
    "@nuxtjs/auth",
    "@nuxtjs/proxy",
    ["@nuxtjs/moment", ["ja"]],
  ],

  proxy: keycloakLogin
    ? {
        [API_PROXY_PREFIX]: {
          ...apiProxy,
          pathRewrite: { [`^${API_PROXY_PREFIX}`]: "" },
        },
        "/auth/admin": apiProxy,
      }
    : {},

  build: {
    // schemes/admin.js が元のクラスを読み込むため、ビルドに含める
    transpile: ["@nuxtjs/auth"],
  },

  axios: {
    // baseURL: 'http://localhost:3000'
    baseURL: process.env.VUE_APP_API_URL,
    browserBaseURL: process.env.VUE_APP_URL,
  },

  auth: {
    redirect: {
      login: "/",
      logout: "/",
      callback: false,
      home: "/dashboard",
    },
    strategies: {
      local: {
        _scheme: "~/schemes/admin.js",
        endpoints: {
          login: {
            url: "/api/auth/sign_in",
            method: "post",
            propertyName: false,
          },
          logout: false,
          user: false,
        },
      },
    },
  },
};
