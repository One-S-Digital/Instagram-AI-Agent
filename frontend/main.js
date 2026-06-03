let token = '';

const byId = (id) => document.getElementById(id);

const readResponseBody = async (response) => {
  const rawText = await response.text();
  if (!rawText) {
    return null;
  }

  try {
    return JSON.parse(rawText);
  } catch {
    return rawText;
  }
};

const apiRequest = async (path, options = {}) => {
  const baseUrl = byId('apiBaseUrl').value.trim();
  const headers = { 'Content-Type': 'application/json', ...(options.headers ?? {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const data = await readResponseBody(response);
  if (!response.ok) {
    const message = typeof data === 'object' && data && 'message' in data ? data.message : 'Request failed';
    throw new Error(String(message));
  }

  return data;
};

byId('loginBtn').addEventListener('click', async () => {
  try {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: byId('username').value,
        password: byId('password').value,
      }),
    });
    token = data.accessToken;
    byId('authStatus').textContent = 'Authenticated';
  } catch (error) {
    token = '';
    byId('authStatus').textContent = `Login failed: ${error.message}`;
  }
});

byId('submitJobBtn').addEventListener('click', async () => {
  try {
    const payload = JSON.parse(byId('payload').value);
    const data = await apiRequest('/jobs', {
      method: 'POST',
      body: JSON.stringify({ type: byId('jobType').value, payload }),
    });
    byId('jobCreateStatus').textContent = `Queued ${data.id}`;
    byId('jobId').value = data.id;
  } catch (error) {
    byId('jobCreateStatus').textContent = `Submit failed: ${error.message}`;
  }
});

byId('pollBtn').addEventListener('click', async () => {
  try {
    const jobId = byId('jobId').value.trim();
    const data = await apiRequest(`/jobs/${jobId}`);
    byId('jobStatus').textContent = JSON.stringify(data, null, 2);
  } catch (error) {
    byId('jobStatus').textContent = `Fetch failed: ${error.message}`;
  }
});
