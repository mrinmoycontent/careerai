const API_BASE = (
  import.meta.env.VITE_API_URL ||
  window.location.origin
).replace(/\/$/, "");

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
  });

  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    throw new Error(
      `API returned a non-JSON response for ${path}. Check backend routing.`
    );
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.detail || data.message || `Request failed (${response.status})`
    );
  }

  return data as T;
}

export async function analyzeResume(file: File) {
  if (!["application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]
        .includes(file.type)) {
    throw new Error("Upload a PDF or DOCX file.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Resume must be smaller than 5 MB.");
  }

  const formData = new FormData();
  formData.append("file", file);

  return apiRequest<Record<string, unknown>>(
    "/resume/analyze",
    {
      method: "POST",
      body: formData,
    }
  );
}
