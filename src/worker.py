import json
import re
import time
import zipfile
from datetime import date, datetime, timezone
from io import BytesIO
from typing import Any
from xml.etree import ElementTree as ET

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from pypdf import PdfReader

# Read Cloudflare Worker bindings directly.
from workers import env as cf_env


app = FastAPI(
    title="CareerAI API",
    description=(
        "Bengaluru job discovery, resume intelligence, "
        "job matching and AI career assistance"
    ),
    version="1.2.0",
)

YOUTH4WORK_URL = (
    "https://mcp.youth4work.com/api/v1/public/tools/search_jobs"
)
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"

MAX_RESUME_BYTES = 5 * 1024 * 1024
CACHE_TTL_SECONDS = 300

JOB_TYPES = (
    "full-time",
    "part-time",
    "work-from-home",
    "internship",
)

_jobs_cache: dict[str, Any] = {
    "created": 0,
    "full-time": [],
    "part-time": [],
    "work-from-home": [],
    "internship": [],
}


# ---------------------------------------------------------
# SKILL DETECTION
# ---------------------------------------------------------

SKILL_LIBRARY = {
    "Programming": [
        "Python",
        "Java",
        "JavaScript",
        "TypeScript",
        "C++",
    ],
    "Data Analytics": [
        "SQL",
        "Excel",
        "Power BI",
        "Tableau",
        "Data Analysis",
        "Data Cleaning",
    ],
    "Digital Marketing": [
        "SEO",
        "SEM",
        "Google Analytics",
        "Content Marketing",
        "Social Media Marketing",
    ],
    "Business Analysis": [
        "Requirements Gathering",
        "Documentation",
        "Business Analysis",
        "Reporting",
    ],
    "Operations": [
        "MIS",
        "SLA",
        "KPI",
        "CRM",
        "Customer Support",
        "Troubleshooting",
    ],
    "HR Operations": [
        "Recruitment",
        "Onboarding",
        "HRMS",
        "Payroll",
    ],
    "Finance Operations": [
        "Reconciliation",
        "Invoice Processing",
    ],
}

SKILL_ALIASES = {
    "ms excel": "excel",
    "microsoft excel": "excel",
    "powerbi": "power bi",
    "ms powerpoint": "powerpoint",
    "microsoft powerpoint": "powerpoint",
    "js": "javascript",
    "ts": "typescript",
    "py": "python",
    "google analytics 4": "google analytics",
}


def detect_skills(resume_text: str) -> dict[str, list[str]]:
    detected: dict[str, list[str]] = {}

    for category, skills in SKILL_LIBRARY.items():
        matches = []

        for skill in skills:
            pattern = (
                r"(?<!\w)"
                + re.escape(skill)
                + r"(?!\w)"
            )

            if re.search(pattern, resume_text, re.IGNORECASE):
                matches.append(skill)

        if matches:
            detected[category] = matches

    return detected


def normalize_skill(skill: str) -> str:
    value = str(skill).lower().strip()
    value = re.sub(r"[^a-z0-9+#. ]", "", value)
    value = re.sub(r"\s+", " ", value)

    return SKILL_ALIASES.get(value, value)


# ---------------------------------------------------------
# JOB NORMALIZATION
# ---------------------------------------------------------

def clean_job_url(value: Any) -> str | None:
    if not value:
        return None

    matches = re.findall(
        r"https?://[^)\]\s]+",
        str(value),
    )

    return matches[-1].rstrip(")") if matches else None


def classify_job(job: dict[str, Any]) -> str:
    text = " ".join(
        str(job.get(key, "") or "")
        for key in (
            "title",
            "type",
            "summary",
            "description",
        )
    ).lower()

    if re.search(
        r"\b(walk[\s-]?in|walk[\s-]?interview)\b",
        text,
    ):
        return "walk-in"

    if re.search(
        r"\b(internship|intern|trainee)\b",
        text,
    ):
        return "internship"

    return "job"


def normalize_jobs(
    raw_jobs: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    seen: set[str] = set()

    for job in raw_jobs:
        city = str(
            job.get("city", "") or ""
        ).strip().lower()

        if city not in {"bangalore", "bengaluru"}:
            continue

        job_id = str(
            job.get("id", "") or ""
        ).strip()

        if not job_id or job_id in seen:
            continue

        seen.add(job_id)

        raw_skills = job.get("skills") or ""

        if isinstance(raw_skills, list):
            raw_skills = ", ".join(
                str(skill) for skill in raw_skills
            )

        normalized.append({
            "id": job_id,
            "title": (
                job.get("title")
                or "Untitled opportunity"
            ),
            "company": (
                job.get("company")
                or "Company not listed"
            ),
            "location": "Bengaluru",
            "category": classify_job(job),
            "employment_type": job.get("type") or "",
            "skills": str(raw_skills),
            "posted_date": (
                job.get("posted")
                or job.get("postedDate")
            ),
            "experience_years": job.get(
                "experienceYears"
            ),
            "salary_lakhs_per_year": job.get(
                "salaryLakhsPerYear"
            ),
            "government": bool(
                job.get("government", False)
            ),
            "application_url": clean_job_url(
                job.get("url")
            ),
            "source": "Youth4work",
            "availability_status": "unverified",
            "last_checked": date.today().isoformat(),
        })

    return normalized


# ---------------------------------------------------------
# CLOUDFLARE WORKER SECRET
# ---------------------------------------------------------

def get_openrouter_key() -> str | None:
    """
    Read the deployed Worker secret through Cloudflare's
    Python Workers environment binding.
    """
    try:
        value = getattr(
            cf_env,
            "OPENROUTER_API_KEY",
            None,
        )
    except Exception:
        return None

    if not value:
        return None

    return str(value).strip() or None


# ---------------------------------------------------------
# EXTERNAL API REQUESTS
# ---------------------------------------------------------

async def external_json(
    url: str,
    method: str = "GET",
    payload: dict | None = None,
    headers: dict | None = None,
) -> dict:
    """
    Send external requests through Cloudflare Workers Fetch API.

    Convert Python dictionaries to native JavaScript objects
    using Pyodide's supported dict_converter.
    """
    import js
    from js import Object
    from pyodide.ffi import to_js

    request_headers = {
        "Accept": "application/json",
        **(headers or {}),
    }

    if payload is not None:
        request_headers["Content-Type"] = "application/json"

    # Correct Python dictionary to JavaScript object conversion.
    js_headers = to_js(
        request_headers,
        dict_converter=Object.fromEntries,
    )

    fetch_options = {
        "method": method,
        "headers": js_headers,
        "redirect": "follow",
    }

    if payload is not None:
        fetch_options["body"] = json.dumps(payload)

    response = await js.fetch(
        url,
        **fetch_options,
    )

    body = await response.text()

    if not response.ok:
        raise RuntimeError(
            "External service returned HTTP "
            f"{response.status}: {body[:400]}"
        )

    try:
        return json.loads(body)
    except json.JSONDecodeError as exc:
        raise RuntimeError(
            "External service returned invalid JSON"
        ) from exc


# ---------------------------------------------------------
# YOUTH4WORK JOB COLLECTION
# ---------------------------------------------------------

async def collect_jobs(
    job_type: str,
    max_pages: int = 7,
    query: str = "",
) -> list[dict[str, Any]]:
    all_jobs: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for page in range(1, max_pages + 1):
        payload = {
            "city": "Bangalore",
            "type": job_type,
            "page": page,
        }

        if query.strip():
            payload["query"] = query.strip()[:100]

        data = await external_json(
            YOUTH4WORK_URL,
            method="POST",
            payload=payload,
        )

        results = data.get("results", [])

        if not isinstance(results, list):
            break

        for job in results:
            job_id = str(
                job.get("id", "") or ""
            ).strip()

            if job_id and job_id not in seen_ids:
                seen_ids.add(job_id)
                all_jobs.append(job)

        if not data.get("hasMore", False) or not results:
            break

    return all_jobs


async def get_all_listings(
    force_refresh: bool = False,
) -> list[dict[str, Any]]:
    now = time.time()

    cache_is_valid = (
        not force_refresh
        and now - float(
            _jobs_cache.get("created", 0)
        ) < CACHE_TTL_SECONDS
    )

    if cache_is_valid:
        cached = []

        for job_type in JOB_TYPES:
            cached.extend(
                _jobs_cache.get(job_type, [])
            )

        if cached:
            return cached

    try:
        collected: dict[str, list[dict[str, Any]]] = {}

        page_limits = {
            "full-time": 7,
            "part-time": 5,
            "work-from-home": 5,
            "internship": 10,
        }

        for job_type in JOB_TYPES:
            raw = await collect_jobs(
                job_type,
                max_pages=page_limits[job_type],
            )

            collected[job_type] = normalize_jobs(raw)

        _jobs_cache.update({
            "created": now,
            **collected,
        })

        merged: dict[str, dict[str, Any]] = {}

        for job_type in JOB_TYPES:
            for item in collected[job_type]:
                merged[item["id"]] = item

        return list(merged.values())

    except Exception as exc:
        cached = []

        for job_type in JOB_TYPES:
            cached.extend(
                _jobs_cache.get(job_type, [])
            )

        if cached:
            return cached

        raise HTTPException(
            status_code=502,
            detail=(
                "Job source unavailable: "
                f"{str(exc)[:250]}"
            ),
        ) from exc


# ---------------------------------------------------------
# JOB SEARCH
# ---------------------------------------------------------

@app.get("/api/jobs")
async def get_jobs(
    category: str = Query(
        "all",
        pattern="^(all|job|internship|walk-in)$",
    ),
    search: str = Query("", max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(
        20,
        ge=1,
        le=50,
    ),
):
    keyword = search.strip()

    if keyword:
        if category == "internship":
            source_types = ["internship"]

        elif category == "job":
            source_types = [
                "full-time",
                "part-time",
                "work-from-home",
            ]

        elif category == "walk-in":
            source_types = [
                "full-time",
                "part-time",
                "work-from-home",
            ]

        else:
            source_types = list(JOB_TYPES)

        raw_matches: list[dict[str, Any]] = []

        for job_type in source_types:
            raw_matches.extend(
                await collect_jobs(
                    job_type,
                    max_pages=2,
                    query=keyword,
                )
            )

        listings = normalize_jobs(raw_matches)

    elif category == "walk-in":
        raw_matches = []

        for job_type in (
            "full-time",
            "part-time",
            "work-from-home",
        ):
            for term in ("walk-in", "walk in"):
                raw_matches.extend(
                    await collect_jobs(
                        job_type,
                        max_pages=2,
                        query=term,
                    )
                )

        listings = normalize_jobs(raw_matches)

    else:
        listings = await get_all_listings()

    if category == "job":
        listings = [
            item for item in listings
            if item["category"] == "job"
        ]

    elif category == "internship":
        listings = [
            item for item in listings
            if item["category"] == "internship"
        ]

    elif category == "walk-in":
        listings = [
            item for item in listings
            if item["category"] == "walk-in"
        ]

    unique: dict[str, dict[str, Any]] = {}

    for item in listings:
        unique[item["id"]] = item

    listings = list(unique.values())

    total = len(listings)
    start = (page - 1) * page_size

    results = listings[
        start:start + page_size
    ]

    message = ""

    if category == "walk-in" and total == 0:
        message = (
            "No Bengaluru walk-in announcements were "
            "returned by the connected source. "
            "No unverified interviews have been added."
        )

    elif keyword and total == 0:
        message = (
            f"No Bengaluru listings matched '{keyword}'. "
            "Try a shorter or different search phrase."
        )

    return {
        "location": "Bengaluru",
        "category": category,
        "search": keyword,
        "total": total,
        "page": page,
        "page_size": page_size,
        "results": results,
        "source_status": "live-query",
        "message": message,
    }


# ---------------------------------------------------------
# RESUME-TO-JOB MATCHING
# ---------------------------------------------------------

def match_resume_to_jobs(
    resume_skills: list[str],
    jobs: list[dict[str, Any]],
    limit: int = 10,
) -> list[dict[str, Any]]:
    candidate = {
        normalize_skill(skill)
        for skill in resume_skills
    }

    results = []

    for job in jobs:
        required = [
            skill.strip()
            for skill in str(
                job.get("skills") or ""
            ).split(",")
            if skill.strip()
        ]

        if not required:
            continue

        matched = [
            skill for skill in required
            if normalize_skill(skill) in candidate
        ]

        missing = [
            skill for skill in required
            if normalize_skill(skill) not in candidate
        ]

        score = round(
            len(matched) / len(required) * 100
        )

        results.append({
            "job_id": job["id"],
            "title": job["title"],
            "company": job["company"],
            "location": "Bengaluru",
            "match_percentage": score,
            "matched_skills": matched,
            "missing_skills": missing,
            "application_url": job.get(
                "application_url"
            ),
            "score_explanation": (
                f"{len(matched)} of "
                f"{len(required)} listed skills matched."
            ),
        })

    return sorted(
        results,
        key=lambda item: item["match_percentage"],
        reverse=True,
    )[:limit]


class MatchRequest(BaseModel):
    skills: list[str] = Field(default_factory=list)
    limit: int = Field(default=10, ge=1, le=50)


@app.post("/api/chat")
async def careerai_chat(payload: dict):
    api_key = get_openrouter_key()

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="OPENROUTER_API_KEY is not configured.",
        )

    messages = payload.get("messages")

    if (
        not messages
        and isinstance(payload.get("message"), str)
    ):
        messages = [
            {
                "role": "user",
                "content": payload["message"],
            }
        ]

    if not isinstance(messages, list) or not messages:
        raise HTTPException(
            status_code=400,
            detail="Send a non-empty messages array.",
        )

    cleaned = []

    for item in messages[-30:]:
        if (
            not isinstance(item, dict)
            or item.get("role") not in {"user", "assistant"}
        ):
            continue

        content = str(
            item.get("content", "")
        )[:8000].strip()

        if content:
            cleaned.append({
                "role": item["role"],
                "content": content,
            })

    if not cleaned or not any(
        item["role"] == "user"
        for item in cleaned
    ):
        raise HTTPException(
            status_code=400,
            detail="Send at least one valid user message.",
        )

    system_prompt = """
You are CareerAI, a practical career assistant
for job seekers in India.

Answer the exact question.
Use clear, beginner-friendly language.
Prioritize Bengaluru opportunities when relevant.
Give practical career, resume and interview guidance.
Never invent job vacancies, salaries or interview dates.
Never claim a job is verified without checking its source.
Do not invent qualifications or candidate experience.
For live vacancies, direct users to CareerAI's Find Jobs section.
""".strip()

    try:
        result = await external_json(
            OPENROUTER_URL,
            method="POST",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Accept": "application/json",
            },
                      payload={
                "models": [
                    "meta-llama/llama-3.3-70b-instruct:free",
                    "qwen/qwen3.8-27b:free",
                    "qwen/qwen3-32b:free",
                ],
                "temperature": 0.2,
                "max_tokens": 1536,
                "messages": [
                    {
                        "role": "system",
                        "content": system_prompt,
                    },
                    *cleaned,
                ],
            },
        )

        if not isinstance(result, dict):
            raise RuntimeError(
                "Invalid response format from OpenRouter."
            )

        api_error = result.get("error")

        if api_error:
            raise RuntimeError(
                "OpenRouter error: "
                + str(api_error)[:400]
            )

        choices = result.get("choices") or []

        if not choices:
            raise RuntimeError(
                "OpenRouter returned no response choices. "
                + json.dumps({
                    "model": result.get("model"),
                    "provider": result.get("provider"),
                    "id": result.get("id"),
                })
            )

        choice = choices[0]

        if choice.get("error"):
            raise RuntimeError(
                "Model generation error: "
                + str(choice["error"])[:400]
            )

        message = choice.get("message") or {}
        content = message.get("content")

        if isinstance(content, str):
            answer = content.strip()

        elif isinstance(content, list):
            answer = "\n".join(
                part.get("text", "")
                for part in content
                if isinstance(part, dict)
                and isinstance(part.get("text"), str)
            ).strip()

        else:
            answer = ""

        if not answer:
            diagnostic = {
                "model": result.get("model"),
                "provider": result.get("provider"),
                "generation_id": result.get("id"),
                "finish_reason": choice.get("finish_reason"),
                "usage": result.get("usage"),
            }

            raise RuntimeError(
                "Model returned no visible text: "
                + json.dumps(diagnostic, ensure_ascii=True)
            )

        return {
            "status": "success",
            "model": result.get("model"),
            "reply": answer,
        }

    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=(
                "CareerAI AI service error: "
                + str(exc)[:900]
            ),
        ) from exc
    if not resume_text.strip():
        raise HTTPException(
            status_code=422,
            detail=(
                "No readable text found. "
                "Scanned image-only PDFs are not "
                "supported by this extractor."
            ),
        )

    return (
        filename,
        resume_text,
        detect_skills(resume_text),
    )


@app.post("/api/resume/analyze")
async def analyze_resume(
    file: UploadFile = File(...),
):
    filename, resume_text, detected = (
        await process_resume(file)
    )

    flat = [
        skill
        for group in detected.values()
        for skill in group
    ]

    return {
        "status": "success",
        "filename": filename,
        "characters_extracted": len(resume_text),
        "total_skills": len(flat),
        "skills_detected": detected,
        "skills": flat,
        "resume_text_preview": resume_text[:4000],
    }


@app.post("/api/resume/match")
async def resume_match(
    file: UploadFile = File(...),
):
    filename, resume_text, detected = (
        await process_resume(file)
    )

    candidate_skills = [
        skill
        for group in detected.values()
        for skill in group
    ]

    matching_error = ""

    try:
        listings = await get_all_listings()

        matches = match_resume_to_jobs(
            candidate_skills,
            listings,
            limit=10,
        )

    except HTTPException as exc:
        matches = []
        matching_error = str(exc.detail)

    return {
        "status": "success",
        "location": "Bengaluru",
        "filename": filename,
        "skills_detected": detected,
        "skills": candidate_skills,
        "total_skills": len(candidate_skills),
        "total_matches": len(matches),
        "matches": matches,
        "matching_error": matching_error,
        "resume_text_preview": resume_text[:2500],
    }


# ---------------------------------------------------------
# HEALTH CHECK
# ---------------------------------------------------------

@app.get("/api/health")
async def health():
    api_key = get_openrouter_key()

    return {
        "status": "healthy",
        "timestamp": datetime.now(
            timezone.utc
        ).isoformat(),
        "openrouter_configured": bool(api_key),
    }


# ---------------------------------------------------------
# AI ASSISTANT
# ---------------------------------------------------------

@app.post("/api/chat")
async def careerai_chat(payload: dict):
    api_key = get_openrouter_key()

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail=(
                "The Worker cannot access the "
                "OPENROUTER_API_KEY binding."
            ),
        )

    messages = payload.get("messages")

    if (
        not messages
        and isinstance(payload.get("message"), str)
    ):
        messages = [
            {
                "role": "user",
                "content": payload["message"],
            }
        ]

    if not isinstance(messages, list) or not messages:
        raise HTTPException(
            status_code=400,
            detail="Send a non-empty messages array",
        )

    cleaned = []

    for item in messages[-30:]:
        if (
            not isinstance(item, dict)
            or item.get("role") not in {
                "user",
                "assistant",
            }
        ):
            continue

        content = str(
            item.get("content", "")
        )[:8000].strip()

        if content:
            cleaned.append({
                "role": item["role"],
                "content": content,
            })

    if not cleaned:
        raise HTTPException(
            status_code=400,
            detail="No valid chat messages supplied",
        )

    system_prompt = """
You are CareerAI, a reliable and practical career assistant
for job seekers in India.

Answer the exact question.
Keep answers concise and useful.
Use short paragraphs and simple bullet points.
Never invent jobs, salaries or recruiter requirements.
Prioritize Bengaluru opportunities when relevant.
Never invent candidate experience or qualifications.
Use readable plain text.

For live job searches, use the connected job listings.
Do not claim a job is verified without checking its source.
""".strip()

    try:
        result = await external_json(
            OPENROUTER_URL,
            method="POST",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Accept": "application/json",
            },
            payload={
                "model": "openrouter/free",
                "temperature": 0.25,
                "max_tokens": 750,
                "messages": [
                    {
                        "role": "system",
                        "content": system_prompt,
                    },
                    *cleaned,
                ],
            },
        )

        choices = result.get("choices", [])

        if not choices:
            raise RuntimeError(
                "OpenRouter returned no response choices"
            )

        answer = (
            choices[0]
            .get("message", {})
            .get("content")
        )

        if (
            not isinstance(answer, str)
            or not answer.strip()
        ):
            raise RuntimeError(
                "OpenRouter returned an empty AI response"
            )

        return {
            "status": "success",
            "model": result.get("model"),
            "reply": answer,
        }

    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=(
                "AI service error: "
                f"{str(exc)[:250]}"
            ),
        ) from exc


# ---------------------------------------------------------
# CLOUDFLARE STATIC FRONTEND
# ---------------------------------------------------------

async def serve_frontend(
    path: str,
    request: Request,
):
    if path == "api" or path.startswith("api/"):
        raise HTTPException(
            status_code=404,
            detail="API endpoint not found",
        )

    worker_env = request.scope["env"]
    target_path = path or "index.html"

    asset_response = await worker_env.ASSETS.fetch(
        f"https://assets.local/{target_path}"
    )

    if (
        asset_response.status == 404
        and target_path != "index.html"
    ):
        asset_response = await worker_env.ASSETS.fetch(
            "https://assets.local/index.html"
        )

    body = await asset_response.bytes()

    return Response(
        content=body,
        status_code=asset_response.status,
        headers=asset_response.headers,
    )


@app.api_route(
    "/",
    methods=["GET", "HEAD"],
)
async def frontend_root(request: Request):
    return await serve_frontend("", request)


@app.api_route(
    "/{path:path}",
    methods=["GET", "HEAD"],
)
async def frontend_assets(
    path: str,
    request: Request,
):
    return await serve_frontend(path, request)


# ---------------------------------------------------------
# CLOUDFLARE PYTHON WORKER ENTRY POINT
# ---------------------------------------------------------

from workers import asgi

Default = asgi.entrypoint(app)
