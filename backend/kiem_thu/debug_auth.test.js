const test = require('node:test');
const assert = require('node:assert/strict');
const handlePublicRoutes = require('../duong_dan_api/cong_khai');

function createStrictResponse() {
  return {
    statusCode: null,
    body: null,
    writableEnded: false,
    writeHead(status) {
      if (this.writableEnded) {
        const error = new Error('Cannot write headers after they are sent to the client');
        error.code = 'ERR_HTTP_HEADERS_SENT';
        throw error;
      }
      this.statusCode = status;
    },
    end(body) {
      this.body = JSON.parse(body);
      this.writableEnded = true;
    }
  };
}

test('unauthenticated debug profile sends one 401 response', async () => {
  const res = createStrictResponse();
  const context = {
    req: { headers: {} },
    res,
    method: 'GET',
    url: new URL('http://localhost/api/v1/debug/me'),
    parts: ['api', 'v1', 'debug', 'me'],
    body: {},
    user: null,
    id: (prefix) => `${prefix}_test`
  };

  await assert.doesNotReject(() => handlePublicRoutes(context));
  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, {
    error: 'UNAUTHORIZED',
    message: 'Vui lòng đăng nhập để tiếp tục.'
  });
});
