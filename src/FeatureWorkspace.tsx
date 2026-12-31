import { useEffect, useState, type FormEvent } from "react";
import {
  BriefcaseBusiness,
  ExternalLink,
  FileSearch,
  FileText,
  GraduationCap,
  LoaderCircle,
  MessageSquareText,
  Search,
  Sparkles,
  Target,
  Upload,
  Users,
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
};

type ResumeAnalysis = Record<string, unknown> & {
  skills_detected?: Record<string, string[]>;
  skills?: string[];
  matches?: Array<Record<string, unknown>>;
  total_matches?: number;
};

const panelClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50";

function getCategory(section: WorkspaceSection): JobCategory {
  if (section === "Internships") return "internship";
  if (section === "Walk-in Interviews") return "walk-in";
  return "job";
}

function JobCard({ job }: { job: CareerJob }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">{job.title}</h3>
          <p className="mt-1 text-sm text-slate-600">
            {job.company} · {job.location}
          </p>
        </div>

        <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
          Availability not verified
        </span>
      </div>

      {job.skills && (
        <p className="mt-3 text-sm text-slate-600">
          <strong>Skills:</strong> {job.skills}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <span>
          {job.employment_type ||
            (job.category === "internship" ? "Internship" : "Full-time")}
          {job.posted_date ? ` · ${job.posted_date}` : ""}
          {" · Source: "}
          {job.source || "Youth4work"}
        </span>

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

function Skills({
  value,
}: {
  value?: Record<string, string[]>;
}) {
  if (!value || Object.keys(value).length === 0) {
    return (
      <p className="mt-3 text-sm text-slate-500">
        No skills from CareerAI's current skill library were detected in the
        readable resume text.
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

export default function FeatureWorkspace({
  section,
  initialSearch = "",
}: Props) {
  const [query, setQuery] = useState(initialSearch);
  const [jobs, setJobs] = useState<CareerJob[]>([]);
  const [jobTotal, setJobTotal] = useState(0);
  const [jobMessage, setJobMessage] = useState("");
  const [jobError, setJobError] = useState("");
  const [jobsLoading, setJobsLoading] = useState(false);

  const [resume, setResume] = useState<ResumeAnalysis | null>(null);
  const [resumeError, setResumeError] = useState("");
  const [resumeLoading, setResumeLoading] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");

  const loadJobs = async (term = query) => {
    setJobsLoading(true);
    setJobError("");
    setJobMessage("");

    try {
      const response = await getJobs(
        getCategory(section),
        term,
        1,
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
    setQuery(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    if (
      section === "Find Jobs" ||
      section === "Internships" ||
      section === "Walk-in Interviews"
    ) {
      void loadJobs(initialSearch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void loadJobs(query);
  };

  const handleResume = async (file?: File) => {
    if (!file) return;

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
      const reply =
        typeof result.reply === "string"
          ? result.reply
          : "CareerAI did not return a reply.";

      setMessages([
        ...nextMessages,
        { role: "assistant", content: reply },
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

  const isOpportunityPage =
    section === "Find Jobs" ||
    section === "Internships" ||
    section === "Walk-in Interviews";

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
      <div className="eyebrow">
        <span className="eyebrow-line" /> CAREERAI WORKSPACE
      </div>

      <div className="mt-2 flex items-center gap-3">
        <div className="rounded-xl bg-emerald-50 p-3 text-emerald-900">
          <HeadingIcon size={23} />
        </div>
        <h1>{section}</h1>
      </div>

      <p className="feature-intro">
        {section === "Find Jobs"
          ? "Search current Bengaluru full-time opportunities."
          : section === "Internships"
            ? "Search Bengaluru internships and early-career roles."
            : section === "Walk-in Interviews"
              ? "Only verified walk-in announcements will be shown."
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
                placeholder="Search job title, company or skill (e.g. Data Analyst, Python)"
              />
            </div>

            <button className={buttonClass} disabled={jobsLoading}>
              <Search size={16} /> Search
            </button>
          </form>

          <div className="flex items-center justify-between text-sm text-slate-600">
            <span>
              {jobsLoading
                ? "Searching listings…"
                : `${jobTotal} matching opportunities`}
            </span>

            <button
              className="font-semibold text-emerald-800 hover:underline"
              onClick={() => void loadJobs(query)}
              disabled={jobsLoading}
            >
              Refresh
            </button>
          </div>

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

          {jobsLoading && (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
              <LoaderCircle className="animate-spin" size={18} />
              Loading from Youth4work…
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
                  No matching listings found.
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Try a broader job title or skill. Listings are filtered to
                  Bengaluru.
                </p>
              </div>
            )}

          <p className="text-xs text-slate-500">
            Listings are retrieved from Youth4work. Availability and
            application links are not independently verified by CareerAI.
          </p>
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
                void handleResume(event.currentTarget.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
          </label>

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
              <div className="flex items-center gap-2">
                <FileText size={19} />
                <h2 className="font-semibold">Resume analysis</h2>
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
              Upload your resume to find matching jobs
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
                void handleResume(event.currentTarget.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
          </label>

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
              <h2 className="font-semibold">Your detected skills</h2>
              <Skills value={resume.skills_detected} />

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

                      <p className="mt-2 text-xs text-slate-600">
                        Matched:{" "}
                        {Array.isArray(match.matched_skills)
                          ? match.matched_skills.join(", ")
                          : "None"}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        To build:{" "}
                        {Array.isArray(match.missing_skills)
                          ? match.missing_skills.join(", ")
                          : "Not listed"}
                      </p>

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
                      found. Try again after refreshing job listings.
                    </p>
                  )}
              </div>
            </div>
          )}
        </div>
      )}

      {section === "AI Assistant" && (
        <div className="mt-7 space-y-4">
          <div className={`${panelClass} min-h-72 space-y-4`}>
            {messages.length === 0 && (
              <div className="flex gap-3 text-slate-600">
                <Sparkles size={20} className="mt-1 text-emerald-800" />
                <p className="text-sm">
                  Ask about Bengaluru career opportunities, resume
                  improvements, interview preparation or learning roadmaps.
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
                <p className="whitespace-pre-wrap">{message.content}</p>
              </div>
            ))}

            {chatLoading && (
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <LoaderCircle size={16} className="animate-spin" />
                CareerAI is thinking…
              </p>
            )}

            {chatError && (
              <p className="text-sm text-red-700">{chatError}</p>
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
              <MessageSquareText size={16} /> Send
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
