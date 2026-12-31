
const API_BASE = "/api";

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...options.headers
    }
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `API error ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export async function checkBackend() {
  return request<{ status: string }>("/health");
}

export async function analyzeResume(file: File) {
  const form = new FormData();
  form.append("file", file);

  return request("/resume/analyze", {
    method: "POST",
    body: form
  });
}

export async function chatWithCareerAI(message: string) {
  return request("/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message })
  });
}
