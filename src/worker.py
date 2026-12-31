import asyncio
import json
import re
import time
import zipfile
from datetime import date, datetime, timezone
from io import BytesIO
from typing import Any
from xml.etree import ElementTree as ET
from urllib.parse import urlencode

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
GOOGLE_NEWS_RSS_QUERIES = [
    ("walk-in", '"walk-in" Bengaluru jobs hiring when:7d'),
    ("walk-in", '"walk in" Bangalore recruitment when:7d'),
    ("walk-in", "Bengaluru walk-in interview vacancies when:7d"),
    ("walk-in", "Bangalore walk-in drive recruitment when:7d"),
    ("job", "Bengaluru jobs hiring vacancy recruitment when:7d"),
    ("job", '"non voice" Bengaluru jobs hiring when:7d'),
    ("job", '"chat support" Bengaluru jobs hiring when:7d'),
    ("job", '"KYC analyst" Bengaluru jobs hiring when:7d'),
    ("job", '"work from home" Bengaluru jobs hiring when:7d'),
    ("internship", "Bengaluru internship openings hiring when:7d"),
]
GOOGLE_NEWS_RSS_BASE = "https://news.google.com/rss/search"
PUBLIC_JOB_API_SOURCES = {
    "Careerry": "https://careerry.com/api/public/v1/jobs",
    "Interveiw": "https://interveiw.com/api/public/v1/jobs",
}
PUBLIC_JOB_API_PAGE_SIZE = 20
PUBLIC_JOB_API_MAX_PAGES = 5
PUBLIC_JOB_API_CACHE_SECONDS = 300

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

_rss_cache: dict[str, Any] = {"created": 0, "jobs": []}
_public_job_api_cache: dict[str, Any] = {"created": 0, "jobs": []}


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
            "matched_query",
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
        city_value = job.get("city") or job.get("location") or job.get("jobLocation") or ""
        if isinstance(city_value, list):
            city_value = " ".join(str(part) for part in city_value)
        city_text = str(city_value).strip().lower()
        is_bengaluru = bool(re.search(
            r"\b(bangalore|bengaluru)\b|\b560\d{3}\b|"
            r"koramangala|dooravaninagar|electronic city|hebbal|sarjapur",
            city_text,
            re.I,
        ))
        work_type_text = str(
            job.get("type") or job.get("employmentType") or ""
        ).strip().lower()
        is_remote = bool(re.search(
            r"\b(remote|work from home|work-from-home|wfh)\b",
            city_text + " " + work_type_text,
            re.I,
        ))
        if not (is_bengaluru or is_remote):
            continue

        job_id = str(job.get("id", "") or job.get("jobId", "") or "").strip()
        if not job_id or job_id in seen:
            continue
        seen.add(job_id)

        raw_skills = job.get("skills") or job.get("requiredSkills") or ""
        if isinstance(raw_skills, list):
            raw_skills = ", ".join(str(skill) for skill in raw_skills)

        raw_description = (
            job.get("summary")
            or job.get("description")
            or job.get("jobDescription")
            or job.get("details")
            or ""
        )
        if isinstance(raw_description, list):
            raw_description = " ".join(str(part) for part in raw_description)
        description = re.sub(r"(?s)<[^>]+>", " ", str(raw_description))
        description = re.sub(r"\s+", " ", description).strip()[:3500]

        title = str(job.get("title") or job.get("jobTitle") or "Untitled opportunity").strip()
        company = str(job.get("company") or job.get("companyName") or "Company not listed").strip()
        location = "Remote (India)" if is_remote and not is_bengaluru else "Bengaluru"

        normalized.append({
            "id": job_id,
            "title": title,
            "company": company,
            "location": location,
            "category": classify_job({
                **job,
                "title": title,
                "summary": description,
                "description": description,
            }),
            "employment_type": job.get("type") or job.get("employmentType") or "",
            "skills": str(raw_skills),
            "description": description,
            "posted_date": (
                job.get("posted")
                or job.get("postedDate")
                or job.get("datePosted")
            ),
            "experience_years": job.get("experienceYears") or job.get("experience"),
            "salary_lakhs_per_year": (
                job.get("salaryLakhsPerYear")
                or job.get("salary_lpa")
            ),
            "government": bool(job.get("government", False)),
            "application_url": clean_job_url(
                job.get("url") or job.get("applicationUrl") or job.get("applyUrl")
            ),
            "source": "Youth4work",
            "matched_query": str(job.get("matched_query") or ""),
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

async def external_text(
    url: str,
    headers: dict | None = None,
) -> str:
    import js
    from js import Object
    from pyodide.ffi import to_js

    request_headers = {
        "Accept": "application/rss+xml, application/xml, text/xml",
        **(headers or {}),
    }
    js_headers = to_js(
        request_headers,
        dict_converter=Object.fromEntries,
    )
    response = await asyncio.wait_for(
        js.fetch(
            url,
            method="GET",
            headers=js_headers,
            redirect="follow",
            signal=js.AbortSignal.timeout(5500),
        ),
        timeout=6,
    )
    body = await asyncio.wait_for(response.text(), timeout=3)
    if not response.ok:
        raise RuntimeError(
            f"RSS source returned HTTP {response.status}: {body[:250]}"
        )
    return body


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

    fetch_options["signal"] = js.AbortSignal.timeout(5500)
    response = await asyncio.wait_for(
        js.fetch(url, **fetch_options),
        timeout=6,
    )

    body = await asyncio.wait_for(response.text(), timeout=3)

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


async def collect_public_job_api_catalog(
    force_refresh: bool = False,
) -> list[dict[str, Any]]:
    """Load live Bengaluru jobs from two documented, no-key job APIs.

    Both APIs publish a read-only REST endpoint for open jobs. Fetch five
    pages from each source concurrently, then cache the normalized catalogue
    briefly so a search click does not trigger another full crawl.
    """
    now = time.time()
    cached_jobs = list(_public_job_api_cache.get("jobs", []))
    cache_age = now - float(_public_job_api_cache.get("created", 0))

    if (
        cached_jobs
        and not force_refresh
        and cache_age < PUBLIC_JOB_API_CACHE_SECONDS
    ):
        return cached_jobs

    async def read_page(
        source: str,
        base_url: str,
        page: int,
    ) -> tuple[str, list[dict[str, Any]]]:
        params = urlencode({
            "city": "Bengaluru",
            "page": page,
            "per_page": PUBLIC_JOB_API_PAGE_SIZE,
        })
        payload = await external_json(f"{base_url}?{params}")
        rows = payload.get("results", [])
        if not isinstance(rows, list):
            return source, []
        return source, [
            row for row in rows
            if isinstance(row, dict)
        ]

    tasks = [
        read_page(source, base_url, page)
        for source, base_url in PUBLIC_JOB_API_SOURCES.items()
        for page in range(1, PUBLIC_JOB_API_MAX_PAGES + 1)
    ]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    normalized: dict[str, dict[str, Any]] = {}
    for result in results:
        if isinstance(result, Exception):
            print(
                "CareerAI public job API page failed: "
                f"{str(result)[:180]}"
            )
            continue

        source, rows = result
        for raw in rows:
            location_data = raw.get("location") or {}
            if not isinstance(location_data, dict):
                location_data = {}

            city = str(location_data.get("city") or "")
            state = str(location_data.get("state") or "")
            country = str(location_data.get("country") or "")
            remote = bool(
                location_data.get("remote")
                or raw.get("work_mode") == "remote"
            )

            is_bengaluru = bool(re.search(
                r"\b(bengaluru|bangalore)\b",
                f"{city} {state}",
                re.I,
            ))
            is_india = not country or country.strip().lower() in {
                "india", "in",
            }
            if not is_india or not (is_bengaluru or remote):
                continue

            valid_through = str(raw.get("valid_through") or "").strip()
            if valid_through:
                try:
                    if date.fromisoformat(valid_through[:10]) < date.today():
                        continue
                except ValueError:
                    pass

            job_id = str(raw.get("id") or "").strip()
            if not job_id:
                continue

            title = str(raw.get("title") or "Untitled opportunity").strip()
            summary = str(
                raw.get("summary")
                or raw.get("description")
                or ""
            ).strip()
            if isinstance(raw.get("skills"), list):
                skills = ", ".join(
                    str(value) for value in raw.get("skills", [])
                )
            else:
                skills = str(raw.get("skills") or "")

            hiring = raw.get("hiring") or {}
            if not isinstance(hiring, dict):
                hiring = {}
            hiring_type = str(hiring.get("type") or "").lower()
            if hiring_type == "agency":
                company = str(
                    hiring.get("display")
                    or f"{source} (recruiting for a confidential client)"
                )
            else:
                company = str(
                    hiring.get("employer")
                    or hiring.get("name")
                    or source
                )

            exp = raw.get("experience") or {}
            if not isinstance(exp, dict):
                exp = {}
            exp_years = exp.get("min_years")
            posted = raw.get("posted_date")

            location_label = (
                "Remote (India)"
                if remote and not is_bengaluru
                else ", ".join(
                    part for part in (city, state) if part
                ) or "Bengaluru, India"
            )
            item = {
                "id": f"{source.lower()}-{job_id}",
                "title": title,
                "company": company,
                "location": location_label,
                "category": classify_job({
                    "title": title,
                    "type": raw.get("job_type", ""),
                    "summary": summary,
                    "description": summary,
                }),
                "employment_type": str(raw.get("job_type") or ""),
                "skills": skills,
                "description": summary[:3500],
                "posted_date": str(posted) if posted else None,
                "experience_years": exp_years,
                "salary_lakhs_per_year": None,
                "government": False,
                "application_url": clean_job_url(
                    raw.get("apply_url") or raw.get("url")
                ),
                "source": f"{source} Jobs API",
                "matched_query": "",
                "availability_status": "source-reported-open",
                "last_checked": datetime.now(
                    timezone.utc
                ).isoformat(),
            }
            normalized[item["id"]] = item

    jobs = list(normalized.values())
    if jobs:
        _public_job_api_cache.update({
            "created": now,
            "jobs": jobs,
        })
        return jobs

    # A transient provider failure must not erase a previous useful catalogue.
    if cached_jobs and cache_age < 86400:
        return cached_jobs
    return []


_public_job_api_query_cache: dict[str, Any] = {}


def _normalize_public_api_job(source: str, raw: dict[str, Any]) -> dict[str, Any] | None:
    location_data = raw.get("location") or {}
    if not isinstance(location_data, dict):
        location_data = {}

    city = str(location_data.get("city") or "")
    state = str(location_data.get("state") or "")
    country = str(location_data.get("country") or "")
    remote = bool(
        location_data.get("remote")
        or str(raw.get("work_mode") or "").lower() == "remote"
    )
    is_bengaluru = bool(re.search(
        r"\\b(bengaluru|bangalore)\\b",
        f"{city} {state}",
        re.I,
    ))
    is_india = not country or country.strip().lower() in {"india", "in"}
    if not is_india or not (is_bengaluru or remote):
        return None

    valid_through = str(raw.get("valid_through") or "").strip()
    if valid_through:
        try:
            if date.fromisoformat(valid_through[:10]) < date.today():
                return None
        except ValueError:
            pass

    job_id = str(raw.get("id") or "").strip()
    title = str(raw.get("title") or "").strip()
    if not job_id or not title:
        return None

    summary = str(raw.get("summary") or raw.get("description") or "").strip()
    raw_skills = raw.get("skills") or ""
    skills = ", ".join(str(value) for value in raw_skills) if isinstance(raw_skills, list) else str(raw_skills)

    hiring = raw.get("hiring") or {}
    if not isinstance(hiring, dict):
        hiring = {}
    if str(hiring.get("type") or "").lower() == "agency":
        company = str(hiring.get("display") or f"{source} (recruiting for a confidential client)")
    else:
        company = str(hiring.get("employer") or hiring.get("name") or source)

    experience = raw.get("experience") or {}
    if not isinstance(experience, dict):
        experience = {}
    salary = raw.get("salary") or {}
    if not isinstance(salary, dict):
        salary = {}
    salary_lpa = None
    try:
        if str(salary.get("period") or "").lower() == "monthly":
            low = float(salary.get("min") or 0)
            high = float(salary.get("max") or low)
            monthly = (low + high) / 2 if high else low
            if monthly > 0:
                salary_lpa = round(monthly * 12 / 100000, 2)
    except (TypeError, ValueError):
        pass

    raw_type = str(raw.get("job_type") or "").strip()
    job_text = f"{title} {summary} {raw_type}"
    if re.search(r"\\b(walk[\\s-]?in|walk[\\s-]?interview)\\b", job_text, re.I):
        job_category = "walk-in"
    elif raw_type.lower() == "internship" or re.search(r"\\b(internship|intern)\\b", job_text, re.I):
        job_category = "internship"
    else:
        job_category = "job"

    location = (
        "Remote (India)"
        if remote and not is_bengaluru
        else ", ".join(part for part in (city, state) if part) or "Bengaluru, India"
    )
    return {
        "id": f"{source.lower()}-{job_id}",
        "title": title,
        "company": company,
        "location": location,
        "category": job_category,
        "employment_type": raw_type,
        "skills": skills,
        "description": summary[:3500],
        "posted_date": str(raw.get("posted_date")) if raw.get("posted_date") else None,
        "experience_years": experience.get("min_years"),
        "salary_lakhs_per_year": salary_lpa,
        "government": False,
        "application_url": clean_job_url(raw.get("apply_url") or raw.get("url")),
        "source": f"{source} Jobs API",
        "matched_query": "",
        "availability_status": "source-reported-open",
        "last_checked": datetime.now(timezone.utc).isoformat(),
    }


async def collect_public_job_api_search(
    search_terms: list[str],
    job_type: str | None = None,
) -> list[dict[str, Any]]:
    """Query both public, no-key job APIs for the selected Bengaluru category."""
    terms = list(dict.fromkeys(term.strip() for term in search_terms if term.strip()))[:3]
    if not terms:
        terms = [""]
    cache_key = "|".join(terms) + "::" + str(job_type or "")
    now = time.time()
    cached = _public_job_api_query_cache.get(cache_key)
    if cached and now - float(cached.get("created", 0)) < 180:
        return list(cached.get("jobs", []))

    async def read_query(source: str, base_url: str, term: str):
        params = {
            "city": "Bengaluru",
            "page": 1,
            "per_page": 20,
        }
        if term:
            params["q"] = term
        if job_type:
            params["job_type"] = job_type
        payload = await external_json(f"{base_url}?{urlencode(params)}")
        rows = payload.get("results", [])
        if not isinstance(rows, list):
            return source, []
        return source, [row for row in rows if isinstance(row, dict)]

    tasks = [
        read_query(source, base_url, term)
        for source, base_url in PUBLIC_JOB_API_SOURCES.items()
        for term in terms
    ]
    responses = await asyncio.gather(*tasks, return_exceptions=True)
    merged: dict[str, dict[str, Any]] = {}
    for response in responses:
        if isinstance(response, Exception):
            print(f"CareerAI targeted job API request failed: {str(response)[:200]}")
            continue
        source, rows = response
        for raw in rows:
            item = _normalize_public_api_job(source, raw)
            if item:
                merged[item["id"]] = item

    jobs = list(merged.values())
    _public_job_api_query_cache[cache_key] = {"created": now, "jobs": jobs}
    return jobs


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
            if not isinstance(job, dict):
                continue

            job_id = str(
                job.get("id", "") or ""
            ).strip()

            if job_id and job_id not in seen_ids:
                seen_ids.add(job_id)
                # Preserve the source query so categories such as walk-in
                # can be identified even when the public result omits the
                # summary field which originally matched that query.
                enriched = dict(job)
                enriched["matched_query"] = query.strip()
                all_jobs.append(enriched)

        if not data.get("hasMore", False) or not results:
            break

    return all_jobs


async def collect_google_news_rss(
    search: str = "",
    category: str = "",
) -> list[dict[str, Any]]:
    """Fetch Bengaluru job announcements from Google News RSS.

    Cache by search/category so an empty query cannot mask a targeted query.
    Empty responses are never cached.
    """
    now = time.time()
    clean_search = re.sub(
        r"[^a-zA-Z0-9\s-]",
        " ",
        search,
    )
    clean_search = " ".join(clean_search.split())[:70]
    cache_key = f"{category or 'all'}:{clean_search.lower()}"
    cache_entries = _rss_cache.setdefault("entries", {})
    cached_entry = cache_entries.get(cache_key, {})
    cached_jobs = list(cached_entry.get("jobs", []))
    cache_age = now - float(cached_entry.get("created", 0))
    cached_empty = bool(cached_entry.get("empty", False))

    if cached_jobs and cache_age < CACHE_TTL_SECONDS:
        return cached_jobs
    if cached_empty and cache_age < 45:
        return []

    if category == "walk-in":
        queries = [
            (feed_type, query)
            for feed_type, query in GOOGLE_NEWS_RSS_QUERIES
            if feed_type == "walk-in"
        ]
        queries.extend([
            ("walk-in", 'Bangalore "walk-in" drive recruitment when:7d'),
            ("walk-in", 'Bengaluru "walk in" interview jobs when:7d'),
        ])
    elif clean_search:
        feed_type = "internship" if category == "internship" else "job"
        variants = job_search_variants(clean_search)
        # Keep the exact phrase plus one high-value synonym; do not issue
        # dozens of network requests for one search-box click.
        terms = list(dict.fromkeys([clean_search, *variants[1:2]]))
        queries = []
        for term in terms:
            queries.extend([
                (feed_type, f'"{term}" Bengaluru jobs hiring when:14d'),
                (feed_type, f'"{term}" Bangalore vacancies recruitment when:14d'),
            ])
    else:
        queries = list(GOOGLE_NEWS_RSS_QUERIES)

    unique_queries: dict[str, str] = {}
    for feed_type, query in queries:
        unique_queries.setdefault(query, feed_type)

    base_query_set = {
        query for _, query in GOOGLE_NEWS_RSS_QUERIES
    }
    targeted_terms = [
        re.sub(r"[^a-z0-9]+", " ", term.lower()).strip()
        for term in job_search_variants(clean_search)
    ] if clean_search else []

    async def read_feed(
        feed_type: str,
        query: str,
    ) -> list[dict[str, Any]]:
        is_targeted = bool(clean_search and query not in base_query_set)
        params = urlencode({
            "q": query,
            "hl": "en-IN",
            "gl": "IN",
            "ceid": "IN:en",
        })
        try:
            xml_body = await external_text(
                f"{GOOGLE_NEWS_RSS_BASE}?{params}",
                {"User-Agent": "CareerAI RSS reader"},
            )
            root = ET.fromstring(xml_body)
            feed_jobs: dict[str, dict[str, Any]] = {}

            for entry in root.findall(".//item"):
                title = entry.findtext("title") or ""
                description = re.sub(
                    r"(?s)<[^>]+>",
                    " ",
                    entry.findtext("description") or "",
                )
                description = re.sub(r"\s+", " ", description).strip()
                combined = f"{title} {description}"
                link = (entry.findtext("link") or "").strip()
                if not link:
                    continue

                normalized_combined = re.sub(
                    r"[^a-z0-9]+", " ", combined.lower()
                ).strip()
                is_targeted_match = bool(
                    targeted_terms
                    and any(
                        term and (
                            term in normalized_combined
                            or all(
                                token in normalized_combined.split()
                                for token in term.split()
                            )
                        )
                        for term in targeted_terms
                    )
                )

                is_walkin = bool(re.search(
                    r"\bwalk[ -]?in\b|\bwalkin\b",
                    combined,
                    re.I,
                ))
                is_internship = bool(re.search(
                    r"\b(internship|intern|trainee)\b",
                    combined,
                    re.I,
                ))

                if feed_type == "walk-in" and not is_walkin:
                    continue
                if feed_type == "internship" and not is_internship:
                    continue
                if feed_type == "job":
                    if is_targeted and not is_targeted_match:
                        continue
                    if not is_targeted and not re.search(
                        r"\b(job|jobs|hiring|vacanc(?:y|ies)|recruitment|opening|career)\b",
                        combined,
                        re.I,
                    ):
                        continue

                local_text = combined.lower()
                has_bengaluru_location = bool(re.search(
                    r"\b(bengaluru|bangalore)\b|\b560\d{3}\b|"
                    r"koramangala|dooravaninagar|electronic city|"
                    r"malleswaram|hebbal|kengeri|sarjapur",
                    local_text,
                    re.I,
                ))
                known_bengaluru_employer = bool(re.search(
                    r"indian institute of astrophysics|iia design and analysis engineer|"
                    r"\biti limited\b.*\b(apprentice|walk)",
                    combined,
                    re.I,
                ))
                cdef job_search_variants(keyword: str) -> list[str]:
    normalized = re.sub(r"[^a-z0-9]+", " ", keyword.lower()).strip()
    compact = normalized.replace(" ", "")
    variants = [keyword.strip()]

    if compact in {"nonvoice", "nonvoicejobs"} or "non voice" in normalized:
        variants.extend(["non voice", "email support", "chat support"])
    elif "chat" in normalized:
        variants.extend(["chat support", "chat process", "live chat"])
    elif "email" in normalized:
        variants.extend(["email support", "email process", "non voice"])
    elif "kyc" in compact or "know your customer" in normalized:
        variants.extend(["KYC", "AML", "customer due diligence"])
    elif "customer" in normalized and ("support" in normalized or "service" in normalized):
        variants.extend(["customer support", "customer service", "support associate"])
    elif "back office" in normalized or "backoffice" in compact:
        variants.extend(["back office", "back-office executive", "back office operations"])
    elif "process associate" in normalized:
        variants.extend(["process associate", "process executive", "transaction processing"])
    elif "data entry" in normalized:
        variants.extend(["data entry", "data entry operator", "data operator"])
    elif normalized == "bpo":
        variants.extend(["BPO", "business process outsourcing", "process associate"])
    elif "data analyst" in normalized or "data analytics" in normalized:
        variants.extend(["data analyst", "data analytics", "BI analyst"])
    elif "work from home" in normalized or normalized in {"remote", "wfh"}:
        variants.extend(["work from home", "remote", "WFH"])
    elif "software" in normalized and ("developer" in normalized or "engineer" in normalized):
        variants.extend(["software developer", "software engineer", "application developer"])
    elif "operation" in normalized:
        variants.extend(["operations", "operations associate", "operations executive"])
    elif "finance" in normalized:
        variants.extend(["finance", "financial analyst", "accounts executive"])
    elif "sales" in normalized:
        variants.extend(["sales", "sales executive", "business development"])
    elif normalized == "hr" or "human resource" in normalized:
        variants.extend(["HR", "human resources", "talent acquisition"])

    result = []
    seen = set()
    for value in variants:
        key = re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()
        if key and key not in seen:
            seen.add(key)
            result.append(value)
    return result


def _job_intent_matches(job: dict[str, Any], keyword: str) -> bool:
    query = re.sub(r"[^a-z0-9]+", " ", keyword.lower()).strip()
    text = " ".join(str(job.get(field, "") or "") for field in (
        "title", "skills", "description", "employment_type", "category",
    )).lower()
    text = re.sub(r"[^a-z0-9]+", " ", text)
    title = re.sub(r"[^a-z0-9]+", " ", str(job.get("title", "")).lower())

    def has(*phrases: str) -> bool:
        return any(re.sub(r"[^a-z0-9]+", " ", phrase.lower()) in text for phrase in phrases)

    if query in {"non voice", "nonvoice", "non voice jobs"}:
        voice_only = has("voice process", "telecalling", "call center", "call centre", "inbound calls", "outbound calls")
        return has("non voice", "email support", "chat support", "chat process", "live chat") and not voice_only
    if query in {"chat support", "chat process", "live chat"}:
        return has("chat support", "chat process", "live chat", "online chat", "customer chat")
    if query in {"email support", "email process", "email"}:
        return has("email support", "email process", "email customer service", "email and chat")
    if query in {"kyc", "kyc analyst", "aml", "customer due diligence"}:
        return has("kyc", "know your customer", "anti money laundering", "aml", "customer due diligence", "due diligence")
    if query in {"customer support", "customer service", "support associate"}:
        return has("customer support", "customer service", "support associate", "customer experience", "client support")
    if query in {"back office", "back office operations", "back office executive"}:
        return has("back office", "back-office")
    if query in {"process associate", "process executive", "transaction processing"}:
        return has("process associate", "process executive", "transaction processing")
    if query in {"data entry", "data entry operator", "data operator"}:
        return has("data entry", "data-entry", "data operator")
    if query in {"bpo", "business process outsourcing"}:
        return has("bpo", "business process outsourcing", "process associate", "voice process", "non voice process")
    if query in {"data analyst", "data analytics", "bi analyst"}:
        return has("data analyst", "data analytics analyst", "business intelligence analyst", "bi analyst")
    if query in {"work from home", "remote", "wfh"}:
        return "remote" in str(job.get("location", "")).lower() or has("work from home", "work-from-home", "remote", "wfh")
    if query in {"software developer", "software engineer", "application developer"}:
        return has("software developer", "software engineer", "application developer", "web developer", "frontend developer", "front end developer", "backend developer", "back end developer", "full stack developer", "python developer", "java developer", "mobile app developer", "programmer")
    if query in {"operations", "operations associate", "operations executive"}:
        return has("operations", "operations associate", "operations executive", "business operations")
    if query in {"finance", "financial analyst", "accounts executive"}:
        return has("finance", "financial analyst", "accounts executive", "accountant", "accounts payable", "accounts receivable", "reconciliation")
    if query in {"sales", "sales executive", "business development"}:
        return has("sales", "business development", "account executive")
    if query in {"hr", "human resources", "talent acquisition"}:
        return has("human resources", "hr executive", "hr operations", "recruiter", "talent acquisition", "recruitment")
    if query in {"walk in", "walk in interview", "walk in drive"}:
        return has("walk in", "walk in interview", "walk in drive")
    if query in text or query in title:
        return True
    return False


def job_matches_search(job: dict[str, Any], variants: list[str]) -> bool:
    original = variants[0] if variants else ""
    normalized_original = re.sub(r"[^a-z0-9]+", " ", original.lower()).strip()
    known_intents = {
        "non voice", "nonvoice", "chat support", "email support", "kyc",
        "customer support", "customer service", "back office", "process associate",
        "data entry", "bpo", "data analyst", "work from home", "remote", "wfh",
        "software developer", "software engineer", "operations", "finance",
        "sales", "hr", "walk in", "walk in interview",
    }
    if normalized_original in known_intents:
        if normalized_original in {"nonvoice"}:
            normalized_original = "non voice"
        return _job_intent_matches(job, normalized_original)

    matched_query = str(job.get("matched_query", "") or "").strip().lower()
    if str(job.get("source", "")).lower() == "youth4work" and matched_query:
        normalized_query = re.sub(r"[^a-z0-9]+", " ", matched_query).strip()
        normalized_variants = {
            re.sub(r"[^a-z0-9]+", " ", item.lower()).strip()
            for item in variants
        }
        if normalized_query in normalized_variants:
            return True

    text = " ".join(str(job.get(field, "") or "") for field in (
        "title", "company", "location", "skills", "description", "source", "employment_type",
    )).lower()
    normalized_text = re.sub(r"[^a-z0-9]+", " ", text)
    words = normalized_original.split()
    return bool(normalized_original and all(word in normalized_text.split() for word in words))
y": True,
    }
    return []

async def get_all_listings(
    force_refresh: bool = False,
) -> list[dict[str, Any]]:
    now = time.time()

    public_task = collect_public_job_api_catalog(
        force_refresh=force_refresh,
    )

    cache_is_valid = (
        not force_refresh
        and now - float(_jobs_cache.get("created", 0))
        < CACHE_TTL_SECONDS
    )

    if cache_is_valid:
        cached = []
        for job_type in JOB_TYPES:
            cached.extend(_jobs_cache.get(job_type, []))
        public_jobs = await public_task
        rss_jobs = await collect_google_news_rss()
        merged = {
            item["id"]: item
            for item in [*cached, *public_jobs, *rss_jobs]
        }
        if merged:
            return list(merged.values())

    # Public job-board APIs and the existing feeds run concurrently.
    tasks = [
        collect_jobs(job_type, max_pages=1)
        for job_type in JOB_TYPES
    ]
    tasks.extend([
        collect_google_news_rss(),
        public_task,
    ])

    results = await asyncio.gather(*tasks, return_exceptions=True)

    collected: dict[str, list[dict[str, Any]]] = {}
    for job_type, raw in zip(JOB_TYPES, results[:len(JOB_TYPES)]):
        collected[job_type] = (
            normalize_jobs(raw)
            if isinstance(raw, list)
            else []
        )

    _jobs_cache.update({
        "created": now,
        **collected,
    })

    merged: dict[str, dict[str, Any]] = {}
    for job_type in JOB_TYPES:
        for item in collected[job_type]:
            merged[item["id"]] = item

    rss_result = results[len(JOB_TYPES)]
    if isinstance(rss_result, list):
        for item in rss_result:
            merged[item["id"]] = item

    public_result = results[len(JOB_TYPES) + 1]
    if isinstance(public_result, list):
        for item in public_result:
            merged[item["id"]] = item

    if merged:
        return list(merged.values())

    cached = []
    for job_type in JOB_TYPES:
        cached.extend(_jobs_cache.get(job_type, []))
    cached.extend(_rss_cache.get("jobs", []))
    cached.extend(_public_job_api_cache.get("jobs", []))
    if cached:
        return cached

    raise HTTPException(
        status_code=502,
        detail="Job sources did not return data. Please retry shortly.",
    )


# ---------------------------------------------------------
# JOB SEARCH
# ---------------------------------------------------------

def job_search_variants(keyword: str) -> list[str]:
    normalized = re.sub(r"[^a-z0-9]+", " ", keyword.lower()).strip()
    compact = normalized.replace(" ", "")
    variants = [keyword.strip()]

    if "nonvoice" in compact:
        variants.extend([
            "non voice",
            "non-voice",
            "nonvoice",
            "chat support",
            "email support",
            "back office",
        ])
    elif "chat" in compact:
        variants.extend([
            "chat support",
            "chat process",
            "live chat",
            "customer chat",
        ])
    elif "kyc" in compact or "know your customer" in normalized:
        variants.extend([
            "KYC",
            "know your customer",
            "customer verification",
        ])
    elif (
        "wfh" in compact
        or "remote" in compact
        or "workfromhome" in compact
        or normalized in {"working job", "work job", "work from home"}
    ):
        variants.extend([
            "work from home",
            "work-from-home",
            "remote",
            "WFH",
        ])
    elif "email" in compact and "support" in compact:
        variants.extend([
            "email support",
            "non voice",
            "non-voice",
        ])
    elif "backoffice" in compact:
        variants.extend([
            "back office",
            "non voice",
            "non-voice",
        ])

    output = []
    seen = set()
    for item in variants:
        value = item.strip()
        key = re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()
        if key and key not in seen:
            seen.add(key)
            output.append(value)
    return output


def job_matches_search(job: dict[str, Any], variants: list[str]) -> bool:
    # Trust a Youth4work result only when it came from a targeted query in the
    # current search. Broad cached listings are checked against visible fields.
    matched_query = str(job.get("matched_query", "") or "").strip().lower()
    if str(job.get("source", "")).lower() == "youth4work" and matched_query:
        normalized_query = re.sub(r"[^a-z0-9]+", " ", matched_query).strip()
        normalized_variants = {
            re.sub(r"[^a-z0-9]+", " ", item.lower()).strip()
            for item in variants
        }
        if normalized_query in normalized_variants:
            return True

    fields = (
        "title",
        "company",
        "location",
        "skills",
        "description",
        "source",
        "employment_type",
    )
    text = " ".join(str(job.get(field, "") or "") for field in fields).lower()
    normalized_text = re.sub(r"[^a-z0-9]+", " ", text)
    padded_text = f" {normalized_text} "

    for variant in variants:
        normalized_variant = re.sub(
            r"[^a-z0-9]+", " ", variant.lower()
        ).strip()
        if not normalized_variant:
            continue
        if f" {normalized_variant} " in padded_text:
            return True
        words = normalized_variant.split()
        if words and all(word in padded_text.split() for word in words):
            return True
    return False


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
        variants = job_search_variants(keyword)
        search_terms = variants[:3]
        source_types = (
            ["internship"]
            if category == "internship"
            else None
        )

        youth_searches = [
            (job_type, term)
            for job_type in (
                ["internship"] if category == "internship"
                else ["full-time", "part-time", "work-from-home"]
            )
            for term in search_terms[:2]
        ]
        youth_task = asyncio.gather(*(
            collect_jobs(job_type, max_pages=1, query=term)
            for job_type, term in youth_searches
        ), return_exceptions=True)
        rss_task = collect_google_news_rss(search=keyword, category=category)
        public_task = collect_public_job_api_search(
            search_terms,
            job_type="internship" if category == "internship" else None,
        )
        youth_batches, rss_result, public_result = await asyncio.gather(
            youth_task,
            rss_task,
            public_task,
            return_exceptions=True,
        )

        raw_matches = [
            item
            for batch in (youth_batches if isinstance(youth_batches, list) else [])
            if isinstance(batch, list)
            for item in batch
        ]
        listings = normalize_jobs(raw_matches)
        if isinstance(rss_result, list):
            listings.extend(rss_result)
        if isinstance(public_result, list):
            listings.extend(public_result)

        # Preserve a useful cache fallback, but never let it override fresh matches.
        if not listings:
            cached_jobs = []
            for job_type in JOB_TYPES:
                cached_jobs.extend(_jobs_cache.get(job_type, []))
            cached_jobs.extend(_rss_cache.get("jobs", []))
            cached_jobs.extend(_public_job_api_cache.get("jobs", []))
            listings.extend(
                item for item in cached_jobs
                if job_matches_search(item, variants)
            )

    elif category == "walk-in":
        searches = [
            (job_type, "walk-in")
            for job_type in (
                "full-time",
                "part-time",
                "work-from-home",
            )
        ]
        youth_task = asyncio.gather(*(
            collect_jobs(job_type, max_pages=1, query=term)
            for job_type, term in searches
        ), return_exceptions=True)
        rss_task = collect_google_news_rss(category="walk-in")
        youth_batches, rss_result = await asyncio.gather(
            youth_task,
            rss_task,
            return_exceptions=True,
        )

        raw_matches = [
            item
            for batch in (youth_batches if isinstance(youth_batches, list) else [])
            if isinstance(batch, list)
            for item in batch
        ]
        listings = normalize_jobs(raw_matches)
        if isinstance(rss_result, list):
            listings.extend(rss_result)

    else:
        listings = await get_all_listings()

    if keyword:
        variants = job_search_variants(keyword)
        listings = [
            item for item in listings
            if job_matches_search(item, variants)
        ]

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
    results = listings[start:start + page_size]

    message = ""
    if category == "walk-in" and total == 0:
        message = (
            "No Bengaluru walk-in announcements were returned by "
            "Youth4work or Google News RSS in the current search window."
        )
    elif keyword and total == 0:
        message = (
            f"No Bengaluru listings matched '{keyword}' in the connected sources. "
            "Try Non-voice, Chat support, KYC, or Work from home."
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


@app.post("/api/jobs/match")
async def jobs_match(payload: MatchRequest):
    listings = await get_all_listings()

    results = match_resume_to_jobs(
        payload.skills,
        listings,
        payload.limit,
    )

    return {
        "location": "Bengaluru",
        "total_matches": len(results),
        "results": results,
    }


# ---------------------------------------------------------
# RESUME TEXT EXTRACTION
# ---------------------------------------------------------

def extract_docx_text(content: bytes) -> str:
    with zipfile.ZipFile(
        BytesIO(content)
    ) as archive:
        xml_data = archive.read(
            "word/document.xml"
        )

    root = ET.fromstring(xml_data)

    ns = {
        "w": (
            "http://schemas.openxmlformats.org/"
            "wordprocessingml/2006/main"
        )
    }

    paragraphs = []

    for paragraph in root.findall(".//w:p", ns):
        paragraph_text = "".join(
            node.text or ""
            for node in paragraph.findall(
                ".//w:t",
                ns,
            )
        )

        if paragraph_text.strip():
            paragraphs.append(paragraph_text)

    return "\n".join(paragraphs)


def extract_resume_text(
    filename: str,
    content: bytes,
) -> str:
    lower = filename.lower()

    if lower.endswith(".pdf"):
        reader = PdfReader(BytesIO(content))

        return "\n".join(
            page.extract_text() or ""
            for page in reader.pages
        )

    if lower.endswith(".docx"):
        return extract_docx_text(content)

    raise HTTPException(
        status_code=415,
        detail="Only PDF and DOCX resumes are supported",
    )


async def process_resume(
    file: UploadFile,
) -> tuple[str, str, dict[str, list[str]]]:
    filename = file.filename or "resume"

    try:
        content = await file.read()
    finally:
        await file.close()

    if not content:
        raise HTTPException(
            status_code=400,
            detail="The selected resume is empty",
        )

    if len(content) > MAX_RESUME_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Resume exceeds the 5 MB limit",
        )

    try:
        resume_text = extract_resume_text(
            filename,
            content,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail=(
                "Could not read this resume: "
                f"{str(exc)[:200]}"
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
            detail="OPENROUTER_API_KEY is not available in the Cloudflare Worker.",
        )

    messages = payload.get("messages")
    if not messages and isinstance(payload.get("message"), str):
        messages = [{"role": "user", "content": payload["message"]}]
    if not isinstance(messages, list) or not messages:
        raise HTTPException(status_code=400, detail="Send a non-empty messages array.")

    cleaned = []
    for item in messages[-24:]:
        if not isinstance(item, dict) or item.get("role") not in {"user", "assistant"}:
            continue
        content = str(item.get("content", ""))[:6000].strip()
        if content:
            cleaned.append({"role": item["role"], "content": content})
    if not cleaned or not any(item["role"] == "user" for item in cleaned):
        raise HTTPException(status_code=400, detail="Send at least one valid user message.")

    system_prompt = """
You are CareerAI, a helpful and experienced career coach for job seekers in India.
Speak naturally and answer the exact question first. Do not repeat the question.
Use clear, specific advice that a job seeker can act on immediately.
Prioritize Bengaluru and remote-in-India roles when relevant.
For resumes, give concrete improvements and examples instead of generic praise.
For interviews, give realistic sample answers and preparation steps.
For job searches, use only the opportunities available in CareerAI and never invent employers, vacancies, salaries, dates or venues.
Be honest when a detail is not confirmed.
Avoid canned openings such as "Certainly", "Here is a comprehensive overview", or "As an AI".
Use short plain-text paragraphs. Do not output Markdown markers, decorative headings, or repetitive disclaimers. Use numbered steps only when the user asks for steps.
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
                # openrouter/free routes only to currently available free models.
                "model": "openrouter/free",
                "max_tokens": 2048,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    *cleaned,
                ],
            },
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Free AI request failed: {str(exc)[:500]}",
        ) from exc

    choices = result.get("choices", []) if isinstance(result, dict) else []
    if not choices or not isinstance(choices[0], dict):
        raise HTTPException(
            status_code=502,
            detail="The free AI router returned no answer. Please retry shortly.",
        )

    choice = choices[0]
    message = choice.get("message") or {}
    answer = message.get("content")
    if isinstance(answer, list):
        answer = "\\n".join(
            part.get("text", "")
            for part in answer
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        )
    if not isinstance(answer, str) or not answer.strip():
        finish_reason = choice.get("finish_reason") or "not provided"
        raise HTTPException(
            status_code=502,
            detail=(
                "The free AI model returned an empty answer "
                f"(finish reason: {finish_reason}). No paid model is used."
            ),
        )

    return {
        "status": "success",
        "model": result.get("model") or "openrouter/free",
        "reply": answer.strip(),
    }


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
