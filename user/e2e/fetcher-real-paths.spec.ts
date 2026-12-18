import { test as base, expect, request } from '@playwright/test';
import type {
  APIRequestContext,
  APIResponse,
  Locator,
  Page,
} from '@playwright/test';
import ja from '../public/locales/ja/common.json';

// 期待値: b5a31ef26 のフォーム送信仕様。Railsへの通信はmockしない。
const API = process.env.PLAYWRIGHT_API_BASE_URL ?? 'http://api:3000';
if (!['api', 'localhost', '127.0.0.1'].includes(new URL(API).hostname))
  throw new Error('Local API only');
const text = (path: string): string =>
  path
    .split('.')
    .reduce(
      (obj, key) => (obj as Record<string, unknown>)[key],
      ja as unknown
    ) as string;
const skip = { 'X-Skip-Slack-Notification': 'true' };
const password = 'fetcher-e2e-local-password';
type Row = Record<string, unknown> & { id: number };
type App = {
  api: APIRequestContext;
  page: Page;
  groupId: number;
  open: (category?: number, grouped?: boolean) => Promise<void>;
  data: <T = Row>(path: string) => Promise<T>;
};

async function data(
  response: Pick<APIResponse, 'ok' | 'status' | 'url' | 'json'>,
  allowMissing = false
) {
  expect(response.ok(), `HTTP ${response.status()} ${response.url()}`).toBe(
    true
  );
  const body = await response.json();
  if (!allowMissing) expect(body.status?.code ?? 200).toBeLessThan(400);
  return body.data;
}
const test = base.extend<{ app: App }>({
  app: async ({ page }, runFixture, testInfo) => {
    page.setDefaultTimeout(10000);
    const observedWrites: { method: string; path: string; status: number }[] =
      [];
    page.on('response', (response) => {
      const url = new URL(response.url());
      const method = response.request().method();
      if (
        url.origin === new URL(API).origin &&
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
      ) {
        observedWrites.push({
          method,
          path: url.pathname,
          status: response.status(),
        });
      }
    });
    let api = await request.newContext({
      baseURL: API,
      extraHTTPHeaders: { 'Content-Type': 'application/json', ...skip },
    });
    const email = `fetcher-browser-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
    const registered = await api.post('/api/auth', {
      data: {
        registration: {
          name: 'Fetcher browser test',
          email,
          password,
          password_confirmation: password,
          role_id: 1,
        },
      },
    });
    expect(registered.ok()).toBe(true);
    const userId = (await registered.json()).data.id;
    const headers = registered.headers();
    await api.dispose();
    api = await request.newContext({
      baseURL: API,
      extraHTTPHeaders: {
        'Content-Type': 'application/json',
        ...skip,
        'access-token': headers['access-token'],
        client: headers.client,
        uid: headers.uid,
      },
    });
    const settings = (await data(await api.get('/user_page_settings'))) as Row;
    const flags = Object.fromEntries(
      Object.entries(settings)
        .filter(([, v]) => typeof v === 'boolean')
        .map(([k]) => [k, true])
    );
    await data(
      await api.patch(`/user_page_settings/${settings.id}`, { data: flags })
    );
    const app: App = {
      api,
      page,
      groupId: 0,
      data: async (path) => data(await api.get(path), true),
      open: async (category = 1, grouped = true) => {
        if (grouped) {
          const group = await data(
            await api.post('/groups', {
              data: {
                name: 'E2E団体',
                project_name: 'E2E企画',
                activity: '試験',
                user_id: userId,
                group_category_id: category,
                fes_year_id: 1,
              },
            })
          );
          app.groupId = group.id;
        }
        await page.route('**/_next/image**', async (route) =>
          route.fulfill({
            status: 200,
            contentType: 'image/png',
            body: Buffer.from(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
              'base64'
            ),
          })
        );
        await page.route(`${new URL(API).origin}/**`, async (route) =>
          route.continue({ headers: { ...route.request().headers(), ...skip } })
        );
        await page.goto('/');
        await page
          .getByRole('button', { name: 'ログイン', exact: true })
          .click();
        await page.getByLabel('メールアドレス').fill(email);
        await page.getByLabel('パスワード').fill(password);
        await page
          .locator('form')
          .filter({ has: page.getByLabel('メールアドレス') })
          .getByRole('button', { name: 'ログイン', exact: true })
          .click();
        await expect(page).toHaveURL(/\/home/, { timeout: 15000 });
        await page.waitForLoadState('networkidle');
      },
    };
    try {
      await runFixture(app);
    } finally {
      try {
        await testInfo.attach('real-api-writes', {
          body: JSON.stringify(observedWrites, null, 2),
          contentType: 'application/json',
        });
        if (!page.isClosed() && testInfo.status !== 'passed')
          await testInfo.attach('screen-before-cleanup', {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          });
        if (!page.isClosed())
          await testInfo.attach('page-before-cleanup', {
            body: await page.content(),
            contentType: 'text/html',
          });
        await page.close();
        const group = await data(await api.get(`/groups/user/${userId}`), true);
        if (group?.id) {
          const unregistered = await data(
            await api.get(`/un_registered_groups?group_id=${group.id}`),
            true
          );
          for (const row of unregistered)
            expect(
              (await api.delete(`/un_registered_groups/${row.id}`)).ok()
            ).toBe(true);
          expect((await api.delete(`/groups/${group.id}`)).ok()).toBe(true);
        }
        await data(
          await api.patch(`/user_page_settings/${settings.id}`, {
            data: Object.fromEntries(
              Object.entries(settings).filter(([, v]) => typeof v === 'boolean')
            ),
          })
        );
        expect((await api.delete('/api/auth')).ok()).toBe(true);
      } finally {
        await api.dispose();
      }
    }
  },
});
test.describe.configure({ mode: 'default' });
test.setTimeout(45000);
async function section(page: Page, key: string) {
  const button = page.getByRole('button', {
    name: new RegExp(text(`applications.${key}.title`)),
  });
  await button.click();
  return button.locator('xpath=..');
}
const field = (section: Locator, key: string) =>
  section.getByLabel(text(key), { exact: false });
const save = (section: Locator) => section.locator('button[type="submit"]');
async function choose(section: Locator, name: string, value: string) {
  await expect(section.locator('input[type="radio"]').first()).toBeVisible();
  await section
    .locator('input[type="radio"]')
    .filter({ visible: true })
    .evaluateAll(
      (nodes, args) => {
        const node = nodes.find(
          (n) =>
            (n as HTMLInputElement).name === args[0] &&
            (n as HTMLInputElement).value === args[1]
        );
        if (!node) throw new Error('Radio missing: ' + args.join('/'));
        (node as HTMLInputElement).click();
      },
      [text(name), value]
    );
}
async function firstOption(select: Locator, index = 0) {
  const options = await select.locator('option').evaluateAll((nodes) =>
    nodes
      .map((n) => ({
        value: (n as HTMLOptionElement).value,
        disabled: (n as HTMLOptionElement).disabled,
      }))
      .filter((o) => !o.disabled && o.value !== '' && o.value !== '0')
  );
  expect(options.length).toBeGreaterThan(index);
  await select.selectOption(options[index].value);
  return Number(options[index].value);
}
async function write(
  page: Page,
  method: string,
  path: string,
  action: () => Promise<unknown>
) {
  const response = page.waitForResponse(
    (r) => r.request().method() === method && new URL(r.url()).pathname === path
  );
  await action();
  const result = await data(await response);
  await page.waitForLoadState('networkidle');
  return result;
}

test('団体: ブラウザから新規POST・編集PATCHし、再読み込みと実DBで全入力を保持する', async ({
  app,
}) => {
  await app.open(1, false);
  const s = await section(app.page, 'group');
  await field(s, 'applications.group.fields.name').fill('団体 & + 日本語');
  await field(s, 'applications.group.fields.projectName').fill('企画?=演目');
  await field(s, 'applications.group.fields.activity').fill('展示の内容');
  const created = await write(app.page, 'POST', '/groups', () =>
    save(s).click()
  );
  app.groupId = created.id;
  expect(await app.data(`/groups/${created.id}`)).toMatchObject({
    name: '団体 & + 日本語',
    project_name: '企画?=演目',
    activity: '展示の内容',
    is_international: false,
    is_external: false,
  });
  await s.getByRole('button', { name: '修正', exact: true }).click();
  await field(s, 'applications.group.fields.name').fill('変更した団体');
  await write(app.page, 'PATCH', `/groups/${created.id}`, () =>
    save(s).click()
  );
  await app.page.reload();
  const reopened = await section(app.page, 'group');
  expect(await app.data(`/groups/${created.id}`)).toMatchObject({
    name: '変更した団体',
  });
  test.fail(
    true,
    '団体は保存後の再読込で空の編集フォームになる。固定baseの旧sourceでも再現済み。'
  );
  await expect
    .poll(
      async () =>
        (await reopened
          .getByText('変更した団体', { exact: true })
          .isVisible()) ||
        ((await field(reopened, 'applications.group.fields.name').count()) >
          0 &&
          (await field(
            reopened,
            'applications.group.fields.name'
          ).inputValue()) === '変更した団体')
    )
    .toBe(true);
});

test('会場: 希望3件を登録し、修正した備考を実DBと再読込後の画面で確認する', async ({
  app,
}) => {
  await app.open();
  const s = await section(app.page, 'venue');
  const selects = s.locator('select');
  const first = await firstOption(selects.nth(0), 0);
  const second = await firstOption(selects.nth(1), 0);
  const third = await firstOption(selects.nth(2), 0);
  await s.locator('textarea').fill('E2E会場備考');
  const created = await write(app.page, 'POST', '/place_orders', () =>
    save(s).click()
  );
  expect(await app.data(`/place_orders/${created.id}`)).toMatchObject({
    group_id: app.groupId,
    first,
    second,
    third,
    remark: 'E2E会場備考',
  });
  await s.getByRole('button', { name: '修正', exact: true }).click();
  await s.locator('textarea').fill('変更した会場備考');
  await write(app.page, 'PATCH', `/place_orders/${created.id}`, () =>
    save(s).click()
  );
  await app.page.reload();
  await expect(
    (await section(app.page, 'venue')).getByText('変更した会場備考', {
      exact: true,
    })
  ).toBeVisible();
});

test('従業員: はいで登録・編集し、いいえへ切り替えて申請行と未登録行を実DBで確認する', async ({
  app,
}) => {
  await app.open();
  const s = await section(app.page, 'employees');
  await choose(s, 'applications.employees.radio.label', '1');
  await s.getByLabel('従業員名', { exact: false }).first().fill('E2E従業員');
  await s.getByLabel('学籍番号', { exact: false }).first().fill('12345678');
  await write(app.page, 'POST', '/employees', () => save(s).click());
  let rows = await app.data<Row[]>(`/employees/group/${app.groupId}`);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'E2E従業員', student_id: 12345678 }),
    ])
  );
  await s.getByRole('button', { name: '修正', exact: true }).first().click();
  await s.getByLabel('従業員名', { exact: false }).first().fill('更新従業員');
  await save(s).click();
  await expect
    .poll(async () =>
      JSON.stringify(await app.data<Row[]>(`/employees/group/${app.groupId}`))
    )
    .toContain('更新従業員');
  await app.page.reload();
  const re = await section(app.page, 'employees');
  await expect(re.getByText('更新従業員', { exact: true })).toBeVisible();
  await re.getByRole('button', { name: '修正', exact: true }).first().click();
  await choose(re, 'applications.employees.radio.label', '2');
  await re.getByRole('button', { name: '登録', exact: true }).click();
  await expect
    .poll(
      async () =>
        await app.data(
          `/un_registered_groups/group?group_id=${app.groupId}&order_type=3`
        )
    )
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({ group_id: app.groupId }),
      ])
    );
  rows = (await (await app.api.get(`/employees/group/${app.groupId}`)).json())
    .data;
  expect(rows ?? []).toEqual([]);
});

test('副代表: 新規・更新・一人参加への削除を実画面から行う', async ({
  app,
}) => {
  await app.open();
  const s = await section(app.page, 'viceRepresentative');
  await choose(s, 'applications.viceRepresentative.fields.isIndividual', '0');
  await field(s, 'applications.viceRepresentative.fields.name').fill(
    'E2E副代表'
  );
  await field(s, 'applications.viceRepresentative.fields.studentId').fill(
    '12345678'
  );
  await firstOption(field(s, 'applications.viceRepresentative.fields.gradeId'));
  await firstOption(
    field(s, 'applications.viceRepresentative.fields.departmentId')
  );
  await field(s, 'applications.viceRepresentative.fields.email').fill(
    'rep@example.test'
  );
  await field(s, 'applications.viceRepresentative.fields.tel').fill(
    '09012345678'
  );
  const created = await write(app.page, 'POST', '/sub_reps', () =>
    save(s).click()
  );
  expect(await app.data(`/sub_reps/${created.id}`)).toMatchObject({
    name: 'E2E副代表',
    group_id: app.groupId,
  });
  await s.getByRole('button', { name: '修正', exact: true }).click();
  await field(s, 'applications.viceRepresentative.fields.name').fill(
    '更新副代表'
  );
  await write(app.page, 'PATCH', `/sub_reps/${created.id}`, () =>
    save(s).click()
  );
  await app.page.reload();
  const re = await section(app.page, 'viceRepresentative');
  await expect(re.getByText('更新副代表', { exact: true })).toBeVisible();
  await re.getByRole('button', { name: '修正', exact: true }).click();
  await choose(re, 'applications.viceRepresentative.fields.isIndividual', '1');
  await write(app.page, 'DELETE', `/sub_reps/${created.id}`, () =>
    save(re).click()
  );
  expect(
    await app.data(
      `/un_registered_groups/group?group_id=${app.groupId}&order_type=2`
    )
  ).toEqual(
    expect.arrayContaining([expect.objectContaining({ group_id: app.groupId })])
  );
});

test('ステージオプション: 4つの選択を新規保存し実DBでbooleanを確認する', async ({
  app,
}) => {
  await app.open(3);
  const s = await section(app.page, 'stageOptions');
  for (const [key, value] of [
    ['ownEquipment', '1'],
    ['bgm', '0'],
    ['cameraPermission', '1'],
    ['loudSound', '0'],
  ])
    await choose(s, `applications.stageOptions.fields.${key}`, value);
  const created = await write(app.page, 'POST', '/stage_common_options', () =>
    save(s).click()
  );
  expect(await app.data(`/stage_common_options/${created.id}`)).toMatchObject({
    group_id: app.groupId,
    own_equipment: true,
    bgm: false,
    camera_permission: true,
    loud_sound: false,
  });
  // 既存GETがnilを返す問題は別のknown-bug試験で扱い、更新できたとは扱わない。
});

test('ステージ: 晴雨を新規保存し、再読込後にPUTで更新する', async ({ app }) => {
  await app.open(3);
  const s = await section(app.page, 'stage');
  await s.locator('input[type="radio"]').first().check();
  for (let i = 0; i < 4; i++) await firstOption(s.locator('select').nth(i));
  const inputs = s.locator('input:not([type="radio"])');
  for (let i = 0; i < 3; i++) await inputs.nth(i).fill(i === 1 ? '10' : '5');
  await save(s).click();
  const orders = async () =>
    (await app.data<Row[]>(`/stage_orders?group_id=${app.groupId}`)).filter(
      (r: Row) => r.group_id === app.groupId
    );
  await expect.poll(async () => (await orders()).length).toBe(2);
  expect(await orders()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ is_sunny: true, use_time_interval: '10分' }),
      expect.objectContaining({ is_sunny: false, use_time_interval: '10分' }),
    ])
  );
  await app.page.reload();
  const re = await section(app.page, 'stage');
  await re.getByRole('button', { name: '修正', exact: true }).click();
  await re.locator('input:not([type="radio"])').nth(1).fill('15');
  await save(re).click();
  await expect
    .poll(async () => (await orders()).map((r: Row) => r.use_time_interval))
    .toEqual(['15分', '15分']);
});

test('物品: 追加・数量変更・削除・申請しない・申請再開を実画面から保存する', async ({
  app,
}) => {
  await app.open();
  const s = await section(app.page, 'rentItems');
  await choose(s, 'applications.rentItems.radio.question', '1');
  const item = await firstOption(
    field(s, 'applications.rentItems.fields.item').first()
  );
  await field(s, 'applications.rentItems.fields.count')
    .first()
    .selectOption('2');
  const statusRefreshed = app.page.waitForResponse(
    (r) =>
      r.request().method() === 'GET' &&
      new URL(r.url()).pathname === '/health_center_submission_statuses'
  );
  await write(app.page, 'POST', '/rental_orders', () => save(s).click());
  await (await statusRefreshed).finished();
  const rows = await app.data<Row[]>(`/rental_orders/group/${app.groupId}`);
  expect(rows).toEqual([
    expect.objectContaining({
      rental_item_id: item,
      num: 2,
      group_id: app.groupId,
    }),
  ]);
  await s.getByRole('button', { name: '修正', exact: true }).click();
  await field(s, 'applications.rentItems.fields.count')
    .first()
    .selectOption('1');
  await write(app.page, 'PATCH', `/rental_orders/${rows[0].id}`, () =>
    save(s).click()
  );
  await app.page.reload();
  const re = await section(app.page, 'rentItems');
  await re.getByRole('button', { name: '修正', exact: true }).click();
  await choose(re, 'applications.rentItems.radio.question', '0');
  await re.getByRole('button', { name: '登録', exact: true }).click();
  await expect(
    app.page.getByText(
      text('applications.rentItems.messages.registerNoItemsSuccess'),
      { exact: true }
    )
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        await app.data(
          `/un_registered_groups/group?group_id=${app.groupId}&order_type=0`
        )
    )
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({ group_id: app.groupId }),
      ])
    );
  // group GETが404をfmtで返すときも、申請行が存在しないことを確認する。
  const deleted = await app.api.get(`/rental_orders/group/${app.groupId}`);
  expect((await deleted.json()).data).toEqual([]);
  await re.getByRole('button', { name: '修正', exact: true }).click();
  await choose(re, 'applications.rentItems.radio.question', '1');
  await firstOption(field(re, 'applications.rentItems.fields.item').first());
  await save(re).click();
  await expect
    .poll(async () =>
      (
        await app.api.get(
          `/un_registered_groups/group?group_id=${app.groupId}&order_type=0`
        )
      )
        .json()
        .then((b) => b.data)
    )
    .toEqual([]);
});

test('販売品: 実フォームで複数作成し、編集保存で外した行だけ削除して残行を更新する', async ({
  app,
}) => {
  await app.open();
  let s = await section(app.page, 'foodProduct');
  for (let i = 0; i < 3; i++) {
    if (i)
      await s
        .getByRole('button', {
          name: text('applications.foodProduct.buttons.add'),
          exact: true,
        })
        .click();
    await field(s, 'applications.foodProduct.fields.name')
      .nth(i)
      .fill(`E2E販売品${i}`);
    await field(s, 'applications.foodProduct.fields.day1').nth(i).fill('5');
    await field(s, 'applications.foodProduct.fields.day2').nth(i).fill('6');
  }
  await write(app.page, 'POST', '/food_products/upsert', () => save(s).click());
  const rows = await app.data<Row[]>(`/food_products/group/${app.groupId}`);
  expect(rows).toHaveLength(3);
  await app.page.reload();
  s = await section(app.page, 'foodProduct');
  await s.getByRole('button', { name: '修正', exact: true }).click();
  await s.getByRole('button', { name: '削除', exact: true }).first().click();
  await s.getByRole('button', { name: '削除', exact: true }).first().click();
  await field(s, 'applications.foodProduct.fields.name').fill('残した販売品');
  await save(s).click();
  await expect
    .poll(async () =>
      (await app.data<Row[]>(`/food_products/group/${app.groupId}`)).map(
        (r: Row) => r.name
      )
    )
    .toEqual(['残した販売品']);
  await app.page.reload();
  const re = await section(app.page, 'foodProduct');
  await expect(re.getByText('残した販売品', { exact: true })).toBeVisible();
  await re.getByRole('button', { name: '削除', exact: true }).click();
  await expect
    .poll(async () =>
      (await app.api.get(`/food_products/group/${app.groupId}`))
        .json()
        .then((b) => b.data)
    )
    .toEqual([]);
});

test('購入品: 単件作成・単件更新・一括保存を実画面から行いDBと再読込で確認する', async ({
  app,
}) => {
  await app.open();
  const food = await data(
    await app.api.post('/food_products', {
      data: {
        group_id: app.groupId,
        name: 'E2E購入品用',
        first_day_num: 1,
        second_day_num: 1,
        is_cooking: false,
        is_alcohol: false,
      },
    })
  );
  await app.page.reload();
  const s = await section(app.page, 'purchaseLists');
  async function fill(index: number, name: string) {
    await field(s, 'applications.purchaseLists.fields.foodProduct')
      .nth(index)
      .selectOption(String(food.id));
    await field(s, 'applications.purchaseLists.fields.items')
      .nth(index)
      .fill(name);
    await firstOption(
      field(s, 'applications.purchaseLists.fields.shop').nth(index)
    );
    await field(s, 'applications.purchaseLists.fields.purchaseDate')
      .nth(index)
      .fill('2026-10-01');
  }
  await fill(0, '小麦粉');
  const created = await write(app.page, 'POST', '/purchase_lists', () =>
    save(s).click()
  );
  expect(await app.data(`/purchase_lists/${created.id}`)).toMatchObject({
    items: '小麦粉',
    food_product_id: food.id,
  });
  await s.getByRole('button', { name: '修正', exact: true }).first().click();
  await field(s, 'applications.purchaseLists.fields.items')
    .first()
    .fill('更新小麦粉');
  await write(app.page, 'PATCH', `/purchase_lists/${created.id}`, () =>
    save(s).click()
  );
  await s.getByRole('button', { name: '修正', exact: true }).first().click();
  await s
    .getByRole('button', {
      name: text('applications.purchaseLists.buttons.addItem'),
      exact: true,
    })
    .click();
  await fill(1, '砂糖');
  await write(app.page, 'POST', '/purchase_lists/upsert', () =>
    save(s).click()
  );
  const rows = await app.data<Row[]>(
    `/purchase_lists/food_product?food_product_ids[]=${food.id}`
  );
  expect(rows.map((r: Row) => r.items).sort()).toEqual(
    ['更新小麦粉', '砂糖'].sort()
  );
  await app.page.reload();
  const re = await section(app.page, 'purchaseLists');
  await expect(re.getByText('砂糖', { exact: true })).toBeVisible();
});

test('広報: 既存画像を保持した文章・announceの編集を実Railsへ保存する', async ({
  app,
}) => {
  await app.open();
  const created = await data(
    await app.api.post('/public_relations', {
      data: {
        group_id: app.groupId,
        blurb: '元の紹介',
        picture_name: 'old.png',
        picture_path: 'https://i.imgur.com/fetcher-old.png',
        is_announcement_requested: true,
      },
    })
  );
  await app.page.reload();
  const s = await section(app.page, 'publicRelations');
  await expect
    .poll(
      async () =>
        (await save(s).isVisible()) ||
        (await s.getByRole('button', { name: '修正', exact: true }).isVisible())
    )
    .toBe(true);
  if (!(await save(s).isVisible()))
    await s.getByRole('button', { name: '修正', exact: true }).click();
  await field(s, 'applications.publicRelations.fields.text').fill(
    '変更した紹介 & +'
  );
  await choose(s, 'applications.publicRelations.fields.announce', '0');
  await write(app.page, 'PATCH', `/public_relations/${created.id}`, () =>
    save(s).click()
  );
  expect(await app.data(`/public_relations/${created.id}`)).toMatchObject({
    blurb: '変更した紹介 & +',
    picture_name: 'old.png',
    picture_path: 'https://i.imgur.com/fetcher-old.png',
    is_announcement_requested: false,
  });
  await app.page.reload();
  await expect(
    (await section(app.page, 'publicRelations')).getByText('変更した紹介 & +', {
      exact: true,
    })
  ).toBeVisible();
});

test('電力: 新規保存・使用しない・再申請を実ブラウザから行う', async ({
  app,
}) => {
  await app.open();
  const s = await section(app.page, 'power');
  async function fill(name: string) {
    await s.getByLabel('機器の名称').first().fill(name);
    await s.getByLabel('機器のメーカー名').first().fill('E2Eメーカー');
    await s.getByLabel('型番').first().fill('E2E-90');
    await s.getByLabel('製品URL').first().fill('https://example.test/device');
    await s.getByLabel('電力量 (W)').first().fill('90');
  }
  await choose(s, 'applications.power.radio.question', '1');
  await fill('E2E照明');
  await write(app.page, 'PUT', '/power_orders/submit', () => save(s).click());
  expect(await app.data<Row[]>(`/power_orders/group/${app.groupId}`)).toEqual([
    expect.objectContaining({ item: 'E2E照明', power: 90 }),
  ]);
  await s.getByRole('button', { name: '修正', exact: true }).first().click();
  await choose(s, 'applications.power.radio.question', '2');
  await write(app.page, 'PUT', '/power_orders/submit', () =>
    s.getByRole('button', { name: '登録', exact: true }).click()
  );
  expect(
    (await (await app.api.get(`/power_orders/group/${app.groupId}`)).json())
      .data
  ).toEqual([]);
  expect(
    await app.data(
      `/un_registered_groups/group?group_id=${app.groupId}&order_type=1`
    )
  ).toEqual(
    expect.arrayContaining([expect.objectContaining({ group_id: app.groupId })])
  );
  await app.page.reload();
  const re = await section(app.page, 'power');
  await re.getByRole('button', { name: '修正', exact: true }).first().click();
  await choose(re, 'applications.power.radio.question', '1');
  await fill('再申請した照明');
  await write(app.page, 'PUT', '/power_orders/submit', () => save(re).click());
  expect(await app.data<Row[]>(`/power_orders/group/${app.groupId}`)).toEqual([
    expect.objectContaining({ item: '再申請した照明', power: 90 }),
  ]);
});

test('火気: 新規保存・一覧削除・使用しないを実Railsへ反映する', async ({
  app,
}) => {
  await app.open();
  const s = await section(app.page, 'fireEquipment');
  await choose(s, 'applications.fireEquipment.radio.question', '1');
  await s.getByLabel('火気の名称').fill('E2Eコンロ');
  await s.getByLabel('火気の台数').fill('2');
  await s.getByLabel('燃料').selectOption({ label: 'LPガス' });
  await s.getByLabel('使用用途').fill('E2E調理');
  await s.getByLabel('備考').fill('E2E備考');
  await write(app.page, 'PUT', '/fire_equipment_orders/submit', () =>
    s.getByRole('button', { name: '登録', exact: true }).click()
  );
  expect(
    await app.data<Row[]>(`/fire_equipment_orders/group/${app.groupId}`)
  ).toEqual([
    expect.objectContaining({
      name: 'E2Eコンロ',
      quantity: 2,
      fuel: 'lp_gas',
    }),
  ]);
  await app.page.reload();
  const re = await section(app.page, 'fireEquipment');
  await expect(re.getByText('E2Eコンロ', { exact: true })).toBeVisible();
  await write(app.page, 'PUT', '/fire_equipment_orders/submit', () =>
    re.getByRole('button', { name: '削除', exact: true }).click()
  );
  expect(
    await app.data<Row[]>(`/fire_equipment_orders/group/${app.groupId}`)
  ).toEqual([]);
  await choose(re, 'applications.fireEquipment.radio.question', '2');
  await re.getByRole('button', { name: '登録', exact: true }).click();
  await expect
    .poll(
      async () =>
        await app.data(
          `/un_registered_groups/group?group_id=${app.groupId}&order_type=4`
        )
    )
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({ group_id: app.groupId }),
      ])
    );
});

test('広報: ブラウザで画像を選択し、新規POST・画像差替えPATCHを実Railsへ保存する', async ({
  app,
}) => {
  expect(
    process.env.NEXT_PUBLIC_IMGUR_CLIENT_ID,
    'test command must set mock Imgur client ID'
  ).toBeTruthy();
  await app.open();
  let uploads = 0;
  // 外部Imgurのみ代替する。Railsの保存・取得はすべて実通信。
  await app.page.route('https://api.imgur.com/3/image', async (route) => {
    uploads++;
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON().image).toBeTruthy();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: { link: `https://i.imgur.com/fetcher-e2e-${uploads}.png` },
      }),
    });
  });
  const png = await app.page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    return c.toDataURL('image/png').split(',')[1];
  });
  let s = await section(app.page, 'publicRelations');
  async function image(name: string) {
    const chooser = app.page.waitForEvent('filechooser');
    await s.getByRole('button', { name: /PR画像/ }).click();
    await (
      await chooser
    ).setFiles({
      name,
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    });
    await expect(
      s.getByText(`アップロード済み: ${name}`, { exact: true })
    ).toBeVisible();
  }
  await field(s, 'applications.publicRelations.fields.text').fill('新しい紹介');
  await image('first.png');
  const created = await write(app.page, 'POST', '/public_relations', () =>
    save(s).click()
  );
  expect(await app.data(`/public_relations/${created.id}`)).toMatchObject({
    blurb: '新しい紹介',
    picture_name: 'first.png',
    picture_path: 'https://i.imgur.com/fetcher-e2e-1.png',
  });
  await app.page.reload();
  s = await section(app.page, 'publicRelations');
  if (!(await save(s).isVisible()))
    await s.getByRole('button', { name: '修正', exact: true }).click();
  await image('replacement.png');
  await write(app.page, 'PATCH', `/public_relations/${created.id}`, () =>
    save(s).click()
  );
  expect(await app.data(`/public_relations/${created.id}`)).toMatchObject({
    picture_name: 'replacement.png',
    picture_path: 'https://i.imgur.com/fetcher-e2e-2.png',
  });
  expect(uploads).toBe(2);
});

test('既存不具合: ステージオプションは保存済みの値を取得できず更新画面へ届かない', async ({
  app,
}) => {
  await app.open(3);
  const created = await data(
    await app.api.post('/stage_common_options', {
      data: {
        group_id: app.groupId,
        own_equipment: true,
        bgm: false,
        camera_permission: true,
        loud_sound: false,
      },
    })
  );
  await app.page.reload();
  const s = await section(app.page, 'stageOptions');
  await s.getByRole('button', { name: '修正', exact: true }).click();
  await expect(s.locator('form')).toBeVisible();
  const persisted = await app.data(`/stage_common_options/${created.id}`);
  expect(persisted.id).toBe(created.id);
  const fromGroup = await app.data(
    `/stage_common_options/group/${app.groupId}`
  );
  test.fail(
    true,
    '旧Railsのget_by_group_idが@place_order(nil)を返す。更新経路は未到達。'
  );
  expect(fromGroup).toMatchObject({ id: created.id, own_equipment: true });
});

test('副代表: 一人参加の未登録行を204で解除して、新規副代表を実画面から保存する', async ({
  app,
}) => {
  await app.open();
  const unregistered = await data(
    await app.api.post('/un_registered_groups', {
      data: { un_registered_group: { group_id: app.groupId, order_type: 2 } },
    })
  );
  await app.page.reload();
  const s = await section(app.page, 'viceRepresentative');
  await s.getByRole('button', { name: '修正', exact: true }).click();
  await choose(s, 'applications.viceRepresentative.fields.isIndividual', '0');
  await field(s, 'applications.viceRepresentative.fields.name').fill(
    '再登録副代表'
  );
  await field(s, 'applications.viceRepresentative.fields.studentId').fill(
    '12345678'
  );
  await firstOption(field(s, 'applications.viceRepresentative.fields.gradeId'));
  await firstOption(
    field(s, 'applications.viceRepresentative.fields.departmentId')
  );
  await field(s, 'applications.viceRepresentative.fields.email').fill(
    'rep@example.test'
  );
  await field(s, 'applications.viceRepresentative.fields.tel').fill(
    '09012345678'
  );
  const removed = app.page.waitForResponse(
    (r) =>
      r.request().method() === 'DELETE' &&
      new URL(r.url()).pathname === `/un_registered_groups/${unregistered.id}`
  );
  const created = await write(app.page, 'POST', '/sub_reps', () =>
    save(s).click()
  );
  expect((await removed).status()).toBe(204);
  expect(await app.data(`/sub_reps/${created.id}`)).toMatchObject({
    name: '再登録副代表',
    group_id: app.groupId,
  });
  expect(
    await app.data(
      `/un_registered_groups/group?group_id=${app.groupId}&order_type=2`
    )
  ).toEqual([]);
});
