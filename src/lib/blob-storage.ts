import "server-only";

import { del, put } from "@vercel/blob";

import { getRequiredEnv } from "@/lib/server-env";

type PutPublicBlobInput = {
  body: ArrayBuffer | Blob | Buffer | File;
  contentType?: string;
  pathname: string;
};

function ensureBlobConfigured(): void {
  getRequiredEnv(
    "BLOB_READ_WRITE_TOKEN",
    "BLOB_READ_WRITE_TOKEN is required for media storage on Vercel Blob.",
  );
}

export async function putPublicBlob({
  body,
  contentType,
  pathname,
}: PutPublicBlobInput) {
  ensureBlobConfigured();

  return put(pathname, body, {
    access: "public",
    addRandomSuffix: false,
    contentType,
  });
}

export async function deleteBlobIfPresent(
  urlOrPathname: string | null | undefined,
): Promise<boolean> {
  if (!urlOrPathname) {
    return false;
  }

  ensureBlobConfigured();

  try {
    await del(urlOrPathname);
    return true;
  } catch (error) {
    console.error(`Failed to delete blob "${urlOrPathname}".`, error);
    return false;
  }
}
