
const API = "/api";

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, options);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.detail || data.error || `Request failed: ${response.status}`);
  }

  return data as T;
}

export const careerAI = {
  jobs: (category = "all", search = "") =>
    api<any>(`/jobs?category=${category}&search=${encodeURIComponent(search)}`),

  match: (skills: string[]) =>
    api<any>("/jobs/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skills, limit: 20 })
    }),

  analyzeResume: (file: File) => {
    const body = new FormData();
    body.append("file", file);

    return api<any>("/resume/analyze", {
      method: "POST",
      body
    });
  },

  resumeSkills: (file: File) => {
    const body = new FormData();
    body.append("file", file);

    return api<any>("/resume/skills", {
      method: "POST",
      body
    });
  },

  chat: (message: string) =>
    api<any>("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: message }]
      })
    })
};
