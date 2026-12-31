const API_BASE = "/api";

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, options);
  const contentType = response.headers.get("content-type") || "";
  const responseText = await response.text();

  if (!contentType.toLowerCase().includes("json")) {
    throw new Error(
      `CareerAI received HTML instead of JSON (HTTP ${response.status}). ` +
      "The Cloudflare API proxy is not reaching the FastAPI backend."
    );
  }

  let data: unknown;

  try {
    data = JSON.parse(responseText);
  } catch {
    throw new Error("CareerAI backend returned invalid JSON.");
  }

  if (!response.ok) {
    const body =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : {};

    throw new Error(
      String(
        body.detail ||
        body.message ||
        body.error ||
        `API request failed: ${response.status}`
      )
    );
  }

  return data as T;
}

export function checkBackend(): Promise<{ status: string }> {
  return request<{ status: string }>("/health");
}

export async function analyzeResume(
  file: File
): Promise<Record<string, unknown>> {
  const extension = file.name.toLowerCase().split(".").pop();

  if (extension !== "pdf" && extension !== "docx") {
    throw new Error("Please upload a PDF or DOCX resume.");
  }

  if (file.size === 0) {
    throw new Error("The selected resume file is empty.");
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

export function chatWithCareerAI(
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
