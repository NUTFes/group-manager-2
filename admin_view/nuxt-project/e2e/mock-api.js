const http = require("http");

const port = Number(process.env.PLAYWRIGHT_ADMIN_API_PORT || 3201);
const requests = [];
const unauthorizedPaths = new Set();
const initialUserPageSetting = {
  id: 1,
  fes_year_id: 1,
  is_edit_user: false,
  is_edit_place: false,
  add_fire_equipment_order: true,
};
let userPageSetting = { ...initialUserPageSetting };
let nextSettingUpdateStatus = null;
let currentUser = { status: 200, role_id: 1 };
let comments = [];
let nextCommentId = 1;

const commentCreatedAt = (id) =>
  new Date(
    Date.parse("2026-06-21T10:00:00.000+09:00") + id * 1000
  ).toISOString();

const templates = [
  {
    id: 1,
    locale: "ja",
    name: "GM再提出依頼",
    subject: "【GM再提出】修正をお願いします",
    body: "{group_name} 代表 {user_name} 様\n\n食品名を修正してください。",
    updated_at: "2026-06-21T10:00:00.000+09:00",
  },
  {
    id: 2,
    locale: "en",
    name: "GM Resubmission Request",
    subject: "GM resubmission request",
    body: "Dear {user_name},\n\nPlease revise the application.",
    updated_at: "2026-06-21T10:00:00.000+09:00",
  },
];

const sendJson = (response, status, body, headers = {}) => {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
    ...headers,
  });
  response.end(JSON.stringify(body));
};

const readBody = (request) =>
  new Promise((resolve) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        resolve({});
      }
    });
  });

http
  .createServer(async (request, response) => {
    const url = new URL(request.url, `http://127.0.0.1:${port}`);

    if (request.method === "OPTIONS") {
      sendJson(response, 200, {});
      return;
    }

    if (url.pathname === "/_e2e/health") {
      sendJson(response, 200, { ok: true });
      return;
    }

    if (url.pathname === "/_e2e/requests" && request.method === "GET") {
      sendJson(response, 200, requests);
      return;
    }

    if (url.pathname === "/_e2e/requests" && request.method === "DELETE") {
      requests.length = 0;
      unauthorizedPaths.clear();
      comments = [];
      nextCommentId = 1;
      userPageSetting = { ...initialUserPageSetting };
      nextSettingUpdateStatus = null;
      currentUser = { status: 200, role_id: 1 };
      sendJson(response, 200, { ok: true });
      return;
    }

    // ログイン中のユーザーのロールと、問い合わせの応答コードを差し替える
    if (url.pathname === "/_e2e/current-user" && request.method === "POST") {
      currentUser = { ...currentUser, ...(await readBody(request)) };
      sendJson(response, 200, { ok: true });
      return;
    }

    // テスト側から設定の値（id など）を差し替える
    if (url.pathname === "/_e2e/setting" && request.method === "POST") {
      const payload = await readBody(request);
      userPageSetting = { ...userPageSetting, ...payload };
      sendJson(response, 200, { ok: true });
      return;
    }

    if (
      url.pathname === "/_e2e/next-setting-update-status" &&
      request.method === "POST"
    ) {
      const payload = await readBody(request);
      nextSettingUpdateStatus = payload.status;
      sendJson(response, 200, { ok: true });
      return;
    }

    if (url.pathname === "/_e2e/unauthorized" && request.method === "POST") {
      const payload = await readBody(request);
      unauthorizedPaths.add(payload.path);
      sendJson(response, 200, { ok: true });
      return;
    }

    if (unauthorizedPaths.has(url.pathname)) {
      sendJson(response, 401, { error: "Unauthorized" });
      return;
    }

    // 共通認証のログイン。Keycloakを通ったことにして、戻り先へ戻す
    if (url.pathname === "/auth/admin/login") {
      requests.push({ method: "GET", path: url.pathname + url.search });
      currentUser.status = 200;
      response.writeHead(302, {
        Location: url.searchParams.get("return_to") || "/dashboard",
      });
      response.end();
      return;
    }

    if (url.pathname === "/api/v1/users/show") {
      const { status, role_id } = currentUser;
      sendJson(response, status, {
        status: { code: status, message: status === 200 ? "Success" : "Error" },
        data: status === 200 ? { id: 1, role_id } : [],
      });
      return;
    }

    if (url.pathname === "/api/auth/sign_in" && request.method === "POST") {
      sendJson(
        response,
        200,
        { data: { id: 1, role_id: 1 } },
        {
          "access-token": "e2e-token",
          client: "e2e-client",
          uid: "e2e@example.com",
          "token-type": "Bearer",
        }
      );
      return;
    }

    if (url.pathname === "/api/v1/message_templates") {
      if (request.method === "GET") {
        sendJson(response, 200, {
          status: { code: 200, message: "Success" },
          data: templates,
        });
        return;
      }

      if (request.method === "POST") {
        const payload = await readBody(request);
        requests.push({ method: "POST", path: url.pathname, payload });
        if (payload.name === "保存失敗テンプレート") {
          sendJson(response, 422, {
            status: { code: 422, message: "Unprocessable Entity" },
            data: ["name has already been taken"],
          });
          return;
        }

        sendJson(response, 201, {
          status: { code: 201, message: "Created" },
          data: { id: 2, ...payload, updated_at: templates[0].updated_at },
        });
        return;
      }
    }

    if (url.pathname === "/api/v1/message_templates/1") {
      if (request.method === "PATCH") {
        const payload = await readBody(request);
        requests.push({ method: "PATCH", path: url.pathname, payload });
        sendJson(response, 200, {
          status: { code: 200, message: "Success" },
          data: { ...templates[0], ...payload },
        });
        return;
      }
    }

    if (url.pathname === "/api/v1/message_templates/1/copy_source") {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: {
          locale: "ja",
          name: "GM再提出依頼のコピー",
          subject: "【GM再提出】修正をお願いします",
          body: "{group_name} 代表 {user_name} 様\n\n食品名を修正してください。",
        },
      });
      return;
    }

    if (url.pathname === "/api/v1/message_templates/2/copy_source") {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: {
          locale: "en",
          name: "GM Resubmission Request copy",
          subject: "GM resubmission request",
          body: "Dear {user_name},\n\nPlease revise the application.",
        },
      });
      return;
    }

    if (url.pathname === "/api/v1/get_group_show_for_admin_view/1") {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: {
          group: {
            id: 1,
            name: "技大祭企画",
            project_name: "食品販売",
          },
          user: {
            name: "山田太郎",
            email: "representative@example.com",
          },
        },
      });
      return;
    }

    if (
      url.pathname ===
      "/api/v1/get_health_center_submission_status_show_for_admin_view/1"
    ) {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: {
          submissions: [
            {
              id: 1,
              application_type: "food_product",
              status: "waiting_resubmission",
              comments: [],
            },
          ],
        },
      });
      return;
    }

    if (url.pathname === "/user_page_settings" && request.method === "GET") {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: userPageSetting,
      });
      return;
    }

    if (url.pathname === `/user_page_settings/${userPageSetting.id}`) {
      if (request.method === "PATCH") {
        const payload = await readBody(request);
        requests.push({ method: "PATCH", path: url.pathname, payload });

        if (nextSettingUpdateStatus) {
          const status = nextSettingUpdateStatus;
          nextSettingUpdateStatus = null;
          sendJson(response, status, {
            status: { code: status, message: "Save failed" },
            data: [],
          });
          return;
        }

        userPageSetting = { ...userPageSetting, ...payload };
      }

      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: userPageSetting,
      });
      return;
    }

    // 物品割り当て画面などの asyncData が参照するマスターデータ
    if (url.pathname === "/fes_years") {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: [
          { id: 1, year_num: 2026 },
          { id: 2, year_num: 2027 },
        ],
      });
      return;
    }

    if (url.pathname === "/group_categories") {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: [{ id: 1, name: "一般企画" }],
      });
      return;
    }

    if (
      url.pathname ===
      "/api/v1/get_health_center_submission_status_index_for_admin_view"
    ) {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: [
          {
            group: { id: 1, fes_year_id: 1 },
            group_category: 1,
            fes_year: { id: 1 },
          },
        ],
      });
      return;
    }

    if (
      [
        "/food_products/group/1",
        "/cooking_process_orders/group/1",
        "/employees/group/1",
        "/rental_orders/group/1",
        "/shops",
        "/rental_items",
        "/un_registered_groups",
      ].includes(url.pathname)
    ) {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: [],
      });
      return;
    }

    if (url.pathname === "/venue_maps/group/1") {
      sendJson(response, 404, { error: "Not found" });
      return;
    }

    if (
      url.pathname === "/api/v1/group_mail_comments" &&
      request.method === "GET"
    ) {
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: [...comments].sort((a, b) =>
          b.created_at.localeCompare(a.created_at)
        ),
      });
      return;
    }

    if (
      url.pathname ===
        "/api/v1/create_health_center_submission_status_comment_mail" &&
      request.method === "POST"
    ) {
      const payload = await readBody(request);
      requests.push({ method: "POST", path: url.pathname, payload });
      const commentId = nextCommentId++;
      const comment = {
        id: commentId,
        commentable_type: "HealthCenterSubmissionStatus",
        commentable_id: 1,
        source: "health_center",
        subject: payload.subject,
        body: payload.body,
        mail_delivery_status:
          payload.body === "送信失敗テスト" ? "failed" : "sent",
        created_at: commentCreatedAt(commentId),
      };
      comments.push(comment);

      if (payload.body === "送信失敗テスト") {
        sendJson(response, 502, {
          status: { code: 502, message: "Mail delivery failed" },
          data: comment,
        });
        return;
      }

      sendJson(response, 201, {
        status: { code: 201, message: "Created" },
        data: comment,
      });
      return;
    }

    if (
      url.pathname ===
        "/api/v1/create_health_center_submission_status_comment" &&
      request.method === "POST"
    ) {
      const payload = await readBody(request);
      requests.push({ method: "POST", path: url.pathname, payload });
      const commentId = nextCommentId++;
      const comment = {
        id: commentId,
        commentable_type: "HealthCenterSubmissionStatus",
        commentable_id: 1,
        source: "health_center",
        subject: payload.subject,
        body: payload.body,
        mail_delivery_status: "memo",
        created_at: commentCreatedAt(commentId),
      };
      comments.push(comment);

      sendJson(response, 201, {
        status: { code: 201, message: "Created" },
        data: comment,
      });
      return;
    }

    if (
      /^\/api\/v1\/resend_health_center_submission_status_comment_mail\/\d+$/.test(
        url.pathname
      ) &&
      request.method === "POST"
    ) {
      const id = Number(url.pathname.split("/").pop());
      requests.push({ method: "POST", path: url.pathname, payload: {} });
      const comment = comments.find((c) => c.id === id);

      if (!comment) {
        sendJson(response, 404, {
          status: { code: 404, message: "Not Found" },
          data: [],
        });
        return;
      }

      comment.mail_delivery_status = "sent";
      sendJson(response, 200, {
        status: { code: 200, message: "Success" },
        data: comment,
      });
      return;
    }

    sendJson(response, 404, { error: "Not found" });
  })
  .listen(port, "127.0.0.1");
