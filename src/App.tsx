import { useState } from "react";
import { analyzeResume, checkBackend } from "./lib/api";
import FeatureWorkspace from "./FeatureWorkspace";
import {
  ArrowRight,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  CircleHelp,
  FileSearch,
  FileText,
  GraduationCap,
  LayoutDashboard,
  MapPin,
  Menu,
  MessageSquareText,
  Search,
  Settings2,
  Sparkles,
  Target,
  Upload,
  Users,
  X,
  Zap,
} from "lucide-react";

type Section =
  | "Overview"
  | "Find Jobs"
  | "Internships"
  | "Walk-in Interviews"
  | "Resume Intelligence"
  | "Job Matching"
  | "AI Assistant"
  | "Settings";

type CareerSettings = {
  location: string;
  keywords: string;
  includeRemote: boolean;
  includeFullTime: boolean;
  includeInternships: boolean;
  includeWalkIns: boolean;
};

const DEFAULT_SETTINGS: CareerSettings = {
  location: "Bengaluru",
  keywords: "",
  includeRemote: true,
  includeFullTime: true,
  includeInternships: true,
  includeWalkIns: true,
};

const navigation: {
  label: Section;
  icon: typeof LayoutDashboard;
  group: string;
}[] = [
  { label: "Overview", icon: LayoutDashboard, group: "WORKSPACE" },
  { label: "Find Jobs", icon: BriefcaseBusiness, group: "DISCOVER" },
  { label: "Internships", icon: GraduationCap, group: "DISCOVER" },
  { label: "Walk-in Interviews", icon: Users, group: "DISCOVER" },
  { label: "Resume Intelligence", icon: FileSearch, group: "CAREER TOOLS" },
  { label: "Job Matching", icon: Target, group: "CAREER TOOLS" },
  { label: "AI Assistant", icon: MessageSquareText, group: "CAREER TOOLS" },
];

const opportunities = [
  {
    company: "Technology & product",
    role: "Software and engineering roles",
    type: "FULL-TIME",
    detail: "Bengaluru opportunities",
    initials: "TP",
    tone: "mint",
  },
  {
    company: "Early career",
    role: "Internship opportunities",
    type: "INTERNSHIP",
    detail: "Entry-level opportunities",
    initials: "EC",
    tone: "peach",
  },
  {
    company: "In-person hiring",
    role: "Walk-in interview updates",
    type: "WALK-IN",
    detail: "Verified announcements only",
    initials: "IH",
    tone: "lavender",
  },
];

function loadSettings(): CareerSettings {
  try {
    const saved = localStorage.getItem("careerai.settings.v1");

    if (!saved) {
      return DEFAULT_SETTINGS;
    }

    const parsed: unknown = JSON.parse(saved);

    if (typeof parsed !== "object" || parsed === null) {
      return DEFAULT_SETTINGS;
    }

    return {
      ...DEFAULT_SETTINGS,
      ...(parsed as Partial<CareerSettings>),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function App() {
  const [active, setActive] = useState<Section>("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [search, setSearch] = useState("");
  const [resumeName, setResumeName] = useState("");
  const [uploadedResumeFile, setUploadedResumeFile] = useState<File | null>(null);
  const [resumeResultFile, setResumeResultFile] = useState<File | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  const [resumeResult, setResumeResult] =
    useState<Record<string, unknown> | null>(null);

  const [resumeLoading, setResumeLoading] = useState(false);
  const [resumeError, setResumeError] = useState("");

  const [settings, setSettings] = useState<CareerSettings>(loadSettings);
  const [settingsMessage, setSettingsMessage] = useState("");

  const [backendChecking, setBackendChecking] = useState(false);
  const [backendMessage, setBackendMessage] = useState("");

  const selectSection = (section: Section) => {
    setActive(section);
    setMobileMenu(false);
  };

  const groups = ["WORKSPACE", "DISCOVER", "CAREER TOOLS"];

  const saveSettings = () => {
    try {
      localStorage.setItem(
        "careerai.settings.v1",
        JSON.stringify(settings),
      );

      setSettingsMessage(
        "Your preferences have been saved in this browser.",
      );
    } catch {
      setSettingsMessage(
        "Could not save preferences. Check your browser storage settings.",
      );
    }
  };

  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
    localStorage.removeItem("careerai.settings.v1");
    setSettingsMessage("Preferences have been reset.");
  };

  const testBackend = async () => {
    setBackendChecking(true);
    setBackendMessage("");

    try {
      const result = await checkBackend();

      setBackendMessage(
        `Connected successfully. Backend status: ${result.status}`,
      );
    } catch (error) {
      setBackendMessage(
        error instanceof Error
          ? error.message
          : "Could not connect to the CareerAI backend.",
      );
    } finally {
      setBackendChecking(false);
    }
  };

  const handleResumeUpload = async (file: File) => {
    setUploadedResumeFile(file);
    setResumeName(file.name);
    setResumeLoading(true);
    setResumeError("");
    setResumeResult(null);
    setResumeResultFile(null);

    try {
      const result = await analyzeResume(file);
      setResumeResult(result);
      setResumeResultFile(file);
    } catch (error) {
      setResumeError(
        error instanceof Error
          ? error.message
          : "Resume analysis failed. Please try again.",
      );
    } finally {
      setResumeLoading(false);
    }
  };

  return (
    <div className="career-shell">
      {mobileMenu && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileMenu(false)}
        />
      )}

      <aside
        className={`career-sidebar ${
          mobileMenu ? "sidebar-open" : ""
        }`}
      >
        <div className="brand">
  <button
    type="button"
    aria-label="Go to CareerAI Home"
    onClick={() => selectSection("Overview")}
    style={{
      display: "flex",
      alignItems: "center",
      gap: "12px",
      flex: 1,
      minWidth: 0,
      padding: 0,
      border: 0,
      background: "transparent",
      color: "inherit",
      textAlign: "left",
      cursor: "pointer",
    }}
  >
    <div className="brand-mark">
      <span>C</span>
      <span className="brand-mark-dot" />
    </div>

    <div>
      <div className="brand-name">
        career<span>ai.</span>
      </div>
      <div className="brand-caption">
        CAREER INTELLIGENCE
      </div>
    </div>
  </button>

  <button
    className="mobile-close"
    onClick={() => setMobileMenu(false)}
    aria-label="Close menu"
  >
    <X size={19} />
  </button>
</div>

        <div className="sidebar-location">
          <MapPin size={14} />
          <span>Bengaluru, India</span>
          <span className="location-dot" />
        </div>

        <nav
          className="sidebar-nav"
          aria-label="Main navigation"
        >
          {groups.map((group) => (
            <div className="nav-group" key={group}>
              <p className="nav-heading">{group}</p>

              {navigation
                .filter((item) => item.group === group)
                .map((item) => {
                  const Icon = item.icon;
                  const selected = active === item.label;

                  return (
                    <button
                      key={item.label}
                      className={`nav-item ${
                        selected ? "nav-active" : ""
                      }`}
                      onClick={() => selectSection(item.label)}
                      aria-current={
                        selected ? "page" : undefined
                      }
                    >
                      <Icon size={17} strokeWidth={1.8} />
                      <span>{item.label}</span>

                      {selected && (
                        <span className="nav-indicator" />
                      )}
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <div className="note-icon">
              <Zap size={16} />
            </div>

            <div>
              <strong>Built for your next move.</strong>
              <p>
                Discover opportunities. Understand your skills.
                Move forward.
              </p>
            </div>
          </div>

          <button
            className={`nav-item settings-link ${
              active === "Settings" ? "nav-active" : ""
            }`}
            onClick={() => selectSection("Settings")}
            aria-current={
              active === "Settings" ? "page" : undefined
            }
          >
            <Settings2 size={17} />
            <span>Settings</span>

            {active === "Settings" && (
              <span className="nav-indicator" />
            )}
          </button>

          <div className="sidebar-footer">
            OPEN SOURCE · BUILT WITH PURPOSE
          </div>
        </div>
      </aside>

      <main className="career-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu-button"
              onClick={() => setMobileMenu(true)}
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>

            <div className="breadcrumb">
              <span>CareerAI</span>
              <span className="breadcrumb-separator">/</span>
              <strong>{active}</strong>
            </div>
          </div>

          <div className="topbar-right">
            <div className="topbar-status">
              <span className="status-dot" />
              Bengaluru workspace
            </div>

            <button
              className="help-button"
              onClick={() => setShowHelp(!showHelp)}
              aria-label="Help"
            >
              <CircleHelp size={19} />
            </button>
          </div>
        </header>

        <div className="page-content">
          {active === "Overview" ? (
            <>
              <section className="intro-row">
                <div>
                  <div className="eyebrow">
                    <span className="eyebrow-line" />
                    YOUR CAREER, WITH CLARITY
                  </div>

                  <h1>
                    Make your next move
                    <br />
                    <em>count.</em>
                  </h1>

                  <p className="intro-description">
                    A clearer view of your skills, opportunities
                    and the steps that can move your career forward.
                  </p>
                </div>

                <div className="intro-side">
                  <div className="date-label">
                    YOUR SEARCH REGION
                  </div>

                  <div className="region-label">
                    <MapPin size={17} />
                    Bengaluru
                  </div>

                  <p>
                    Jobs, internships and walk-ins in one place.
                  </p>
                </div>
              </section>

              <section className="search-panel">
                <div className="search-icon">
                  <Search size={20} />
                </div>

                <input
                  value={search}
                  onChange={(event) =>
                    setSearch(event.target.value)
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      selectSection("Find Jobs");
                    }
                  }}
                  placeholder="What role or skill are you looking for?"
                  aria-label="Search roles and skills"
                />

                <button
                  type="button"
                  onClick={() => {
                    setSearch(search.trim());
                    selectSection("Find Jobs");
                  }}
                  className="search-submit"
                >
                  Explore opportunities
                  <ArrowRight size={16} />
                </button>
              </section>

              <section className="overview-grid">
                <div className="primary-column">
                  <div className="section-heading">
                    <div>
                      <div className="eyebrow">
                        YOUR STARTING POINT
                      </div>
                      <h2>Your career toolkit</h2>
                    </div>

                  </div>

                  <div className="metrics-grid">
                    <article className="metric-card metric-dark">
                      <div className="metric-top">
                        <span>Job search links</span>
                        <BriefcaseBusiness size={18} />
                      </div>
                      <div className="metric-number">LIVE</div>
                      <div className="metric-bottom">
                        <span>Indeed · Naukri · Foundit · Apna · LinkedIn</span>
                      </div>
                    </article>

                    <article className="metric-card metric-lime">
                      <div className="metric-top">
                        <span>Career tools</span>
                        <GraduationCap size={19} />
                      </div>
                      <div className="metric-number">TOOLS</div>
                      <div className="metric-bottom">
                        <span>Resume · Job matching · AI Assistant</span>
                      </div>
                    </article>
                  </div>

                  <div className="section-heading opportunities-heading">
                    <div>
                      <div className="eyebrow">
                        EXPLORE YOUR OPTIONS
                      </div>
                      <h2>Find your next opportunity</h2>
                    </div>

                    <span className="section-caption">
                      BENGALURU ONLY
                    </span>
                  </div>

                  <div className="opportunity-list">
                    {opportunities.map((item) => (
                      <button
                        key={item.type}
                        className="opportunity-row"
                        onClick={() =>
                          selectSection(
                            item.type === "FULL-TIME"
                              ? "Find Jobs"
                              : item.type === "INTERNSHIP"
                                ? "Internships"
                                : "Walk-in Interviews",
                          )
                        }
                      >
                        <div
                          className={`company-symbol ${item.tone}`}
                        >
                          {item.initials}
                        </div>

                        <div className="opportunity-copy">
                          <div className="opportunity-company">
                            {item.company}
                          </div>

                          <div className="opportunity-role">
                            {item.role}
                          </div>

                          <div className="opportunity-detail">
                            {item.detail}
                          </div>
                        </div>

                        <div className="opportunity-type">
                          {item.type}
                        </div>

                        <ArrowRight
                          size={17}
                          className="opportunity-arrow"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="secondary-column">
                  <section className="resume-panel">
                    <div className="panel-overline">
                      <FileText size={16} />
                      CAREER PROFILE
                    </div>

                    <h2>
                      Your resume
                      <br />
                      <em>is your starting point.</em>
                    </h2>

                    <p>
                      Understand your skills and discover where
                      your experience can take you.
                    </p>

                    <label className="upload-zone">
                      <Upload size={20} />

                      <strong>
                        {resumeName || "Choose your resume"}
                      </strong>

                      <span>PDF or DOCX · Maximum 5 MB</span>

                      <input
                        type="file"
                        accept=".pdf,.docx"
                        disabled={resumeLoading}
                        onChange={(event) => {
                          const file =
                            event.currentTarget.files?.[0];

                          if (file) {
                            void handleResumeUpload(file);
                          }

                          event.currentTarget.value = "";
                        }}
                      />
                    </label>

                    {uploadedResumeFile && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
                        <span className="truncate text-slate-600">
                          <FileText size={14} className="mr-2 inline" />
                          {uploadedResumeFile.name}
                        </span>
                        <button
                          type="button"
                          className="font-semibold text-red-700 hover:underline disabled:opacity-50"
                          disabled={resumeLoading}
                          onClick={() => {
                            setUploadedResumeFile(null);
                            setResumeResultFile(null);
                            setResumeName("");
                            setResumeResult(null);
                            setResumeError("");
                          }}
                        >
                          Remove resume
                        </button>
                      </div>
                    )}

                    {resumeLoading && (
                      <p
                        className="mt-3 text-sm"
                        role="status"
                      >
                        Analysing your resume...
                      </p>
                    )}

                    {resumeError && (
                      <p
                        className="mt-3 text-sm text-red-600"
                        role="alert"
                      >
                        {resumeError}
                      </p>
                    )}

                    {resumeResult && (
                      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-slate-800">
                        <h3 className="font-semibold">
                          Resume analysis completed
                        </h3>

                        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">
                          {JSON.stringify(
                            resumeResult,
                            null,
                            2,
                          )}
                        </pre>
                      </section>
                    )}

                    <button
                      className="text-link"
                      onClick={() =>
                        selectSection("Resume Intelligence")
                      }
                    >
                      Explore resume intelligence
                      <ArrowRight size={15} />
                    </button>
                  </section>

                  <section className="insight-panel">
                    <div className="insight-top">
                      <div className="insight-icon">
                        <ChartNoAxesCombined size={18} />
                      </div>

                      <span>YOUR CAREER TOOLKIT</span>
                    </div>

                    <h3>
                      Know what you bring.
                      <br />
                      See what comes next.
                    </h3>

                    <p>
                      Compare your skills with job requirements
                      and identify practical learning gaps.
                    </p>

                    <button
                      className="insight-action"
                      onClick={() =>
                        selectSection("Job Matching")
                      }
                    >
                      Explore job matching
                      <ArrowRight size={16} />
                    </button>
                  </section>

                  <div className="privacy-note">
                    <Sparkles size={15} />
                    <span>
                      Designed around useful opportunities, not noise.
                    </span>
                  </div>
                </div>
              </section>
            </>
          ) : active === "Settings" ? (
            <section className="feature-page">
              <div className="eyebrow">
                <span className="eyebrow-line" />
                CAREERAI PREFERENCES
              </div>

              <h1>Settings</h1>

              <p className="feature-intro">
                Choose the location and opportunity types you want to see.
              </p>

              <div className="mt-8 max-w-2xl space-y-6">
                <section className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h2 className="text-lg font-semibold">
                    Job preferences
                  </h2>

                  <label className="mt-5 block text-sm font-medium">
                    Preferred location

                    <input
                      className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-3"
                      value={settings.location}
                      onChange={(event) => {
                        setSettings({
                          ...settings,
                          location: event.target.value,
                        });
                        setSettingsMessage("");
                      }}
                      placeholder="Bengaluru"
                    />
                  </label>

                  <label className="mt-4 block text-sm font-medium">
                    Preferred roles or skills

                    <input
                      className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-3"
                      value={settings.keywords}
                      onChange={(event) => {
                        setSettings({
                          ...settings,
                          keywords: event.target.value,
                        });
                        setSettingsMessage("");
                      }}
                      placeholder="Data Analyst, Python, SQL..."
                    />
                  </label>

                  <div className="mt-6 space-y-4">
                    <label className="flex items-center gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={settings.includeFullTime}
                        onChange={(event) => {
                          setSettings({
                            ...settings,
                            includeFullTime:
                              event.target.checked,
                          });
                          setSettingsMessage("");
                        }}
                      />
                      Full-time jobs
                    </label>

                    <label className="flex items-center gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={settings.includeInternships}
                        onChange={(event) => {
                          setSettings({
                            ...settings,
                            includeInternships:
                              event.target.checked,
                          });
                          setSettingsMessage("");
                        }}
                      />
                      Internships
                    </label>

                    <label className="flex items-center gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={settings.includeWalkIns}
                        onChange={(event) => {
                          setSettings({
                            ...settings,
                            includeWalkIns:
                              event.target.checked,
                          });
                          setSettingsMessage("");
                        }}
                      />
                      Walk-in interviews
                    </label>

                    <label className="flex items-center gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={settings.includeRemote}
                        onChange={(event) => {
                          setSettings({
                            ...settings,
                            includeRemote:
                              event.target.checked,
                          });
                          setSettingsMessage("");
                        }}
                      />
                      Remote opportunities
                    </label>
                  </div>

                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={saveSettings}
                      className="rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white"
                    >
                      Save preferences
                    </button>

                    <button
                      type="button"
                      onClick={resetSettings}
                      className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold"
                    >
                      Reset
                    </button>
                  </div>

                  {settingsMessage && (
                    <p
                      className="mt-3 text-sm"
                      role="status"
                    >
                      {settingsMessage}
                    </p>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h2 className="text-lg font-semibold">
                    Backend connection
                  </h2>

                  <p className="mt-2 text-sm text-slate-600">
                    Test whether CareerAI can reach its API.
                  </p>

                  <button
                    type="button"
                    onClick={() => void testBackend()}
                    disabled={backendChecking}
                    className="mt-4 rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold disabled:opacity-50"
                  >
                    {backendChecking
                      ? "Testing connection..."
                      : "Test backend connection"}
                  </button>

                  {backendMessage && (
                    <p
                      className="mt-3 break-words text-sm"
                      role="status"
                    >
                      {backendMessage}
                    </p>
                  )}
                </section>

                <p className="text-sm text-slate-500">
                  These preferences are saved in this browser.
                  They are not sent to a server and will not
                  filter job results until the job-search API
                  is connected to them.
                </p>
              </div>
            </section>
          ) : (
            <FeatureWorkspace
              section={active}
              initialSearch={search}
              onHome={() => selectSection("Overview")}
              resumeFile={uploadedResumeFile}
              resumeAnalysis={resumeResult}
              resumeAnalysisFile={resumeResultFile}
              resumeAnalysisLoading={resumeLoading}
              onResumeFileChange={setUploadedResumeFile}
              onResumeFileClear={() => {
                setUploadedResumeFile(null);
                setResumeResultFile(null);
                setResumeName("");
                setResumeResult(null);
                setResumeError("");
              }}
            />
          )}

          {showHelp && (
            <div className="help-popover">
              <button
                onClick={() => setShowHelp(false)}
                aria-label="Close help"
              >
                <X size={16} />
              </button>

              <strong>CareerAI help</strong>

              <p>
                Explore opportunities, review your skills and
                prepare your next career move.
              </p>
            </div>
          )}

          <footer className="page-footer">
            <span>CAREERAI © 2026</span>
            <span>
              CAREER INTELLIGENCE · BENGALURU
            </span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
