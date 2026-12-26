const API_BASE = '/api';
const TOKEN_KEY = 'rotina-token';

let unauthorizedHandler = null;

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const config = {
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token && !options.skipAuth ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    ...options,
  };
  delete config.skipAuth;

  if (config.body !== undefined && typeof config.body !== 'string') {
    config.body = JSON.stringify(config.body);
  }

  const response = await fetch(`${API_BASE}${path}`, config);
  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (response.status === 401 && !options.ignoreUnauthorized && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (!response.ok) {
    const message = data?.error || `Erro na requisição (${response.status}).`;
    throw new Error(message);
  }

  return data;
}

function buildQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  health: () => request('/health', { skipAuth: true, ignoreUnauthorized: true }),

  // Auth
  getAuthProviders: () =>
    request('/auth/providers', { skipAuth: true, ignoreUnauthorized: true }),
  login: (payload) =>
    request('/auth/login', {
      method: 'POST',
      body: payload,
      skipAuth: true,
      ignoreUnauthorized: true,
    }),
  me: () => request('/auth/me', { ignoreUnauthorized: true }),
  updateProfile: (payload) => request('/auth/profile', { method: 'PUT', body: payload }),
  updatePassword: (payload) => request('/auth/password', { method: 'PUT', body: payload }),

  // Passkeys (WebAuthn)
  getPasskeys: () => request('/auth/passkeys'),
  getPasskeyRegisterOptions: () =>
    request('/auth/passkeys/register/options', { method: 'POST' }),
  verifyPasskeyRegister: (payload) =>
    request('/auth/passkeys/register/verify', { method: 'POST', body: payload }),
  renamePasskey: (id, name) =>
    request(`/auth/passkeys/${id}`, { method: 'PATCH', body: { name } }),
  deletePasskey: (id) => request(`/auth/passkeys/${id}`, { method: 'DELETE' }),
  getPasskeyLoginOptions: (email) =>
    request('/auth/passkeys/login/options', {
      method: 'POST',
      body: email ? { email } : {},
      skipAuth: true,
      ignoreUnauthorized: true,
    }),
  verifyPasskeyLogin: (payload) =>
    request('/auth/passkeys/login/verify', {
      method: 'POST',
      body: payload,
      skipAuth: true,
      ignoreUnauthorized: true,
    }),

  // Google OAuth unlink
  unlinkGoogle: () => request('/auth/google/link', { method: 'DELETE' }),

  // Settings: API Tokens & Integrations
  getApiTokens: () => request('/settings/api-tokens'),
  createApiToken: (name) => request('/settings/api-tokens', { method: 'POST', body: { name } }),
  revokeApiToken: (id) => request(`/settings/api-tokens/${id}`, { method: 'DELETE' }),
  getIntegrationsConfig: () => request('/settings/integrations'),
  updateIntegrationsConfig: (payload) =>
    request('/settings/integrations', { method: 'PUT', body: payload }),

  // Admin: Users management
  getUsers: () => request('/users'),
  createUser: (payload) => request('/users', { method: 'POST', body: payload }),
  updateUser: (id, payload) => request(`/users/${id}`, { method: 'PUT', body: payload }),
  deleteUser: (id) => request(`/users/${id}`, { method: 'DELETE' }),

  getDashboard: (date, month) => request(`/dashboard${buildQuery({ date, month })}`),

  // Categories
  getCategories: (type) => request(`/categories${buildQuery({ type })}`),
  createCategory: (payload) => request('/categories', { method: 'POST', body: payload }),
  updateCategory: (id, payload) => request(`/categories/${id}`, { method: 'PUT', body: payload }),
  deleteCategory: (id) => request(`/categories/${id}`, { method: 'DELETE' }),

  // Tasks (Tickets, Events, Payments)
  getTasks: (params) => request(`/tasks${buildQuery(params)}`),
  getTask: (id) => request(`/tasks/${id}`),
  createTask: (payload) => request('/tasks', { method: 'POST', body: payload }),
  updateTask: (id, payload) => request(`/tasks/${id}`, { method: 'PUT', body: payload }),
  updateTaskStatus: (id, status) =>
    request(`/tasks/${id}/status`, { method: 'PATCH', body: { status } }),
  toggleTaskPaid: (id, is_paid) =>
    request(`/tasks/${id}/pay`, {
      method: 'PATCH',
      body: is_paid !== undefined ? { is_paid } : {},
    }),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),

  // Task Comments (GLPI follow-ups)
  getTaskComments: (taskId) => request(`/tasks/${taskId}/comments`),
  createTaskComment: (taskId, content) =>
    request(`/tasks/${taskId}/comments`, { method: 'POST', body: { content } }),
  deleteTaskComment: (taskId, commentId) =>
    request(`/tasks/${taskId}/comments/${commentId}`, { method: 'DELETE' }),

  // Task Attachments
  getTaskAttachments: (taskId) => request(`/tasks/${taskId}/attachments`),
  uploadTaskAttachment: async (taskId, file) => {
    const token = getAuthToken();
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${API_BASE}/tasks/${taskId}/attachments`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }

    if (!response.ok) {
      throw new Error(data?.error || `Erro no upload (${response.status}).`);
    }

    return data;
  },
  deleteAttachment: (id) => request(`/attachments/${id}`, { method: 'DELETE' }),
  fetchAttachmentBlob: async (id, { inline = false } = {}) => {
    const token = getAuthToken();
    const response = await fetch(
      `${API_BASE}/attachments/${id}/download${inline ? '?inline=1' : ''}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );

    if (response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }

    if (!response.ok) {
      let message = `Erro ao carregar anexo (${response.status}).`;
      try {
        const errData = await response.json();
        if (errData?.error) message = errData.error;
      } catch {
        // ignore JSON parse error
      }
      throw new Error(message);
    }

    const blob = await response.blob();
    return {
      blob,
      contentType: response.headers.get('content-type') || blob.type || 'application/octet-stream',
    };
  },

  // Global Search & Notifications
  searchGlobal: (q, limit = 8) => request(`/search${buildQuery({ q, limit })}`),
  getNotificationsSummary: (date) => request(`/notifications/summary${buildQuery({ date })}`),

  // Finance: Budgets & Analytics
  getBudgets: (month) => request(`/budgets${buildQuery({ month })}`),
  upsertBudget: (payload) => request('/budgets', { method: 'POST', body: payload }),
  copyPreviousBudgets: (month) =>
    request('/budgets/copy-previous', { method: 'POST', body: { month } }),
  deleteBudget: (id) => request(`/budgets/${id}`, { method: 'DELETE' }),
  getFinanceAnalytics: (month) => request(`/finance/analytics${buildQuery({ month })}`),

  // Finance: OFX Import
  previewOfxFile: async (file) => {
    const token = getAuthToken();
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${API_BASE}/finance/ofx/preview`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }

    if (!response.ok) {
      throw new Error(data?.error || `Erro ao ler arquivo OFX (${response.status}).`);
    }

    return data;
  },
  commitOfxImport: (payload) =>
    request('/finance/ofx/commit', { method: 'POST', body: payload }),

  // Wishlist: Future Purchases
  getFuturePurchases: (params) => request(`/future-purchases${buildQuery(params)}`),
  createFuturePurchase: (payload) => request('/future-purchases', { method: 'POST', body: payload }),
  updateFuturePurchase: (id, payload) =>
    request(`/future-purchases/${id}`, { method: 'PUT', body: payload }),
  convertFuturePurchase: (id, payload) =>
    request(`/future-purchases/${id}/convert`, { method: 'POST', body: payload }),
  deleteFuturePurchase: (id) => request(`/future-purchases/${id}`, { method: 'DELETE' }),

  // Changelog
  getChangelog: () => request('/changelog'),

  // Assistant (Unified AI Chat)
  getAssistantMessages: () => request('/assistant/messages'),
  getAssistantUsage: () => request('/assistant/usage'),
  sendAssistantMessage: (text) =>
    request('/assistant/message', { method: 'POST', body: { text } }),
  sendAssistantAudio: async (blob, filename = 'audio.webm') => {
    const token = getAuthToken();
    const formData = new FormData();
    formData.append('audio', blob, filename);

    const response = await fetch(`${API_BASE}/assistant/audio`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }

    if (!response.ok) {
      throw new Error(data?.error || `Erro ao enviar áudio (${response.status}).`);
    }

    return data;
  },
  clearAssistantMessages: () => request('/assistant/messages', { method: 'DELETE' }),

  // Finance: Accounts
  getAccounts: () => request('/accounts'),
  createAccount: (payload) => request('/accounts', { method: 'POST', body: payload }),
  updateAccount: (id, payload) => request(`/accounts/${id}`, { method: 'PUT', body: payload }),
  deleteAccount: (id) => request(`/accounts/${id}`, { method: 'DELETE' }),

  // Finance: Credit Cards
  getCreditCards: (month) => request(`/credit-cards${buildQuery({ month })}`),
  createCreditCard: (payload) => request('/credit-cards', { method: 'POST', body: payload }),
  updateCreditCard: (id, payload) => request(`/credit-cards/${id}`, { method: 'PUT', body: payload }),
  deleteCreditCard: (id) => request(`/credit-cards/${id}`, { method: 'DELETE' }),
  getCardInvoice: (cardId, period) => request(`/credit-cards/${cardId}/invoices/${period}`),
  payCardInvoice: (cardId, period, payload) =>
    request(`/credit-cards/${cardId}/invoices/${period}/pay`, { method: 'POST', body: payload }),
  reopenCardInvoice: (cardId, period) =>
    request(`/credit-cards/${cardId}/invoices/${period}/reopen`, { method: 'POST' }),

  // Finance: Transactions
  getTransactions: (params) => request(`/transactions${buildQuery(params)}`),
  getTransactionsSummary: (month) => request(`/transactions/summary${buildQuery({ month })}`),
  createTransaction: (payload) => request('/transactions', { method: 'POST', body: payload }),
  updateTransaction: (id, payload) => request(`/transactions/${id}`, { method: 'PUT', body: payload }),
  toggleTransactionStatus: (id, status) =>
    request(`/transactions/${id}/status`, {
      method: 'PATCH',
      body: status !== undefined ? { status } : {},
    }),
  deleteTransaction: (id, scope = 'single') =>
    request(`/transactions/${id}${buildQuery({ scope })}`, { method: 'DELETE' }),
  clearTransactions: (payload) =>
    request('/transactions/clear', {
      method: 'DELETE',
      body: payload,
      ignoreUnauthorized: true,
    }),
  batchUpdateTransactionStatus: (ids, status) =>
    request('/transactions/batch-status', { method: 'POST', body: { ids, status } }),
  batchDeleteTransactions: (ids) =>
    request('/transactions/batch-delete', { method: 'POST', body: { ids } }),
  getTransactionsCsvUrl: (params = {}) => {
    const token = getAuthToken();
    return `${API_BASE}/transactions/export-csv${buildQuery({
      ...params,
      ...(token ? { token } : {}),
    })}`;
  },

  // Backup & Restore (token appended for direct browser downloads)
  getBackupExportUrl: () => {
    const token = getAuthToken();
    return `${API_BASE}/backup/export${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },
  getBackupSqliteUrl: () => {
    const token = getAuthToken();
    return `${API_BASE}/backup/sqlite${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },
  importBackup: (payload) => request('/backup/import', { method: 'POST', body: payload }),

  // Admin: Automatic Server Backups
  getAutoBackups: () => request('/backup/auto'),
  runAutoBackup: () => request('/backup/auto/run', { method: 'POST' }),
  deleteAutoBackup: (filename) =>
    request(`/backup/auto/${encodeURIComponent(filename)}`, { method: 'DELETE' }),
  fetchAutoBackupBlob: async (filename) => {
    const token = getAuthToken();
    const response = await fetch(`${API_BASE}/backup/auto/${encodeURIComponent(filename)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }
    if (!response.ok) {
      let message = `Erro ao baixar snapshot (${response.status}).`;
      try {
        const errData = await response.json();
        if (errData?.error) message = errData.error;
      } catch {
        // ignore JSON parse error
      }
      throw new Error(message);
    }
    return response.blob();
  },

  // Daily Routines
  getRoutines: (params) => request(`/routines${buildQuery(params)}`),
  getRoutinesToday: (date) => request(`/routines/today${buildQuery({ date })}`),
  getRoutinesHistory: (days = 7) => request(`/routines/history${buildQuery({ days })}`),
  createRoutine: (payload) => request('/routines', { method: 'POST', body: payload }),
  updateRoutine: (id, payload) => request(`/routines/${id}`, { method: 'PUT', body: payload }),
  deleteRoutine: (id) => request(`/routines/${id}`, { method: 'DELETE' }),
  toggleRoutine: (id, payload = {}) =>
    request(`/routines/${id}/toggle`, { method: 'POST', body: payload }),
};
