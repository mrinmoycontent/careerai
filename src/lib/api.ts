const API_BASE = "/api";

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...options.headers,
    },
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `API error ${response.status}`);
  }

  return (await response.json()) as T;
}

export async function checkBackend(): Promise<{ status: string }> {
  return request<{ status: string }>("/health");
}

export async function analyzeResume(
  file: File
): Promise<Record<string, unknown>> {
  const allowedTypes = [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ];

  const extension = file.name.toLowerCase().split(".").pop();

  if (
    !allowedTypes.includes(file.type) &&
    extension !== "pdf" &&
    extension !== "docx"
  ) {
    throw new Error("Upload a PDF or DOCX file.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Resume must be smaller than 5 MB.");
  }

  const form = new FormData();
  form.append("file", file);

  return request<Record<string, unknown>>("/resume/analyze", {
    method: "POST",
    body: form,
  });
}

export async function chatWithCareerAI(
  message: string
): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>("/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ message }),
  });
}
