import JSZip from "jszip";
import { listClips, getProject } from "@/lib/store";
import { downloadBuffer } from "@/lib/storage";
import { fail } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// GET /api/projects/:projectId/export?mode=videos|both&resolution=source
// Also accepts POST for backwards compat. Query params take precedence.
// Returns a .zip named by scene labels; files are at source quality.
export async function GET(req, { params }) {
  return exportHandler(req, params);
}

export async function POST(req, { params }) {
  return exportHandler(req, params);
}

async function exportHandler(req, params) {
  try {
    const { projectId } = params;
    const url = new URL(req.url);
    const mode = url.searchParams.get("mode") || "both";

    const project = await getProject(projectId);
    if (!project) return fail("Project not found", 404);
    const projectName = (project.name || "project").replace(/[^\w-]+/g, "_");

    const clips = await listClips(projectId);
    const zip = new JSZip();
    let added = 0;
    let index = 1;
    const usedNames = new Set();

    for (const clip of clips) {
      // Name files by the scene label with spaces replaced by underscores —
      // e.g. "Scene 1 Introduction" -> "Scene_1_Introduction.mp4". No random IDs.
      const base =
        (clip.sceneLabel || `Scene ${index}`)
          .trim()
          .replace(/\s+/g, "_")
          .replace(/[^\w-]+/g, "") || `Scene_${index}`;
      // Keep names unique so duplicate labels don't overwrite each other.
      let name = base;
      let n = 2;
      while (usedNames.has(name)) name = `${base}_${n++}`;
      usedNames.add(name);

      // upload_footage clips store the source image in sourceImageGcsPath (not approvedImageGcsPath).
      const isUploadFootage = !!clip.sourceImageGcsPath;

      if (clip.approvedVideoGcsPath) {
        try {
          const videoFilename = isUploadFootage ? `${name}_video.mp4` : `${name}.mp4`;
          zip.file(videoFilename, await downloadBuffer(clip.approvedVideoGcsPath));
          added++;
        } catch (e) {
          console.error("export video failed", clip.id, e.message);
        }
      }
      if (mode === "both") {
        if (isUploadFootage && clip.sourceImageGcsPath) {
          try {
            const ext = clip.sourceImageGcsPath.split(".").pop().toLowerCase() || "png";
            zip.file(`${name}_source.${ext}`, await downloadBuffer(clip.sourceImageGcsPath));
            added++;
          } catch (e) {
            console.error("export source image failed", clip.id, e.message);
          }
        } else if (!isUploadFootage && clip.approvedImageGcsPath) {
          try {
            zip.file(`${name}.png`, await downloadBuffer(clip.approvedImageGcsPath));
            added++;
          } catch (e) {
            console.error("export image failed", clip.id, e.message);
          }
        }
      }
      index++;
    }

    if (!added) return fail("No approved media to export yet", 400);

    const content = await zip.generateAsync({ type: "nodebuffer" });
    return new Response(content, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${projectName}_footage.zip"`,
      },
    });
  } catch (err) {
    console.error("[export]", err);
    return fail(err?.message || "Export failed", 500);
  }
}
