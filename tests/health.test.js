const test = require('node:test');
const assert = require('node:assert');

const app = require('../server/app');

// 빈 포트에 서버를 잠깐 띄우고, 테스트가 끝나면 닫는다
let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://localhost:${server.address().port}`;
});

test.after(() => {
  server.close();
});

test('GET /api/health 는 200과 status ok, 서버가 켜진 시각을 돌려준다', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  const body = await res.json();
  const again = await (await fetch(`${baseUrl}/api/health`)).json();

  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(Object.keys(body), ['status', 'startedAt']);
  assert.strictEqual(body.status, 'ok');
  // 켜진 시각은 ISO 글자이고, 지금보다 뒤일 수 없고, 다시 불러도 바뀌지 않는다
  assert.strictEqual(new Date(body.startedAt).toISOString(), body.startedAt);
  assert.ok(Date.parse(body.startedAt) <= Date.now());
  assert.strictEqual(again.startedAt, body.startedAt);
});

test('응답에 X-Powered-By 헤더가 없다', async () => {
  const res = await fetch(`${baseUrl}/api/health`);

  assert.strictEqual(res.headers.get('x-powered-by'), null);
});

test('없는 API 경로는 404와 JSON을 돌려준다', async () => {
  const res = await fetch(`${baseUrl}/api/nothing`);
  const body = await res.json();

  assert.strictEqual(res.status, 404);
  assert.ok(body.error);
});

test('깨진 JSON을 보내면 400을 돌려준다', async () => {
  const res = await fetch(`${baseUrl}/api/health`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{깨진 JSON',
  });

  assert.strictEqual(res.status, 400);
});

test('본문이 100KB를 넘으면 413을 돌려주고 서버는 계속 동작한다', async () => {
  const res = await fetch(`${baseUrl}/api/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '가'.repeat(50000) }),
  });
  const body = await res.json();
  const health = await fetch(`${baseUrl}/api/health`);

  assert.strictEqual(res.status, 413);
  assert.ok(body.error);
  assert.strictEqual(health.status, 200);
});

test('public 폴더의 index.html을 내려준다', async () => {
  const res = await fetch(`${baseUrl}/`);
  const text = await res.text();

  assert.strictEqual(res.status, 200);
  assert.ok(text.includes('<html'));
});
