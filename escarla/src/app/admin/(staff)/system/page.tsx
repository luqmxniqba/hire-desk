import type { Metadata } from "next";
import { Notice } from "@/components/ui/notice";
import { TimeAgo } from "@/components/ui/time-ago";
import { RunJob } from "@/features/admin/audit-check";
import { readHealth } from "@/features/admin/health";
import { jobs as jobNames } from "@/features/admin/labels";
import { PageTitle, Section, State, Table } from "@/features/admin/ui";
import { isDemo } from "@/server/env";
import { requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "System" };

export default async function SystemPage() {
  const viewer = await requireStaff("system.read");
  const { checks, jobs, scheduled } = await readHealth(viewer);
  return (
    <>
      <PageTitle title="System">Whether everything Escarla depends on is answering, and when its regular work last ran.</PageTitle>
      <Table
        label="Services"
        columns={[{ label: "Service" }, { label: "State" }, { label: "Detail", className: "sm:min-w-64" }]}
        rows={checks.map((check) => ({
          key: check.name,
          cells: [<span key="n" className="font-medium">{check.name}</span>, <State key="s" tone={check.tone}>{check.state}</State>, <span key="d" className="text-muted">{check.detail}</span>],
        }))}
      />
      <Section title="Regular work" className="mt-16">
        {scheduled ? null : (
          <Notice tone={isDemo() ? "neutral" : "danger"} className="mb-8" title="Nothing is scheduled">
            {isDemo() ? "Nobody calls these in the demonstration, so run any of them by hand." : "Set CRON_SECRET and a schedule, or memberships won’t renew and old records won’t be deleted."}
          </Notice>
        )}
        <Table
          label="Regular work"
          columns={[{ label: "What", className: "sm:min-w-56" }, { label: "Best run every" }, { label: "Last run" }, { label: "How it went", className: "sm:min-w-48" }, { label: "Run", end: true, action: true }]}
          rows={jobs.map(({ job, at, ok, detail, late, running }) => ({
            key: job,
            cells: [
              <span key="n"><span className="font-medium">{jobNames[job]!.name}</span><span className="type-small block text-muted">{jobNames[job]!.about}</span></span>,
              jobNames[job]!.every,
              at ? <TimeAgo key="t" at={at.toISOString()} /> : <span key="t" className="text-muted">Never</span>,
              at ? <State key="s" tone={running ? "neutral" : ok === false ? "danger" : late ? "caution" : "positive"} className="whitespace-normal">{running ? "Running" : `${detail}${late ? ". Late." : ""}`}</State> : "",
              <RunJob key="r" job={job} />,
            ],
          }))}
        />
      </Section>
    </>
  );
}
