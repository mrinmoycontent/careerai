
import { useState } from "react";
import { careerAI } from "./lib/careerai";

type Props = {
  active: string;
};

export default function FeatureWorkspace({ active }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [skills, setSkills] = useState("");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);

  async function run(action: () => Promise<any>) {
    setLoading(true);
    setError("");
    setData(null);

    try {
      setData(await action());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  const isJobs = ["Find Jobs", "Internships", "Walk-in Interviews"].includes(active);

  return (
    <section className="feature-page">
      <div className="eyebrow">CAREERAI · BENGALURU</div>
      <h1>{active}</h1>

      {isJobs && (
        <>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search job title, company or skill"
          />
          <button onClick={() => run(() =>
            careerAI.jobs(
              active === "Internships" ? "internship" :
              active === "Walk-in Interviews" ? "walk-in" : "job",
              search
            )
          )}>
            Search opportunities
          </button>
        </>
      )}

      {active === "Resume Intelligence" && (
        <>
          <input
            type="file"
            accept=".pdf,.docx"
            onChange={e => setFile(e.target.files?.[0] || null)}
          />
          <button disabled={!file || loading} onClick={() =>
            file && run(() => careerAI.resumeSkills(file))
          }>
            Analyse resume skills
          </button>
        </>
      )}

      {active === "Job Matching" && (
        <>
          <textarea
            value={skills}
            onChange={e => setSkills(e.target.value)}
            placeholder="Enter skills separated by commas: Python, SQL, Excel"
          />
          <button disabled={!skills.trim() || loading} onClick={() =>
            run(() => careerAI.match(
              skills.split(",").map(s => s.trim()).filter(Boolean)
            ))
          }>
            Find matching jobs
          </button>
        </>
      )}

      {active === "AI Assistant" && (
        <>
          <textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            placeholder="Ask CareerAI about jobs, skills or your career..."
          />
          <button disabled={!message.trim() || loading} onClick={() =>
            run(() => careerAI.chat(message))
          }>
            Ask CareerAI
          </button>
        </>
      )}

      {loading && <p>Connecting to CareerAI API...</p>}
      {error && <p role="alert">API error: {error}</p>}

      {data && (
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {JSON.stringify(data, null, 2)}
        </pre>
      )}
    </section>
  );
}
