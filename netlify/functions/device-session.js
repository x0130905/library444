const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

exports.handler = async function handler(event, context) {
  const user = context.clientContext && context.clientContext.user;
  if (!user) {
    return json(401, { error: '请先登录。' });
  }

  let payload = {};
  try {
    payload = event.body ? JSON.parse(event.body) : {};
  } catch {
    return json(400, { error: '请求格式不正确。' });
  }

  const action = String(payload.action || '').trim();
  const sessionId = String(payload.sessionId || '').trim();
  if (!sessionId || !/^[a-zA-Z0-9._:-]{12,120}$/.test(sessionId)) {
    return json(400, { error: '设备会话无效。' });
  }

  const userId = getUserId(user);
  const key = `user-${safeKey(userId)}`;
  const store = await getSessionStore();
  const now = Date.now();
  const current = await getRecord(store, key);
  const expired = current && now - Number(current.updatedAt || 0) > SESSION_TTL_MS;

  if (action === 'register') {
    const record = {
      sessionId,
      userId,
      email: user.email || '',
      userAgent: event.headers['user-agent'] || '',
      updatedAt: now,
    };
    await store.setJSON(key, record);
    return json(200, { active: true });
  }

  if (action === 'check') {
    if (!current || expired) {
      await store.setJSON(key, {
        sessionId,
        userId,
        email: user.email || '',
        userAgent: event.headers['user-agent'] || '',
        updatedAt: now,
      });
      return json(200, { active: true });
    }

    if (current.sessionId !== sessionId) {
      return json(409, { active: false, error: '该账号已在另一台设备登录。' });
    }

    await store.setJSON(key, { ...current, updatedAt: now });
    return json(200, { active: true });
  }

  if (action === 'logout') {
    if (current && current.sessionId === sessionId) {
      await store.delete(key);
    }
    return json(200, { active: false });
  }

  return json(400, { error: '未知设备会话操作。' });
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
