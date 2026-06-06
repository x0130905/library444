const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

exports.assertDeviceSession = async function assertDeviceSession(event, user) {
  const sessionId = String(event.headers['x-device-session'] || event.headers['X-Device-Session'] || '').trim();
  if (!sessionId) {
    return {
      ok: false,
      response: json(401, { error: '缺少设备会话，请重新登录。' }),
    };
  }

  const userId = getUserId(user);
  const key = `user-${safeKey(userId)}`;
  const store = await getSessionStore();
  const now = Date.now();
  const current = await getRecord(store, key);
  const expired = current && now - Number(current.updatedAt || 0) > SESSION_TTL_MS;

  if (!current || expired) {
    await store.setJSON(key, {
      sessionId,
      userId,
      email: user.email || '',
      userAgent: event.headers['user-agent'] || '',
      updatedAt: now,
    });
    return { ok: true };
  }

  if (current.sessionId !== sessionId) {
    return {
      ok: false,
      response: json(409, { error: '该账号已在另一台设备登录。' }),
    };
  }

  await store.setJSON(key, { ...current, updatedAt: now });
  return { ok: true };
};

async function getSessionStore() {
  const { getStore } = await import('@netlify/blobs');
  return getStore('device-sessions');
}

async function getRecord(store, key) {
  try {
    return await store.get(key, { type: 'json' });
  } catch {
    return null;
  }
}

function getUserId(user) {
  return user.sub || user.id || user.email || 'unknown-user';
}

function safeKey(value) {
  return String(value).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 160);
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(body),
  };
}
