"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ProjectProvider, useProject } from "@/lib/ProjectContext";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { UploadToFootageDashboard } from "@/components/dashboard/UploadToFootageDashboard";
import { QuickGenerateDashboard } from "@/components/quickGenerate/QuickGenerateDashboard";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { PROJECT_TYPE } from "@/lib/constants";

/* Reads project type from context (after load) and dispatches to the correct dashboard. */
function DashboardRouter() {
  const { project, loading, error, reload } = useProject();

  useEffect(() => {
    if (!project) return;
    const suffix =
      project.type === PROJECT_TYPE.UPLOAD_TO_FOOTAGE
        ? "Upload to Footage"
        : project.type === PROJECT_TYPE.QUICK_GENERATE
        ? "Quick Generate"
        : "Footage Generator";
    document.title = `${project.name} — ${suffix}`;
    return () => { document.title = "Footage Generator"; };
  }, [project?.name, project?.type]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center gap-3 bg-navy-950 text-slate-400">
        <Spinner size={22} className="text-teal-400" /> Loading project…
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-navy-950">
        <p className="text-sm text-red-300">Couldn&apos;t load this project.</p>
        <p className="max-w-md text-center text-xs text-slate-500">{error}</p>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={reload}>
            Retry
          </Button>
          <Link href="/">
            <Button variant="ghost">Back to home</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (project.type === PROJECT_TYPE.UPLOAD_TO_FOOTAGE) {
    return <UploadToFootageDashboard />;
  }
  if (project.type === PROJECT_TYPE.QUICK_GENERATE) {
    return <QuickGenerateDashboard />;
  }
  return <Dashboard />;
}

export default function ProjectPage({ params }) {
  return (
    <ProjectProvider projectId={params.projectId}>
      <DashboardRouter />
    </ProjectProvider>
  );
}
