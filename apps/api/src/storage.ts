import { Inject, Injectable } from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { Database, one } from '@darb/database';
import { type Actor, day } from '@darb/shared';
import { z } from 'zod';
import { audit, fail, limit, parse, required } from './common';
import { organizationAccess } from './operator';

function bucket() {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION } = process.env;
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) fail(503, 'storage_unavailable');
  return { name: S3_BUCKET, client: new S3Client({ endpoint: S3_ENDPOINT, region: S3_REGION ?? 'auto',
    forcePathStyle: true, credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY } }) };
}

@Injectable()
export class Documents {
  constructor(@Inject(Database) private readonly db: Database) {}

  async upload(actor: Actor, org: string, payload: unknown) {
    await organizationAccess(this.db.pool, actor, org);
    await limit(this.db.pool, `upload:${actor.id}`, 12, 3600);
    const input = parse(z.object({ name: z.string().trim().min(1).max(120), data: z.base64().max(7_000_000), expiresOn: day.optional() }), payload);
    const bytes = Buffer.from(input.data, 'base64');
    if (bytes.length > 5 * 1024 * 1024) fail(413, 'file_too_large');
    const media = bytes.subarray(0, 8).toString('hex');
    const type = media.startsWith('89504e470d0a1a0a') ? 'image/png' : media.startsWith('ffd8ff') ? 'image/jpeg' : null;
    if (!type) fail(400, 'file_type_unavailable');
    const { client, name } = bucket();
    const key = `operator-documents/${org}/${randomUUID()}`;
    await client.send(new PutObjectCommand({ Bucket: name, Key: key, Body: bytes,
      ContentType: 'application/octet-stream', ContentDisposition: 'attachment', CacheControl: 'private, no-store' }),
    { abortSignal: AbortSignal.timeout(15000) });
    try {
      return await this.db.transaction(async tx => {
        await organizationAccess(tx, actor, org);
        const row = await one<{ id: string }>(tx, `INSERT INTO documents (organization_id,uploaded_by,object_key,source_name,content_type,expires_at)
          VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [org, actor.id, key, input.name, type, input.expiresOn ?? null]);
        await audit(tx, actor.id, 'document_uploaded', row?.id);
        return row;
      });
    } catch (error) {
      await client.send(new DeleteObjectCommand({ Bucket: name, Key: key }), { abortSignal: AbortSignal.timeout(5000) }).catch(() => undefined);
      throw error;
    }
  }

  async download(actor: Actor, id: string, org?: string) {
    if (org) await organizationAccess(this.db.pool, actor, org);
    const row = required(await one<{ object_key: string; content_type: string }>(this.db.pool,
      'SELECT object_key,content_type FROM documents WHERE id=$1 AND ($2::uuid IS NULL OR organization_id=$2)', [id, org ?? null]));
    await audit(this.db.pool, actor.id, 'document_download', id);
    const { client, name } = bucket();
    const filename = row.content_type === 'image/png' ? 'document.png' : 'document.jpg';
    const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: name, Key: row.object_key,
      ResponseContentType: 'application/octet-stream', ResponseContentDisposition: `attachment; filename="${filename}"` }), { expiresIn: 45 });
    return { url };
  }
}
