const API_BASE = '/api';

async function request(path, options = {}) {
  const config = {
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    ...options,
  };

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
  health: () => request('/health'),

  getDashboard: (date) => request(`/dashboard${buildQuery({ date })}`),

  // Categories
  getCategories: () => request('/categories'),
  createCategory: (payload) => request('/categories', { method: 'POST', body: payload }),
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

  // Backup & Restore
  backupExportUrl: `${API_BASE}/backup/export`,
  backupSqliteUrl: `${API_BASE}/backup/sqlite`,
  importBackup: (payload) => request('/backup/import', { method: 'POST', body: payload }),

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
