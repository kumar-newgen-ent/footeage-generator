import "server-only";

/**
 * Upload a buffer to EvoLink's own file storage (files-api.evolink.ai).
 * Files live on EvoLink's infrastructure so their video generation servers
 * can always access them — no external CDN accessibility issues.
 * Files expire after 72 hours (sufficient for video generation).
 */
export async function uploadToUploadThing(
  buffer,
  { name = "image.png", type = "image/png" } = {}
) {
  const apiKey = process.env.EVOLINK_API_KEY;
  if (!apiKey) throw new Error("EVOLINK_API_KEY is not configured");

  const base64Data = `data:${type};base64,${buffer.toString("base64")}`;

  const res = await fetch("https://files-api.evolink.ai/api/v1/files/upload/base64", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ base64_data: base64Data }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`EvoLink file upload failed (${res.status}): ${text}`);
  }

  const data = await res.json();
  const url = data?.data?.file_url;
  if (!url) throw new Error(`EvoLink file upload returned no URL: ${JSON.stringify(data)}`);

  return { url, key: data?.data?.file_id };
}
