let token = '';

const byId = (id) => document.getElementById(id);

const apiRequest = async (path, options = {}) => {
  const baseUrl = byId('apiBaseUrl').value.trim();
  const headers = { 'Content-Type': 'application/json', ...(options.headers ?? {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message ?? 'Request failed');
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
