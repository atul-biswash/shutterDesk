import "server-only";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const UPLOAD_URL_TTL_SECONDS = 15 * 60;
export const DOWNLOAD_URL_TTL_SECONDS = 60 * 60;
export const PREVIEW_URL_TTL_SECONDS = 6 * 60 * 60;
const DELETE_BATCH_SIZE = 1000;

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicUrl: string | null;
  endpoint: string | null;
};

export class StorageNotConfiguredError extends Error {}

const readConfig = (): R2Config | null => {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET_NAME?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  const publicUrl = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "");
  const endpoint = process.env.R2_ENDPOINT?.trim().replace(/\/+$/, "");
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    publicUrl: publicUrl || null,
    endpoint: endpoint || null,
  };
};

let cached: { client: S3Client; config: R2Config } | null = null;

const connection = () => {
  if (cached) return cached;
  const config = readConfig();
  if (!config) {
    throw new StorageNotConfiguredError("Photo storage is not configured.");
  }
  const client = new S3Client({
    region: "auto",
    endpoint: config.endpoint ?? `https://${config.accountId}.r2.cloudflarestorage.com`,
    forcePathStyle: config.endpoint !== null,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  cached = { client, config };
  return cached;
};

export const isR2Configured = () => readConfig() !== null;

const asciiFilename = (filename: string) =>
  filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "photo.jpg";

const contentDisposition = (filename: string) =>
  `attachment; filename="${asciiFilename(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`;

export async function createPresignedUploadUrl({
  key,
  contentType,
  contentLength,
}: {
  key: string;
  contentType: string;
  contentLength: number;
}) {
  const { client, config } = connection();
  return getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
    }),
    {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
      signableHeaders: new Set(["content-type", "content-length"]),
    }
  );
}

export async function createPresignedDownloadUrl({
  key,
  filename,
  expiresIn = DOWNLOAD_URL_TTL_SECONDS,
}: {
  key: string;
  filename: string;
  expiresIn?: number;
}) {
  const { client, config } = connection();
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: key,
      ResponseContentDisposition: contentDisposition(filename),
    }),
    { expiresIn }
  );
}

export async function getPreviewUrl(key: string) {
  const { client, config } = connection();
  if (config.publicUrl) {
    return `${config.publicUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }
  return getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: config.bucket, Key: key }),
    { expiresIn: PREVIEW_URL_TTL_SECONDS }
  );
}

export async function getObjectSize(key: string): Promise<number | null> {
  const { client, config } = connection();
  try {
    const head = await client.send(
      new HeadObjectCommand({ Bucket: config.bucket, Key: key })
    );
    return typeof head.ContentLength === "number" ? head.ContentLength : null;
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } })
      .$metadata?.httpStatusCode;
    if (status === 404) return null;
    throw e;
  }
}

export async function deleteR2Objects(keys: string[]): Promise<number> {
  const unique = Array.from(new Set(keys.filter(Boolean)));
  if (unique.length === 0) return 0;
  const { client, config } = connection();
  let deleted = 0;

  for (let i = 0; i < unique.length; i += DELETE_BATCH_SIZE) {
    const batch = unique.slice(i, i + DELETE_BATCH_SIZE);
    const response = await client.send(
      new DeleteObjectsCommand({
        Bucket: config.bucket,
        Delete: {
          Objects: batch.map((Key) => ({ Key })),
          Quiet: true,
        },
      })
    );
    const errors = response.Errors ?? [];
    if (errors.length > 0) {
      throw new Error(
        `Failed to delete ${errors.length} storage object(s): ${errors[0]?.Code ?? "unknown error"}`
      );
    }
    deleted += batch.length;
  }

  return deleted;
}
