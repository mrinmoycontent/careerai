
import { useState } from "react";
import {
  Activity, ArrowRight, BriefcaseBusiness, BrainCircuit,
  FileSearch, FileText, GraduationCap, LayoutDashboard,
  MessageSquare, Search, Settings, Sparkles, Target,
  UploadCloud, Users, MapPin, Menu, X
} from "lucide-react";

const navigation = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "AI Assistant", icon: MessageSquare },
  { name: "Resume Intelligence", icon: FileSearch },
  { name: "Find Jobs", icon: BriefcaseBusiness },
  { name: "Internships", icon: GraduationCap },
  { name: "Walk-in Interviews", icon: Users },
  { name: "Job Matching", icon: Target },
];

function App() {
  const [active, setActive] = useState("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);

  const stats = [
    { label: "Jobs collected", value: "122", icon: BriefcaseBusiness },
    { label: "Internship candidates", value: "2", icon: GraduationCap },
    { label: "Walk-in listings", value: "Pending", icon: Users },
    { label: "AI assistant", value: "Ready", icon: BrainCircuit },
  ];

  return (
    <div className="min-h-screen bg-[#f6f8fc] text-slate-900">
      {mobileMenu && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileMenu(false)}
        />
      )}

      <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[#101b35] text-white transition-transform lg:translate-x-0 ${mobileMenu ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-20 items-center justify-between border-b border-white/10 px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500">
              <BrainCircuit size={23} />
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight">CareerAI</div>
              <div className="text-xs text-slate-400">Career intelligence</div>
            </div>
          </div>
          <button className="lg:hidden" onClick={() => setMobileMenu(false)}>
            <X size={20} />
          </button>
        </div>

        <div className="px-4 pt-7">
          <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
            Workspace
          </p>
          <nav className="space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon;
              const selected = active === item.name;

              return (
                <button
                  key={item.name}
                  onClick={() => {
                    setActive(item.name);
                    setMobileMenu(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition ${
                    selected
                      ? "bg-indigo-500 text-white shadow-lg shadow-indigo-950/30"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon size={18} />
                  <span>{item.name}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto border-t border-white/10 p-5">
          <button
            onClick={() => setActive("Settings")}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-300 hover:bg-white/10"
          >
            <Settings size={18} />
            Settings
          </button>
          <div className="mt-4 rounded-xl bg-white/5 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
              <Sparkles size={14} />
              Open-source project
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">
              Career intelligence designed to make opportunities easier to find.
            </p>
          </div>
        </div>
      </aside>

      <main className="min-h-screen lg:ml-64">
        <header className="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur md:px-9">
          <div className="flex items-center gap-3">
            <button
              className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
              onClick={() => setMobileMenu(true)}
            >
              <Menu size={21} />
            </button>
            <div>
              <p className="text-xs text-slate-500">CareerAI workspace</p>
              <h1 className="text-lg font-bold">{active}</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Development environment
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
              C
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-7xl space-y-8 px-5 py-8 md:px-9">
          <section className="relative overflow-hidden rounded-3xl bg-[#182747] p-7 text-white md:p-10">
            <div className="relative z-10 max-w-2xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-300/20 bg-indigo-400/10 px-3 py-1.5 text-xs font-medium text-indigo-200">
                <Sparkles size={14} />
                Your career intelligence workspace
              </div>
              <h2 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
                Make your next career move with confidence.
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-7 text-slate-300">
                Explore Bengaluru opportunities, understand your skills,
                improve your resume and prepare for your next interview.
              </p>
              <button
                onClick={() => setActive("AI Assistant")}
                className="mt-7 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#182747] transition hover:bg-indigo-50"
              >
                Talk to CareerAI <ArrowRight size={16} />
              </button>
            </div>
            <div className="pointer-events-none absolute -right-16 -top-24 h-80 w-80 rounded-full border border-white/10" />
            <div className="pointer-events-none absolute -right-4 -bottom-36 h-96 w-96 rounded-full border border-white/10" />
            <BrainCircuit className="absolute bottom-8 right-10 hidden text-indigo-300/20 md:block" size={150} strokeWidth={1} />
          </section>

          <section>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Your workspace</h3>
                <p className="mt-1 text-sm text-slate-500">Current development data</p>
              </div>
              <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-500">
                Bengaluru only
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-slate-500">{stat.label}</span>
                      <div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-600">
                        <Icon size={19} />
                      </div>
                    </div>
                    <div className="mt-4 text-2xl font-bold">{stat.value}</div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-violet-50 p-3 text-violet-600">
                  <FileText size={22} />
                </div>
                <div>
                  <h3 className="font-bold">Resume Intelligence</h3>
                  <p className="mt-1 text-xs text-slate-500">Understand and improve your resume</p>
                </div>
              </div>

              <label className="mt-6 flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center transition hover:border-indigo-300 hover:bg-indigo-50/40">
                <UploadCloud size={28} className="text-indigo-500" />
                <span className="mt-3 text-sm font-semibold">Choose your resume</span>
                <span className="mt-1 text-xs text-slate-500">PDF or DOCX · Maximum 5 MB</span>
                <input
                  type="file"
                  accept=".pdf,.docx"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) {
                      alert("Resume selected. Upload integration is the next step.");
                    }
                  }}
                />
              </label>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600">
                  <Search size={22} />
                </div>
                <div>
                  <h3 className="font-bold">Discover opportunities</h3>
                  <p className="mt-1 text-xs text-slate-500">Explore opportunities in Bengaluru</p>
                </div>
              </div>

              <div className="mt-6 space-y-3">
                {[
                  { title: "Full-time jobs", desc: "Explore collected Bengaluru vacancies", icon: BriefcaseBusiness },
                  { title: "Internships", desc: "Find early-career opportunities", icon: GraduationCap },
                  { title: "Walk-in interviews", desc: "Find verified interview announcements", icon: MapPin },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      onClick={() => setActive(item.title === "Full-time jobs" ? "Find Jobs" : item.title === "Internships" ? "Internships" : "Walk-in Interviews")}
                      className="flex w-full items-center gap-3 rounded-xl border border-slate-100 p-3 text-left transition hover:border-indigo-200 hover:bg-indigo-50/40"
                    >
                      <Icon size={19} className="text-indigo-600" />
                      <div className="flex-1">
                        <div className="text-sm font-semibold">{item.title}</div>
                        <div className="mt-1 text-xs text-slate-500">{item.desc}</div>
                      </div>
                      <ArrowRight size={16} className="text-slate-400" />
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-amber-50 p-3 text-amber-600">
                <Activity size={21} />
              </div>
              <div>
                <h3 className="font-bold">Development status</h3>
                <p className="mt-1 text-xs text-slate-500">CareerAI feature integration</p>
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                "Resume extraction",
                "Skill detection",
                "Job collection",
                "Resume matching",
                "AI chat backend",
                "Frontend integration",
              ].map((feature, index) => (
                <div key={feature} className="flex items-center gap-2 text-sm">
                  <span className={`h-2 w-2 rounded-full ${index < 5 ? "bg-emerald-500" : "bg-amber-400"}`} />
                  <span className="text-slate-600">{feature}</span>
                </div>
              ))}
            </div>
            <p className="mt-5 text-xs leading-5 text-slate-400">
              This dashboard currently displays development information.
              Live API connections and verified vacancy status will be integrated separately.
            </p>
          </section>

          <footer className="pb-4 text-center text-xs text-slate-400">
            CareerAI · Open-source career intelligence · Bengaluru
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
