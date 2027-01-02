import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileSearch,
  FileText,
  GraduationCap,
  LoaderCircle,
  MessageSquareText,
  Search,
  Sparkles,
  Target,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";

import {
  analyzeResume,
  chatWithCareerAI,
  getJobs,
  matchResume,
  type CareerJob,
  type ChatMessage,
  type JobCategory,
} from "./lib/api";

function cleanAssistantReply(reply: string): string {
  return reply
    .replace(/\r\n?/g, "\n")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .replace(/^(certainly|absolutely|of course)[,!\s]+/i, "");
}

type WorkspaceSection =
  | "Find Jobs"
  | "Internships"
  | "Walk-in Interviews"
  | "Resume Intelligence"
  | "Job Matching"
  | "AI Assistant";

type Props = {
  section: WorkspaceSection;
  initialSearch?: string;
  onHome: () => void;
  resumeFile?: File | null;
  resumeAnalysis?: Record<string, unknown> | null;
  resumeAnalysisFile?: File | null;
  resumeAnalysisLoading?: boolean;
  onResumeFileChange?: (file: File) => void;
  onResumeFileClear?: () => void;
};

type ResumeAnalysis = Record<string, unknown> & {
  filename?: string;
  characters_extracted?: number;
  total_skills?: number;
  skills_detected?: Record<string, string[]>;
  skills?: string[];
  matches?: Array<Record<string, unknown>>;
  total_matches?: number;
  matching_error?: string;
};

const PAGE_SIZE = 20;

const panelClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50";

const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";

type ExternalJobSearchLink = {
  label: string;
  href: string;
};

function buildExternalJobSearchLinks(
  section: WorkspaceSection,
  query: string,
): ExternalJobSearchLink[] {
  const searchTerm = query.trim() || (
    section === "Internships"
      ? "internship"
      : section === "Walk-in Interviews"
        ? "walk-in interview"
        : "jobs"
  );
  const encoded = encodeURIComponent(searchTerm);
  const slug = searchTerm.toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "jobs";

  const links: ExternalJobSearchLink[] = [
    {
      label: "Indeed",
      href: `https://in.indeed.com/jobs?q=${encoded}&l=Bengaluru%2C+Karnataka`,
    },
    {
      label: "Naukri",
      href: `https://www.naukri.com/${slug}-jobs-in-bangalore`,
    },
    {
      label: "Foundit",
      href: `https://www.foundit.in/search/${slug}-jobs-in-bengaluru-bangalore`,
    },
    {
      label: "Apna",
      href: `https://www.apna.co/jobs/jobs-in-bengaluru_bangalore?text=${encoded}`,
    },
    {
      label: "LinkedIn",
      href: `https://in.linkedin.com/jobs/search/?keywords=${encoded}&location=Bengaluru%2C%20Karnataka%2C%20India`,
    },
  ];

  if (section === "Internships") {
    links.push({
      label: "Internshala",
      href: "https://internshala.com/internships/internships-in-bangalore/",
    });
  }

  return links;
}


function getCategory(section: WorkspaceSection): JobCategory {
  if (section === "Internships") return "internship";
  if (section === "Walk-in Interviews") return "walk-in";
  return "job";
}

function Skills({
  value,
}: {
  value?: Record<string, string[]>;
}) {
  if (!value || Object.keys(value).length === 0) {
    return (
      <p className="mt-3 text-sm text-slate-500">
        No skills from CareerAI's current skill library were detected in
        the readable resume text.
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-3">
      {Object.entries(value).map(([category, skills]) => (
        <div key={category}>
          <h4 className="text-sm font-semibold text-slate-800">
            {category}
          </h4>
          <div className="mt-2 flex flex-wrap gap-2">
            {skills.map((skill) => (
              <span
                key={skill}
                className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900"
              >
                {skill}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function JobCard({ job }: { job: CareerJob }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">
            {job.title}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {job.company} · {job.location}
          </p>
        </div>

        <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
          Availability not independently verified
        </span>
      </div>

      {job.skills && (
        <p className="mt-3 text-sm text-slate-600">
          <strong>Skills:</strong> {job.skills}
        </p>
      )}
      {job.description && (
        <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">
          {job.description}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        {job.employment_type && <span>{job.employment_type}</span>}
        {job.experience_years != null && (
          <span>{job.experience_years} years experience</span>
        )}
        {job.salary_lakhs_per_year != null && (
          <span>₹{job.salary_lakhs_per_year} LPA</span>
        )}
        {job.posted_date && <span>Posted {job.posted_date}</span>}
        {job.government && <span>Government listing</span>}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span>Source: {job.source || "Youth4work"}</span>

        {job.application_url ? (
          <a
            className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline"
            href={job.application_url}
            target="_blank"
            rel="noreferrer"
          >
            View application <ExternalLink size={13} />
          </a>
        ) : (
          <span>Application link unavailable</span>
        )}
      </div>
    </article>
  );
}

export default function FeatureWorkspace({
  section,
  initialSearch = "",
  onHome,
  resumeFile = null,
  resumeAnalysis = null,
  resumeAnalysisFile = null,
  resumeAnalysisLoading = false,
  onResumeFileChange,
  onResumeFileClear,
}: Props) {
  const [query, setQuery] = useState(initialSearch);
  const [jobs, setJobs] = useState<CareerJob[]>([]);
  const [jobTotal, setJobTotal] = useState(0);
  const [jobMessage, setJobMessage] = useState("");
  const [jobError, setJobError] = useState("");
  const [jobsLoading, setJobsLoading] = useState(false);
  const [page, setPage] = useState(1);

  const [resume, setResume] = useState<ResumeAnalysis | null>(null);
  const [resumeName, setResumeName] = useState(resumeFile?.name || "");
  const [selectedResumeFile, setSelectedResumeFile] = useState<File | null>(null);
  const [analyzedResumeFile, setAnalyzedResumeFile] = useState<File | null>(null);
  const [matchedResumeFile, setMatchedResumeFile] = useState<File | null>(null);
  const [resumeError, setResumeError] = useState("");
  const [resumeLoading, setResumeLoading] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");

  const isOpportunityPage =
    section === "Find Jobs" ||
    section === "Internships";

  const totalPages = Math.max(
    1,
    Math.ceil(jobTotal / PAGE_SIZE),
  );

  const loadJobs = async (
    term = query,
    targetPage = 1,
    forceRefresh = false,
  ) => {
    setJobsLoading(true);
    setJobError("");
    setJobMessage("");
    setPage(targetPage);

    try {
      const response = await getJobs(
        getCategory(section),
        term,
        targetPage,
        PAGE_SIZE,
        forceRefresh,
      );

      setJobs(response.results || []);
      setJobTotal(response.total || 0);
      setJobMessage(response.message || "");
    } catch (error) {
      setJobs([]);
      setJobTotal(0);
      setJobError(
        error instanceof Error
          ? error.message
          : "Could not load opportunities.",
      );
    } finally {
      setJobsLoading(false);
    }
  };

  useEffect(() => {
    // Walk-in search is a dedicated category, not a normal keyword search.
    // Do not let a previous Overview search hide valid walk-in announcements.
    const initialTerm = section === "Walk-in Interviews" ? "" : initialSearch;
    setQuery(initialTerm);
    setPage(1);

    if (
      section === "Find Jobs" ||
      section === "Internships" ||
      section === "Walk-in Interviews"
    ) {
      void loadJobs(initialTerm, 1);
    }

    // Load when section or incoming overview search changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, initialSearch]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void loadJobs(query, 1);
  };

  const clearSearch = () => {
    setQuery("");
    void loadJobs("", 1);
  };

  const clearResume = () => {
    setResume(null);
    setResumeName("");
    setSelectedResumeFile(null);
    setAnalyzedResumeFile(null);
    setMatchedResumeFile(null);
    onResumeFileClear?.();
    setResumeError("");
  };

  const handleResume = async (file?: File) => {
    if (!file) return;

    setSelectedResumeFile(file);
    onResumeFileChange?.(file);
    setResumeName(file.name);
    if (section === "Job Matching") {
      setMatchedResumeFile(file);
    } else {
      setAnalyzedResumeFile(file);
    }
    setResumeLoading(true);
    setResumeError("");
    setResume(null);

    try {
      const result =
        section === "Job Matching"
          ? await matchResume(file)
          : await analyzeResume(file);

      setResume(result as ResumeAnalysis);
    } catch (error) {
      setResumeError(
        error instanceof Error
          ? error.message
          : "Resume processing failed.",
      );
    } finally {
      setResumeLoading(false);
    }
  };

  useEffect(() => {
    const file = selectedResumeFile || resumeFile;
    if (!file || resumeLoading) return;

    if (section === "Resume Intelligence") {
      // Avoid starting a second extraction while Overview is still processing.
      if (resumeAnalysisLoading) return;
      // Reuse the Overview analysis only when it belongs to this exact File.
      if (resumeAnalysis && resumeAnalysisFile === file) {
        setResume(resumeAnalysis as ResumeAnalysis);
        setResumeName(file.name);
        setResumeError("");
        setAnalyzedResumeFile(file);
        return;
      }

      if (analyzedResumeFile !== file) {
        void handleResume(file);
      }
      return;
    }

    if (section === "Job Matching" && matchedResumeFile !== file) {
      void handleResume(file);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    section,
    selectedResumeFile,
    resumeFile,
    resumeAnalysis,
    resumeAnalysisFile,
    resumeAnalysisLoading,
    analyzedResumeFile,
    matchedResumeFile,
    resumeLoading,
  ]);

  const sendChat = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const text = chatInput.trim();
    if (!text || chatLoading) return;

    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: "user", content: text },
    ];

    setMessages(nextMessages);
    setChatInput("");
    setChatLoading(true);
    setChatError("");

    try {
      const result = await chatWithCareerAI(nextMessages);

      setMessages([
        ...nextMessages,
        {
          role: "assistant",
          content:
            typeof result.reply === "string"
              ? cleanAssistantReply(result.reply)
              : "CareerAI did not return a reply.",
        },
      ]);
    } catch (error) {
      setChatError(
        error instanceof Error
          ? error.message
          : "CareerAI chat failed.",
      );
    } finally {
      setChatLoading(false);
    }
  };

  const headingIcon =
    section === "Find Jobs"
      ? BriefcaseBusiness
      : section === "Internships"
        ? GraduationCap
        : section === "Walk-in Interviews"
          ? Users
          : section === "Resume Intelligence"
            ? FileSearch
            : section === "Job Matching"
              ? Target
              : MessageSquareText;

  const HeadingIcon = headingIcon;

  return (
    <section className="feature-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="eyebrow">
          <span className="eyebrow-line" /> CAREERAI WORKSPACE
        </div>

        <button
          type="button"
          className={secondaryButtonClass}
          onClick={onHome}
        >
          <ArrowLeft size={16} /> Home
        </button>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <div className="rounded-xl bg-emerald-50 p-3 text-emerald-900">
          <HeadingIcon size={23} />
        </div>
        <h1>{section}</h1>
      </div>

      <p className="feature-intro">
        {section === "Find Jobs"
          ? "Search Bengaluru jobs across full-time, part-time and work-from-home categories."
          : section === "Internships"
            ? "Search Bengaluru internships and early-career roles."
            : section === "Walk-in Interviews"
              ? "Search for walk-in interview announcements. Only source-listed opportunities are shown."
              : section === "Resume Intelligence"
                ? "Extract readable resume text and identify skills from your resume."
                : section === "Job Matching"
                  ? "Compare your resume skills with the skills listed in Bengaluru opportunities."
                  : "Ask CareerAI for career guidance, resume suggestions and interview preparation."}
      </p>

      {isOpportunityPage && (
        <div className="mt-7 space-y-4">
          <form
            onSubmit={submitSearch}
            className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className={`${inputClass} pl-10`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search job title, company or skill"
              />
            </div>

            <button
              type="button"
              className={secondaryButtonClass}
              onClick={clearSearch}
              disabled={jobsLoading}
            >
              <X size={16} /> Clear
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
            <span>
              {jobsLoading
                ? "Searching live listings…"
                : `${jobTotal} matching opportunities · Page ${page} of ${totalPages}`}
            </span>

            <button
              type="button"
              className="font-semibold text-emerald-800 hover:underline"
              onClick={() => void loadJobs(query, page, true)}
              disabled={jobsLoading}
            >
              Refresh
            </button>
          </div>

          {jobError && (
            <div
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              role="alert"
            >
              {jobError}
            </div>
          )}

          {jobMessage && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {jobMessage}
            </div>
          )}

          {jobsLoading && (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
              <LoaderCircle className="animate-spin" size={18} />
              Loading live Bengaluru listings…
            </div>
          )}

          {!jobsLoading && !jobError && jobs.length > 0 && (
            <div className="space-y-3">
              {jobs.map((job) => (
                <JobCard key={job.id} job={job} />
              ))}
            </div>
          )}

          {!jobsLoading &&
            !jobError &&
            jobs.length === 0 &&
            !jobMessage && (
              <div className={panelClass}>
                <p className="font-semibold text-slate-800">
                  No matching listings were returned by the connected source.
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Try another search phrase. CareerAI only displays actual
                  source results, not made-up vacancies.
                </p>
              </div>
            )}

          {!jobsLoading && totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => void loadJobs(query, page - 1)}
                disabled={page <= 1 || jobsLoading}
              >
                <ChevronLeft size={16} /> Previous
              </button>

              <span className="text-sm text-slate-600">
                {page} / {totalPages}
              </span>

              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => void loadJobs(query, page + 1)}
                disabled={page >= totalPages || jobsLoading}
              >
                Next <ChevronRight size={16} />
              </button>
            </div>
          )}

          {!jobsLoading && !jobError && jobs.length === 0 && (
            <div className="space-y-3">
                        <div className="rounded-2xl border border-slate-200 bg-white p-5">
                          <div className="eyebrow">MORE JOB SOURCES</div>
                          <h2 className="mt-2 text-lg font-semibold text-slate-900">
                            Search Bengaluru openings on job portals
                          </h2>
                          <p className="mt-1 text-sm text-slate-600">
                            Use the same role or keyword on established job portals. These links
                            open Bengaluru-focused searches; check the original employer listing
                            before applying.
                          </p>
                          <div className="mt-4 flex flex-wrap gap-2">
                            {buildExternalJobSearchLinks(section, query).map((link) => (
                              <a
                                key={link.label}
                                href={link.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:border-emerald-700 hover:bg-emerald-50"
                              >
                                {link.label}
                                <ExternalLink size={14} />
                              </a>
                            ))}
                          </div>
                        </div>
                        <p className="text-xs text-slate-500">
                          CareerAI's in-app listings are retrieved from Youth4work. Portal links
                          open independent searches and may have their own filters or account
                          requirements.
                        </p>
              <p className="text-xs text-slate-500">
                CareerAI checks its in-app Youth4work and Google News RSS sources
                first. These portal searches are only a backup when no listings
                are returned inside CareerAI.
              </p>
            </div>
          )}
        </div>
      )}

      {section === "Resume Intelligence" && (
        <div className="mt-7 space-y-4">
          <label className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center hover:border-emerald-700">
            <Upload size={25} className="text-emerald-800" />
            <strong className="text-slate-900">
              Choose PDF or DOCX resume
            </strong>
            <span className="text-xs text-slate-500">
              Maximum file size: 5 MB
            </span>
            <input
              className="sr-only"
              type="file"
              accept=".pdf,.docx"
              disabled={resumeLoading}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void handleResume(file);
                event.currentTarget.value = "";
              }}
            />
          </label>

          {resumeName && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <span className="flex items-center gap-2 text-slate-700">
                <FileText size={17} /> {resumeName}
              </span>
              <button
                type="button"
                className="text-sm font-semibold text-red-700 hover:underline"
                onClick={clearResume}
                disabled={resumeLoading}
              >
                Remove
              </button>
            </div>
          )}

          {resumeLoading && (
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <LoaderCircle className="animate-spin" size={17} />
              Extracting resume text and detecting skills…
            </p>
          )}

          {resumeError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {resumeError}
            </div>
          )}

          {resume && (
            <div className={panelClass}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-semibold">
                  <FileText size={19} /> Resume analysis
                </h2>
                <button
                  type="button"
                  className="text-sm font-semibold text-red-700 hover:underline"
                  onClick={clearResume}
                >
                  <Trash2 size={15} className="mr-1 inline" />
                  Clear result
                </button>
              </div>

              <p className="mt-2 text-sm text-slate-600">
                {String(resume.filename || "Resume")} ·{" "}
                {String(resume.characters_extracted || 0)} characters
                extracted · {String(resume.total_skills || 0)} skills detected
              </p>

              <Skills value={resume.skills_detected} />

              {typeof resume.resume_text_preview === "string" && (
                <details className="mt-5">
                  <summary className="cursor-pointer text-sm font-semibold text-emerald-800">
                    View extracted text preview
                  </summary>
                  <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs">
                    {resume.resume_text_preview}
                  </pre>
                </details>
              )}
            </div>
          )}
        </div>
      )}

      {section === "Job Matching" && (
        <div className="mt-7 space-y-4">
          <label className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center hover:border-emerald-700">
            <Target size={25} className="text-emerald-800" />
            <strong className="text-slate-900">
              {resumeFile?.name || selectedResumeFile?.name
                ? `Match jobs using ${resumeFile?.name || selectedResumeFile?.name}`
                : "Upload your resume to find matching jobs"}
            </strong>
            <span className="text-xs text-slate-500">
              PDF or DOCX · Maximum 5 MB
            </span>
            <input
              className="sr-only"
              type="file"
              accept=".pdf,.docx"
              disabled={resumeLoading}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void handleResume(file);
                event.currentTarget.value = "";
              }}
            />
          </label>

          {resumeName && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <span>{resumeName}</span>
              <button
                type="button"
                className="text-sm font-semibold text-red-700 hover:underline"
                onClick={clearResume}
                disabled={resumeLoading}
              >
                Remove
              </button>
            </div>
          )}

          {resumeLoading && (
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <LoaderCircle className="animate-spin" size={17} />
              Extracting skills and comparing with Bengaluru jobs…
            </p>
          )}

          {resumeError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {resumeError}
            </div>
          )}

          {resume && (
            <div className={panelClass}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Your detected skills</h2>
                <button
                  type="button"
                  className="text-sm font-semibold text-red-700 hover:underline"
                  onClick={clearResume}
                >
                  Clear results
                </button>
              </div>

              <Skills value={resume.skills_detected} />

              {typeof resume.matching_error === "string" &&
                resume.matching_error && (
                  <p className="mt-3 text-sm text-amber-800">
                    {resume.matching_error}
                  </p>
                )}

              <div className="mt-6 flex items-center justify-between gap-3">
                <h2 className="font-semibold">Matching opportunities</h2>
                <span className="text-sm text-slate-500">
                  {String(resume.total_matches || 0)} matches
                </span>
              </div>

              <div className="mt-3 space-y-3">
                {(Array.isArray(resume.matches) ? resume.matches : []).map(
                  (match, index) => (
                    <article
                      key={String(match.job_id || index)}
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-semibold">
                            {String(match.title || "Opportunity")}
                          </h3>
                          <p className="text-sm text-slate-600">
                            {String(match.company || "")}
                          </p>
                        </div>
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-900">
                          {String(match.match_percentage || 0)}%
                        </span>
                      </div>

                      {typeof match.match_type === "string" && (
                        <p className="mt-2 text-xs font-semibold text-emerald-800">
                          {match.match_type}
                        </p>
                      )}

                      {typeof match.score_confidence === "string" && (
                        <p className="mt-1 text-xs text-slate-500">
                          Evidence confidence: {match.score_confidence}
                        </p>
                      )}

                      {typeof match.score_explanation === "string" && (
                        <p className="mt-1 text-sm text-slate-600">
                          {match.score_explanation}
                        </p>
                      )}

                      {Array.isArray(match.matched_skills) && match.matched_skills.length > 0 && (
                        <p className="mt-2 text-xs text-slate-600">
                          Matched skills: {match.matched_skills.join(", ")}
                        </p>
                      )}

                      {Array.isArray(match.missing_skills) && match.missing_skills.length > 0 && (
                        <p className="mt-1 text-xs text-slate-500">
                          Other listed skills: {match.missing_skills.join(", ")}
                        </p>
                      )}

                      {typeof match.application_url === "string" && (
                        <a
                          className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-emerald-800 hover:underline"
                          target="_blank"
                          rel="noreferrer"
                          href={match.application_url}
                        >
                          View application <ExternalLink size={13} />
                        </a>
                      )}
                    </article>
                  ),
                )}

                {Array.isArray(resume.matches) &&
                  resume.matches.length === 0 && (
                    <p className="text-sm text-slate-500">
                      No listings with comparable skill requirements were
                      found.
                    </p>
                  )}
              </div>
            </div>
          )}
        </div>
      )}

      {section === "Walk-in Interviews" && (
        <div className="mt-7 space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <h2 className="font-semibold text-amber-950">
              Walk-in source status
            </h2>
            <p className="mt-2 text-sm text-amber-900">
              CareerAI checks Youth4work and free Google News RSS for Bengaluru walk-in announcements.
              RSS items link to the original publisher and are marked unverified.
              Check the employer's original notice for the final date, venue and eligibility.
            </p>
            <button
              type="button"
              className={`${buttonClass} mt-4`}
              onClick={() => void loadJobs("", 1, true)}
              disabled={jobsLoading}
            >
              Search walk-ins
            </button>
          </div>

          {jobsLoading && (
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <LoaderCircle className="animate-spin" size={17} />
              Checking the source…
            </p>
          )}

          {jobError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {jobError}
            </div>
          )}

          {jobMessage && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {jobMessage}
            </div>
          )}

          {!jobsLoading && jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}

          {!jobsLoading && jobs.length === 0 && !jobError && (
            <div className={panelClass}>
              <p className="font-semibold text-slate-800">
                {jobMessage || "No current Bengaluru walk-in announcements were returned."}
              </p>
              <p className="mt-2 text-sm text-slate-600">
                CareerAI does not invent interview dates or venues. Check these live portal searches as a backup:
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {buildExternalJobSearchLinks("Walk-in Interviews", "walk-in interview").map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    {link.label} <ExternalLink size={13} />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {section === "AI Assistant" && (
        <div className="mt-7 space-y-4">
          <div className={`${panelClass} min-h-72 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Sparkles size={19} className="text-emerald-800" />
                CareerAI assistant
              </div>

              <button
                type="button"
                className="text-sm font-semibold text-red-700 hover:underline"
                onClick={() => {
                  setMessages([]);
                  setChatError("");
                  setChatInput("");
                }}
                disabled={chatLoading}
              >
                <Trash2 size={15} className="mr-1 inline" />
                Clear chat
              </button>
            </div>

            {messages.length === 0 && (
              <div className="flex gap-3 text-slate-600">
                <Sparkles size={20} className="mt-1 text-emerald-800" />
                <p className="text-sm">
                  Ask about Bengaluru jobs, non-voice support roles, KYC,
                  resumes, interviews, skills or career planning.
                </p>
              </div>
            )}

            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`max-w-[90%] rounded-xl p-3 text-sm ${
                  message.role === "user"
                    ? "ml-auto bg-slate-900 text-white"
                    : "bg-emerald-50 text-slate-800"
                }`}
              >
                <strong className="mb-1 block text-xs uppercase tracking-wide opacity-70">
                  {message.role === "user" ? "You" : "CareerAI"}
                </strong>

                <p className="whitespace-pre-wrap break-words">
                  {message.content}
                </p>
              </div>
            ))}

            {chatLoading && (
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <LoaderCircle size={16} className="animate-spin" />
                CareerAI is thinking…
              </p>
            )}

            {chatError && (
              <p className="text-sm text-red-700" role="alert">
                {chatError}
              </p>
            )}
          </div>

          <form
            onSubmit={sendChat}
            className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row"
          >
            <input
              className={inputClass}
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              placeholder="Ask CareerAI a question…"
              maxLength={8000}
            />

            <button
              className={buttonClass}
              disabled={chatLoading || !chatInput.trim()}
            >
              <MessageSquareText size={16} />
              Send
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
