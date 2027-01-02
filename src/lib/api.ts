const API_BASE = "/api";

type ApiErrorBody = {
  detail?: unknown;
  message?: unknown;
  error?: unknown;
};

export type CareerJob = {
  id: string;
  title: string;
  company: string;
  location: string;
  category: "job" | "internship" | "walk-in";
  employment_type: string;
  skills: string;
  description?: string;
  posted_date: string | null;
  experience_years?: number | null;
  salary_lakhs_per_year?: number | null;
  government?: boolean;
  application_url: string | null;
  source: string;
  availability_status: string;
  last_checked: string;
};

export type JobCategory = "all" | "job" | "internship" | "walk-in";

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

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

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
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);
  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: options.signal ?? controller.signal,
      headers: {
        Accept: "application/json",
        ...options.headers,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("CareerAI request timed out after 20 seconds. The job source may be slow; try Refresh.");
    }
    throw new Error(
      "CareerAI could not connect to its API. Check the Cloudflare Worker deployment.",
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const contentType = response.headers.get("content-type") ?? "";
  const responseText = await response.text();
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error(`CareerAI received a non-JSON response (HTTP ${response.status}).`);
  }

  let data: unknown;
  try {
    data = JSON.parse(responseText) as unknown;
  } catch {
    throw new Error("CareerAI API returned invalid JSON.");
  }

  if (!response.ok) {
    const body = typeof data === "object" && data !== null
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

export function getJobs(
  category: JobCategory = "all",
  search = "",
  page = 1,
  pageSize = 20,
  forceRefresh = false,
): Promise<JobListResponse> {
  const params = new URLSearchParams({
    category,
    search,
    page: String(page),
    page_size: String(pageSize),
    refresh: String(forceRefresh),
  });

  return request<JobListResponse>(
    `/jobs?${params.toString()}`,
  );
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

function resumeForm(file: File): FormData {
  validateResume(file);

  const form = new FormData();
  form.append("file", file, file.name);

  return form;
}

export function analyzeResume(
  file: File,
): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>(
    "/resume/analyze",
    {
      method: "POST",
      body: resumeForm(file),
    },
  );
}

export function matchResume(
  file: File,
): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>(
    "/resume/match",
    {
      method: "POST",
      body: resumeForm(file),
    },
  );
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
    body: JSON.stringify({
      skills,
      limit,
    }),
  });
}

export function chatWithCareerAI(
  messages: ChatMessage[],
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
    body: JSON.stringify({
      messages,
    }),
  });
}
