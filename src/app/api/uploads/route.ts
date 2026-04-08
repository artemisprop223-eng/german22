import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";

import { maxWhisperUploadSizeBytes } from "@/lib/local-media";
import { getRequiredEnv } from "@/lib/server-env";

export const runtime = "nodejs";

const allowedUploadContentTypes = [
  "application/octet-stream",
  "audio/flac",
  "audio/m4a",
  "audio/mp3",
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "audio/x-m4a",
  "video/mp4",
  "video/mpeg",
  "video/ogg",
  "video/webm",
] as const;

export async function POST(request: Request): Promise<NextResponse> {
  getRequiredEnv(
    "BLOB_READ_WRITE_TOKEN",
    "BLOB_READ_WRITE_TOKEN is required for client uploads.",
  );

  const body = (await request.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith("uploads/")) {
          throw new Error("Invalid upload destination.");
        }

        return {
          addRandomSuffix: false,
          allowedContentTypes: [...allowedUploadContentTypes],
          maximumSizeInBytes: maxWhisperUploadSizeBytes,
          tokenPayload: JSON.stringify({}),
        };
      },
      onUploadCompleted: async () => {},
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Could not prepare the upload.",
      },
      { status: 400 },
    );
  }
}
