const API_BASE = "/api";

type ApiErrorBody = {
  detail?: unknown;
  message?: unknown;
  error?: unknown;
};

export type JobCategory = "all" | "job" | "internship" | "walk-in";

export type CareerJob = {
  id: string;
  title: string;
  company: string;
  location: string;
  category: "job" | "internship" | "walk-in";
  employment_type: string;
  skills: string;
  posted_date: string | null;
  application_url: string | null;
  source: string;
  availability_status: string;
  last_checked: string;
};

export type JobMatch = {
  job_id: string;
  title: string;
  company: string;
  location: string;
  match_percentage: number;
  matched_skills: string[];
  missing_skills: string[];
  application_url: string | null;
  score_explanation: string;
};

export type CareerChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatMessage = CareerChatMessage;

export type JobListResponse = {
  location: string;
  category: JobCategory;
  total: number;
  page: number;
  page_size: number;
  results: CareerJob[];
  message?: string;
  source_status?: string;
};

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        Accept: "application/json",
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      "CareerAI could not connect to its Cloudflare API. Check that the latest Worker deployment is active.",
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  const responseText = await response.text();

  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error(
      `CareerAI received a non-JSON response (HTTP ${response.status}). The Cloudflare API Worker is not serving this route.`,
    );
  }

  let data: unknown;

  try {
    data = JSON.parse(responseText) as unknown;
  } catch {
    throw new Error("CareerAI API returned invalid JSON.");
  }

  if (!response.ok) {
    const body =
      typeof data === "object" && data !== null
        ? (data as ApiErrorBody)
        : {};

    const message = body.detail ?? body.message ?? body.error;

    throw new Error(
      typeof message === "string"
        ? message
        : `CareerAI API failed (HTTP ${response.status}).`,
    );
  }

  return data as T;
}

export function checkBackend(): Promise<{
  status: string;
  timestamp?: string;
}> {
  return request("/health");
}

export function fetchJobs(args: {
  category: JobCategory;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<JobListResponse> {
  const params = new URLSearchParams({
    category: args.category,
    search: args.search ?? "",
    page: String(args.page ?? 1),
    page_size: String(args.pageSize ?? 10),
  });

  return request<JobListResponse>(`/jobs?${params.toString()}`);
}

export function getJobs(
  category: JobCategory = "all",
  search = "",
  page = 1,
): Promise<JobListResponse> {
  return fetchJobs({
    category,
    search,
    page,
    pageSize: 20,
  });
}

function validateResume(file: File): void {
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
}

export function matchResume(
  file: File,
): Promise<Record<string, unknown>> {
  validateResume(file);

  const form = new FormData();
  form.append("file", file, file.name);

  return request<Record<string, unknown>>("/resume/match", {
    method: "POST",
    body: form,
  });
}

export async function analyzeResume(
  file: File,
): Promise<Record<string, unknown>> {
  return matchResume(file);
}

export function matchJobs(
  skills: string[],
  limit = 10,
): Promise<{
  location: string;
  total_matches: number;
  results: JobMatch[];
}> {
  return request("/jobs/match", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ skills, limit }),
  });
}

export function chatWithCareerAI(
  messages: CareerChatMessage[],
): Promise<{
  status: string;
  reply: string;
  model?: string;
}> {
  return request("/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messages }),
  });
}
