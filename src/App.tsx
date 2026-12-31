import { useState } from "react";
import { analyzeResume, checkBackend } from "./lib/api";import {
  ArrowDownRight,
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
  | "AI Assistant";
  | "Settings";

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

function App() {
  const [active, setActive] = useState<Section>("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [search, setSearch] = useState("");
  const [resumeName, setResumeName] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const [settings, setSettings] = useState<CareerSettings>(() => {
  try {
    const saved = localStorage.getItem("careerai.settings.v1");
    return saved
      ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) }
      : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
});

const [settingsSaved, setSettingsSaved] = useState(false);
const [backendChecking, setBackendChecking] = useState(false);
const [backendMessage, setBackendMessage] = useState("");

const saveSettings = () => {
  localStorage.setItem("careerai.settings.v1", JSON.stringify(settings));
  setSettingsSaved(true);
};

const testBackend = async () => {
  setBackendChecking(true);
  setBackendMessage("");

  try {
    const result = await checkBackend();
    setBackendMessage(`Connected. Backend status: ${result.status}`);
  } catch (error) {
    setBackendMessage(
      error instanceof Error ? error.message : "Backend connection failed."
    );
  } finally {
    setBackendChecking(false);
  }
};

  const [resumeResult, setResumeResult] =
    useState<Record<string, unknown> | null>(null);
  const [resumeLoading, setResumeLoading] = useState(false);
  const [resumeError, setResumeError] = useState("");

  const selectSection = (section: Section) => {
    setActive(section);
    setMobileMenu(false);
  };

  const groups = ["WORKSPACE", "DISCOVER", "CAREER TOOLS"];

  return (
    <div className="career-shell">
      {mobileMenu && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileMenu(false)}
        />
      )}

      <aside className={`career-sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <span>C</span>
            <span className="brand-mark-dot" />
          </div>

          <div>
            <div className="brand-name">
              career<span>ai.</span>
            </div>
            <div className="brand-caption">CAREER INTELLIGENCE</div>
          </div>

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

        <nav className="sidebar-nav" aria-label="Main navigation">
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
                      className={`nav-item ${selected ? "nav-active" : ""}`}
                      onClick={() => selectSection(item.label)}
                      aria-current={selected ? "page" : undefined}
                    >
                      <Icon size={17} strokeWidth={1.8} />
                      <span>{item.label}</span>
                      {selected && <span className="nav-indicator" />}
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
                Discover opportunities. Understand your skills. Move forward.
              </p>
            </div>
          </div>

          <button
            className="nav-item settings-link"
            onClick={() => selectSection("Overview")}
          >
            <Settings2 size={17} />
            <span>Settings</span>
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
                    A clearer view of your skills, opportunities and the
                    steps that can move your career forward.
                  </p>
                </div>

                <div className="intro-side">
                  <div className="date-label">YOUR SEARCH REGION</div>
                  <div className="region-label">
                    <MapPin size={17} /> Bengaluru
                  </div>
                  <p>Jobs, internships and walk-ins in one place.</p>
                </div>
              </section>

              <section className="search-panel">
                <div className="search-icon">
                  <Search size={20} />
                </div>

                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="What role or skill are you looking for?"
                  aria-label="Search roles and skills"
                />

                <button
                  onClick={() => selectSection("Find Jobs")}
                  className="search-submit"
                >
                  Explore opportunities <ArrowRight size={16} />
                </button>
              </section>

              <section className="overview-grid">
                <div className="primary-column">
                  <div className="section-heading">
                    <div>
                      <div className="eyebrow">YOUR STARTING POINT</div>
                      <h2>Career workspace</h2>
                    </div>

                    <span className="section-caption">
                      DEVELOPMENT DATA
                    </span>
                  </div>

                  <div className="metrics-grid">
                    <article className="metric-card metric-dark">
                      <div className="metric-top">
                        <span>Collected job listings</span>
                        <BriefcaseBusiness size={18} />
                      </div>

                      <div className="metric-number">122</div>

                      <div className="metric-bottom">
                        <span>Previously collected</span>
                        <ArrowDownRight size={16} />
                      </div>
                    </article>

                    <article className="metric-card metric-lime">
                      <div className="metric-top">
                        <span>Internship candidates</span>
                        <GraduationCap size={19} />
                      </div>

                      <div className="metric-number">02</div>

                      <div className="metric-bottom">
                        <span>Previously collected</span>
                        <ArrowDownRight size={16} />
                      </div>
                    </article>
                  </div>

                  <div className="section-heading opportunities-heading">
                    <div>
                      <div className="eyebrow">EXPLORE YOUR OPTIONS</div>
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
                                : "Walk-in Interviews"
                          )
                        }
                      >
                        <div className={`company-symbol ${item.tone}`}>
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

                        <div className="opportunity-type">{item.type}</div>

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
                      <FileText size={16} /> CAREER PROFILE
                    </div>

                    <h2>
                      Your resume
                      <br />
                      <em>is your starting point.</em>
                    </h2>

                    <p>
                      Understand your skills and discover where your
                      experience can take you.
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
                        onChange={async (event) => {
                          const file = event.target.files?.[0];

                          if (!file) return;

                          setResumeName(file.name);
                          setResumeLoading(true);
                          setResumeError("");
                          setResumeResult(null);

                          try {
                            const result = await analyzeResume(file);
                            setResumeResult(result);
                          } catch (error) {
                            setResumeError(
                              error instanceof Error
                                ? error.message
                                : "Resume analysis failed."
                            );
                          } finally {
                            setResumeLoading(false);
                            event.target.value = "";
                          }
                        }}
                      />
                    </label>

                    {resumeLoading && (
                      <p className="mt-3 text-sm" role="status">
                        Analysing your resume...
                      </p>
                    )}

                    {resumeError && (
                      <p className="mt-3 text-sm text-red-600" role="alert">
                        {resumeError}
                      </p>
                    )}

                    {resumeResult && (
                      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
                        <h3 className="font-semibold">
                          Resume analysis completed
                        </h3>

                        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">
                          {JSON.stringify(resumeResult, null, 2)}
                        </pre>
                      </section>
                    )}

                    <button
                      className="text-link"
                      onClick={() =>
                        selectSection("Resume Intelligence")
                      }
                    >
                      Explore resume intelligence{" "}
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
                      Compare your skills with job requirements and
                      identify practical learning gaps.
                    </p>

                    <button
                      className="insight-action"
                      onClick={() => selectSection("Job Matching")}
                    >
                      Explore job matching <ArrowRight size={16} />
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
          ) : (
            <section className="feature-page">
              <div className="eyebrow">
                <span className="eyebrow-line" />
                CAREERAI WORKSPACE
              </div>

              <h1>{active}</h1>

              <p className="feature-intro">
                {active === "Find Jobs"
                  ? "Explore job opportunities within Bengaluru."
                  : active === "Internships"
                    ? "Explore early-career opportunities within Bengaluru."
                    : active === "Walk-in Interviews"
                      ? "Find in-person hiring announcements in Bengaluru."
                      : active === "Resume Intelligence"
                        ? "Understand your resume, skills and areas for improvement."
                        : active === "Job Matching"
                          ? "Compare your skills with the requirements of job opportunities."
                          : "Get help understanding your career options and next steps."}
              </p>

              <div className="feature-notice">
                <div className="notice-symbol">
                  <Sparkles size={20} />
                </div>

                <div>
                  <h3>Feature integration required</h3>
                  <p>
                    This screen is a redesigned frontend entry point.
                    Its live data and actions still need to be connected
                    to the existing CareerAI API.
                  </p>
                </div>
              </div>

              <button
                className="back-link"
                onClick={() => selectSection("Overview")}
              >
                <ArrowRight size={16} className="back-arrow" />
                Back to overview
              </button>
            </section>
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
                Explore opportunities, review your skills and prepare
                your next career move.
              </p>
            </div>
          )}

          <footer className="page-footer">
            <span>CAREERAI © 2026</span>
            <span>CAREER INTELLIGENCE · BENGALURU</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
