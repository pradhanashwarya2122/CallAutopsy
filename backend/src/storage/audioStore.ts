import fs from 'node:fs/promises';
import path from 'node:path';

import { query } from '../db/client.js';

// Where recordings live. Three places, chosen in this order:
//   s3 - any S3-compatible bucket, when STORAGE_S3_BUCKET is set (best once volume grows)
//   fs - a folder. Permanent only when it is on a volume: Railway announces one through RAILWAY_VOLUME_MOUNT_PATH
//   db - Postgres. The default in production without a bucket or volume, because the container's own disk is wiped on every deploy
// STORAGE_DRIVER overrides the choice.
const VOLUME = process.env.STORAGE_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH;
const production = process.env.NODE_ENV === 'production' || !!process.env.RAILWAY_ENVIRONMENT;
const asked = (process.env.STORAGE_DRIVER ?? '').toLowerCase();
const DRIVER = asked === 's3' || asked === 'db' ? asked
  : process.env.STORAGE_S3_BUCKET ? 's3'
  : asked === 'fs' && (VOLUME || !production) ? 'fs' // "fs" without a volume would lose every recording on the next deploy
  : VOLUME ? 'fs' : production ? 'db' : 'fs';
const LOCAL_BASE = VOLUME ? path.join(VOLUME, 'audio') : path.resolve(process.cwd(), 'storage', 'audio');
const DB_MAX_BYTES = (Number(process.env.DB_AUDIO_MAX_MB) || 400) * 1048576;

const TYPES: Record<string, string> = { mp3: 'audio/mpeg', wav: 'audio/wav', webm: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac' };
const typeOf = (ext: string) => TYPES[ext] ?? 'application/octet-stream';

export class StorageFull extends Error {}

interface Driver {
  saveInput(callId: string, buf: Buffer, ext: string): Promise<string>;
  saveTts(callId: string, buf: Buffer): Promise<string>;
  read(callId: string, kind: 'input' | 'tts'): Promise<{ buf: Buffer; contentType: string } | null>;
  remove(callId: string): Promise<void>;
}

// ---------- filesystem driver ----------
const fsDriver: Driver = {
  async saveInput(callId, buf, ext) {
    const dir = path.join(LOCAL_BASE, callId);
    await fs.mkdir(dir, { recursive: true });
    const p = path.join(dir, `input.${ext}`);
    await fs.writeFile(p, buf);
    return p;
  },
  async saveTts(callId, buf) {
    const dir = path.join(LOCAL_BASE, callId);
    await fs.mkdir(dir, { recursive: true });
    const p = path.join(dir, 'tts.mp3');
    await fs.writeFile(p, buf);
    return p;
  },
  async read(callId, kind) {
    const dir = path.join(LOCAL_BASE, callId);
    try {
      if (kind === 'tts') {
        const buf = await fs.readFile(path.join(dir, 'tts.mp3'));
        return { buf, contentType: 'audio/mpeg' };
      }
      const files = await fs.readdir(dir);
      const inputFile = files.find((f) => f.startsWith('input.'));
      if (!inputFile) return null;
      const buf = await fs.readFile(path.join(dir, inputFile));
      const ext = inputFile.split('.').pop() ?? 'bin';
      return { buf, contentType: typeOf(ext) };
    } catch {
      return null;
    }
  },
  async remove(callId) {
    await fs.rm(path.join(LOCAL_BASE, path.basename(callId)), { recursive: true, force: true });
  },
};

// ---------- Postgres driver ----------
const dbPut = async (callId: string, kind: string, type: string, buf: Buffer) => {
  const { rows } = await query('SELECT COALESCE(SUM(size),0)::bigint AS n FROM audio_blobs');
  if (Number(rows[0].n) + buf.length > DB_MAX_BYTES) throw new StorageFull('Recording storage is full.');
  await query(
    `INSERT INTO audio_blobs (call_id, kind, content_type, bytes, size) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (call_id, kind) DO UPDATE SET content_type=$3, bytes=$4, size=$5`,
    [callId, kind, type, buf, buf.length],
  );
  return `db:${callId}/${kind}`;
};
const dbDriver: Driver = {
  saveInput: (callId, buf, ext) => dbPut(callId, 'input', typeOf(ext), buf),
  saveTts: (callId, buf) => dbPut(callId, 'tts', 'audio/mpeg', buf),
  async read(callId, kind) {
    const { rows } = await query('SELECT bytes, content_type FROM audio_blobs WHERE call_id=$1 AND kind=$2', [callId, kind]);
    return rows[0] ? { buf: rows[0].bytes, contentType: rows[0].content_type } : fsDriver.read(callId, kind); // recordings from before the switch
  },
  async remove(callId) {
    await query('DELETE FROM audio_blobs WHERE call_id=$1', [callId]);
    await fsDriver.remove(callId);
  },
};

// ---------- S3-compatible driver (lazy-loaded so fs users don't need the dep) ----------
let s3DriverInstance: Driver | null = null;
async function s3Driver(): Promise<Driver> {
  if (s3DriverInstance) return s3DriverInstance;
  const bucket = process.env.STORAGE_S3_BUCKET;
  const region = process.env.STORAGE_S3_REGION ?? 'auto';
  const endpoint = process.env.STORAGE_S3_ENDPOINT;
  const accessKey = process.env.STORAGE_S3_ACCESS_KEY;
  const secretKey = process.env.STORAGE_S3_SECRET_KEY;
  if (!bucket || !accessKey || !secretKey) {
    throw new Error('STORAGE_DRIVER=s3 requires STORAGE_S3_BUCKET / STORAGE_S3_ACCESS_KEY / STORAGE_S3_SECRET_KEY');
  }
  // dynamic import so the SDK is optional
  const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectsCommand, ListObjectsV2Command } = await import('@aws-sdk/client-s3');
  const client = new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
    forcePathStyle: !!endpoint, // needed for R2/MinIO
  });
  const put = async (key: string, buf: Buffer, contentType: string) => {
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: buf, ContentType: contentType }));
    return `s3://${bucket}/${key}`;
  };
  const get = async (key: string): Promise<Buffer | null> => {
    try {
      const r = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      const chunks: Buffer[] = [];
      for await (const c of r.Body as AsyncIterable<Uint8Array>) chunks.push(Buffer.from(c));
      return Buffer.concat(chunks);
    } catch {
      return null;
    }
  };
  s3DriverInstance = {
    async saveInput(callId, buf, ext) {
      const key = `audio/${callId}/input.${ext}`;
      return put(key, buf, typeOf(ext));
    },
    async saveTts(callId, buf) {
      return put(`audio/${callId}/tts.mp3`, buf, 'audio/mpeg');
    },
    async read(callId, kind) {
      if (kind === 'tts') {
        const buf = await get(`audio/${callId}/tts.mp3`);
        return buf ? { buf, contentType: 'audio/mpeg' } : null;
      }
      for (const ext of ['wav', 'mp3', 'webm', 'ogg', 'm4a', 'mp4', 'flac', 'aac', 'oga', 'bin']) {
        const buf = await get(`audio/${callId}/input.${ext}`);
        if (buf) {
          return { buf, contentType: typeOf(ext) };
        }
      }
      return null;
    },
    async remove(callId) {
      const list = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: `audio/${callId}/` }));
      const keys = (list.Contents ?? []).map((o) => ({ Key: o.Key! }));
      if (!keys.length) return;
      const r = await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys } }));
      if (r.Errors?.length) throw new Error(`could not delete ${r.Errors.length} audio file(s)`);
    },
  };
  return s3DriverInstance;
}

async function driver(): Promise<Driver> {
  if (DRIVER === 's3') return s3Driver();
  if (DRIVER === 'db') return dbDriver;
  return fsDriver;
}

export async function saveInputAudio(callId: string, buf: Buffer, ext = 'bin'): Promise<string> {
  return (await driver()).saveInput(callId, buf, ext);
}

export async function saveTtsAudio(callId: string, buf: Buffer): Promise<string> {
  return (await driver()).saveTts(callId, buf);
}

export async function readAudio(callId: string, kind: 'input' | 'tts') {
  return (await driver()).read(callId, kind);
}

export async function removeAudio(callId: string): Promise<void> {
  await (await driver()).remove(callId);
}

export function currentDriver() {
  return DRIVER;
}
