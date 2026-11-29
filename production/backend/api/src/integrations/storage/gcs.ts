import { Storage } from "@google-cloud/storage";
import type { AppConfig } from "@sonrat/config";
import { ConfigurationError, ProviderError } from "@sonrat/shared";
import type { ObjectStorage, PutObjectInput } from "./types.js";

/** Private Google Cloud Storage adapter. Authentication uses Application Default Credentials. */
export function createGcsStorage(config: AppConfig): ObjectStorage {
  const bucketName = config.OBJECT_STORAGE_BUCKET;
  if (!bucketName) {
    throw new ConfigurationError("GCS storage requires OBJECT_STORAGE_BUCKET");
  }

  const client = new Storage({
    projectId: config.GCS_PROJECT_ID,
  });
  const bucket = client.bucket(bucketName);
  const file = (key: string) => bucket.file(key);

  return {
    async putObject(input: PutObjectInput) {
      const body = typeof input.body === "string" ? Buffer.from(input.body) : Buffer.from(input.body);
      try {
        await file(input.key).save(body, {
          resumable: false,
          contentType: input.contentType,
          metadata: {
            cacheControl: "private, max-age=0, no-store",
            metadata: input.metadata,
          },
        });
        return { key: input.key };
      } catch (error) {
        throw new ProviderError("Google Cloud Storage upload failed", { cause: String(error) });
      }
    },

    async getObject(key: string) {
      try {
        const [body] = await file(key).download();
        const [metadata] = await file(key).getMetadata();
        return {
          body,
          contentType: metadata.contentType ?? "application/octet-stream",
        };
      } catch (error) {
        throw new ProviderError("Google Cloud Storage download failed", { cause: String(error) });
      }
    },

    async deleteObject(key: string) {
      await file(key).delete({ ignoreNotFound: true });
    },

    async exists(key: string) {
      const [exists] = await file(key).exists();
      return exists;
    },

    async getSignedUrl(key: string, expiresSeconds = 300) {
      const [url] = await file(key).getSignedUrl({
        version: "v4",
        action: "read",
        expires: Date.now() + expiresSeconds * 1000,
      });
      return url;
    },
  };
}
