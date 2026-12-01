import {
  BOT_DESCRIPTOR_PATH,
  MAX_DESCRIPTOR_BYTES,
  parseBotDescriptor,
} from '../../core/src/bots/descriptor.js';
import { removeMarketAvatar } from './avatars.js';
import { removeUploadedSkill } from './skill-uploads.js';
import type { D1Database } from './d1.js';
import type { R2Bucket } from './r2.js';
import { MAX_README_LENGTH } from './repositories.js';
import {
  contentMatchesKind,
  imageContentType,
  isUploadPath,
  MAX_BOTS_PER_ACCOUNT,
  MAX_REPLACEMENTS_PER_HOUR,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILE_BYTES,
  MAX_UPLOAD_FILES,
  sha256Hex,
  uploadFileKind,
  uploadFileType,
  type UploadFileKind,
  type UploadFileType,
} from './upload-files.js';

export const MAX_AUTHOR_NAME_LENGTH = 40;
export const MAX_AUTHOR_AVATAR_BYTES = 1024 * 1024;
const AVATAR_TYPES = [
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['webp', 'image/webp'],
] as const;
const AVATAR_FILE = /^[a-f0-9]{64}\.(png|jpg|webp)$/u;
export const PENDING_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
const REPLACEMENT_WINDOW_MS = 60 * 60 * 1000;

const AUTHOR_ID_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
const AUTHOR_ID_LENGTH = 6;
const SHA256 = /^[a-f0-9]{64}$/u;

export interface Author {
  id: string;
  name: string;
  termsAcceptedAt: string | null;
  avatar: string | null;
}

export interface UploadedFile {
  path: string;
  size: number;
  kind: UploadFileKind;
}

export type UploadRefusal =
  | 'author-required'
  | 'terms-required'
  | 'invalid-author-name'
  | 'invalid-upload'
  | 'invalid-path'
  | 'duplicate-path'
  | 'file-type-refused'
  | 'file-too-large'
  | 'too-many-files'
  | 'too-large'
  | 'bot-limit'
  | 'upload-not-found'
  | 'file-not-in-upload'
  | 'file-mismatch'
  | 'files-missing'
  | 'bot-not-found'
  | 'replace-limit'
  | 'avatar-type-refused'
  | 'avatar-too-large';

export const UPLOAD_REFUSAL_STATUS: Record<UploadRefusal, number> = {
  'author-required': 409,
  'terms-required': 400,
  'invalid-author-name': 400,
  'invalid-upload': 400,
  'invalid-path': 400,
  'duplicate-path': 400,
  'file-type-refused': 415,
  'file-too-large': 413,
  'too-many-files': 413,
  'too-large': 413,
  'bot-limit': 409,
  'upload-not-found': 404,
  'file-not-in-upload': 404,
  'file-mismatch': 422,
  'files-missing': 409,
  'bot-not-found': 404,
  'replace-limit': 429,
  'avatar-type-refused': 415,
  'avatar-too-large': 413,
};

export type UploadResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: UploadRefusal; path?: string };

interface AuthorRow {
  account: string;
  author_id: string;
  display_name: string;
  terms_accepted_at: string | null;
  avatar: string | null;
}

interface UploadRow {
  upload_id: string;
  account: string;
  bot_id: string;
  presentation: string;
  created_at: string;
  replaces: string | null;
}

interface Presentation {
  displayName: string;
  bio: string | null;
  tags: string[];
}

function random(alphabet: string, length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('');
}

function authorFromRow(row: AuthorRow): Author {
  return {
    id: row.author_id,
    name: row.display_name,
    termsAcceptedAt: row.terms_accepted_at,
    avatar: row.avatar,
  };
}

export function authorAvatarKey(authorId: string, file: string): string {
  return `authors/${authorId}/${file}`;
}

function avatarKeyOf(url: string | null): string | undefined {
  const match = url === null ? null : /\/v1\/authors\/([^/]+)\/avatar\/([^/]+)$/u.exec(url);
  return match === null ? undefined : authorAvatarKey(match[1]!, match[2]!);
}

function refuse<T>(code: UploadRefusal, path?: string): UploadResult<T> {
  return path === undefined ? { ok: false, code } : { ok: false, code, path };
}

export function fileKey(botId: string, path: string): string {
  return `bots/${botId}/${path}`;
}

function parsePresentation(input: Record<string, unknown>): Presentation | undefined {
  const descriptor = parseBotDescriptor(
    JSON.stringify({ name: input['displayName'], bio: input['bio'], tags: input['tags'] }),
  );
  if (descriptor?.name === undefined) return undefined;
  if (input['bio'] !== undefined && input['bio'] !== null && descriptor.bio === undefined)
    return undefined;
  if (input['tags'] !== undefined && descriptor.tags === undefined) return undefined;
  return {
    displayName: descriptor.name,
    bio: descriptor.bio ?? null,
    tags: descriptor.tags ?? [],
  };
}

export interface Uploads {
  author(account: string): Promise<Author | null>;
  saveAuthor(
    account: string,
    input: { displayName: unknown; acceptTerms: unknown },
  ): Promise<UploadResult<Author>>;
  saveAvatar(
    account: string,
    bytes: Uint8Array<ArrayBuffer>,
    origin: string,
  ): Promise<UploadResult<Author>>;
  removeAvatar(account: string): Promise<UploadResult<Author>>;
  readAvatar(
    authorId: string,
    file: string,
  ): Promise<{ bytes: ArrayBuffer; contentType: string } | undefined>;
  begin(
    account: string,
    input: Record<string, unknown>,
  ): Promise<UploadResult<{ id: string; botId: string }>>;
  putFile(
    account: string,
    uploadId: string,
    path: string,
    bytes: Uint8Array<ArrayBuffer>,
  ): Promise<UploadResult<{ path: string }>>;
  publish(account: string, uploadId: string, origin: string): Promise<UploadResult<string>>;
  remove(account: string, botId: string): Promise<boolean>;
  removeAccount(account: string): Promise<void>;
  files(botId: string): Promise<UploadedFile[]>;
  readFile(
    botId: string,
    path: string,
  ): Promise<{ bytes: ArrayBuffer; contentType: string } | undefined>;
  readText(botId: string, path: string): Promise<UploadedText | null | undefined>;
}

export interface UploadedText {
  path: string;
  size: number;
  type: UploadFileType;
  text: string;
}

export function createUploads(deps: {
  db: D1Database;
  bucket: R2Bucket;
  now: () => Date;
}): Uploads {
  const { db, bucket } = deps;

  const author = async (account: string) => {
    const row = await db
      .prepare('SELECT * FROM authors WHERE account = ?')
      .bind(account)
      .first<AuthorRow>();
    return row === null ? null : authorFromRow(row);
  };

  const upload = (account: string, uploadId: string) =>
    db
      .prepare('SELECT * FROM uploads WHERE upload_id = ? AND account = ?')
      .bind(uploadId, account)
      .first<UploadRow>();

  const discardBotFiles = async (botId: string) => {
    const { results } = await db
      .prepare('SELECT path FROM uploaded_files WHERE bot_id = ? AND stored = 1')
      .bind(botId)
      .all<{ path: string }>();
    for (let start = 0; start < results.length; start += 1000) {
      await bucket.delete(
        results.slice(start, start + 1000).map((row) => fileKey(botId, row.path)),
      );
    }
    await db.prepare('DELETE FROM uploaded_files WHERE bot_id = ?').bind(botId).run();
  };

  const discardStale = async (account: string) => {
    const cutoff = new Date(deps.now().getTime() - PENDING_UPLOAD_TTL_MS).toISOString();
    const { results } = await db
      .prepare('SELECT bot_id FROM uploads WHERE account = ? AND created_at < ?')
      .bind(account, cutoff)
      .all<{ bot_id: string }>();
    for (const row of results) {
      await discardBotFiles(row.bot_id);
      await db.prepare('DELETE FROM uploads WHERE bot_id = ?').bind(row.bot_id).run();
    }
  };

  const filesOf = async (botId: string) =>
    (
      await db
        .prepare(
          "SELECT COALESCE(files_id, node_id) AS files FROM indexed_repositories WHERE node_id = ? AND source = 'upload'",
        )
        .bind(botId)
        .first<{ files: string }>()
    )?.files;

  const owned = (account: string, botId: string) =>
    db
      .prepare(
        `SELECT node_id, COALESCE(files_id, node_id) AS files FROM indexed_repositories
         WHERE node_id = ? AND source = 'upload' AND author_account = ?`,
      )
      .bind(botId, account)
      .first<{ node_id: string; files: string }>();

  const discardPending = async (where: string, value: string) => {
    const { results } = await db
      .prepare(`SELECT upload_id, bot_id FROM uploads WHERE ${where} = ?`)
      .bind(value)
      .all<{ upload_id: string; bot_id: string }>();
    for (const row of results) {
      await discardBotFiles(row.bot_id);
      await db.prepare('DELETE FROM uploads WHERE upload_id = ?').bind(row.upload_id).run();
    }
  };

  const remove = async (account: string, botId: string) => {
    const row = await owned(account, botId);
    if (row === null) return false;
    await discardPending('replaces', botId);
    await discardBotFiles(row.files);
    await db.prepare('DELETE FROM reports WHERE node_id = ?').bind(botId).run();
    await db.prepare('DELETE FROM install_receipts WHERE bot_id = ?').bind(botId).run();
    await db.prepare('DELETE FROM indexed_repositories WHERE node_id = ?').bind(botId).run();
    return true;
  };

  const listedFile = (botId: string, path: string) =>
    db
      .prepare(
        `SELECT f.kind AS kind, f.bot_id AS files FROM indexed_repositories r
         JOIN uploaded_files f ON f.bot_id = COALESCE(r.files_id, r.node_id)
         WHERE r.node_id = ? AND f.path = ? AND f.stored = 1
           AND r.source = 'upload' AND r.visibility = 'listed'`,
      )
      .bind(botId, path)
      .first<{ kind: UploadFileKind; files: string }>();

  const readText = async (botId: string, path: string, maxBytes: number) => {
    const object = await bucket.get(fileKey(botId, path));
    if (object === null || object.size > maxBytes) return undefined;
    return new TextDecoder().decode(await object.arrayBuffer());
  };

  const setAvatar = async (account: string, url: string | null) => {
    await db.prepare('UPDATE authors SET avatar = ? WHERE account = ?').bind(url, account).run();
    await db
      .prepare(
        "UPDATE indexed_repositories SET author_avatar = ? WHERE author_account = ? AND source = 'upload'",
      )
      .bind(url, account)
      .run();
  };

  return {
    author,
    remove,

    async removeAccount(account) {
      const { results } = await db
        .prepare(
          "SELECT node_id FROM indexed_repositories WHERE author_account = ? AND source = 'upload'",
        )
        .bind(account)
        .all<{ node_id: string }>();
      for (const row of results) await remove(account, row.node_id);
      await discardPending('account', account);
      await db.prepare('DELETE FROM upload_replacements WHERE account = ?').bind(account).run();
      const existing = await author(account);
      if (existing === null) return;
      const key = avatarKeyOf(existing.avatar);
      if (key !== undefined) await bucket.delete(key);
      do {
        const { results: avatars } = await db
          .prepare(`SELECT a.id FROM marketplace_avatars a JOIN authors USING (account)
            WHERE a.account = ? AND authors.author_id = ?`)
          .bind(account, existing.id)
          .all<{ id: string }>();
        for (const avatar of avatars) await removeMarketAvatar(db, bucket, account, avatar.id);
        const { results: skills } = await db
          .prepare(`SELECT s.id FROM marketplace_skills s JOIN authors ON s.upload_account = authors.account
            WHERE s.upload_account = ? AND authors.author_id = ?`)
          .bind(account, existing.id)
          .all<{ id: string }>();
        for (const skill of skills) await removeUploadedSkill(db, bucket, account, skill.id);
        const deleted = await db
          .prepare(`DELETE FROM authors WHERE account = ? AND author_id = ?
            AND NOT EXISTS (SELECT 1 FROM marketplace_avatars WHERE account = ?)
            AND NOT EXISTS (SELECT 1 FROM marketplace_skills WHERE upload_account = ?) RETURNING author_id`)
          .bind(account, existing.id, account, account)
          .first();
        if (deleted !== null) return;
      } while ((await author(account))?.id === existing.id);
    },

    async saveAuthor(account, input) {
      const name = typeof input.displayName === 'string' ? input.displayName.trim() : '';
      if (name.length === 0 || [...name].length > MAX_AUTHOR_NAME_LENGTH || /[\p{Cc}]/u.test(name))
        return refuse('invalid-author-name');
      const existing = await author(account);
      const now = deps.now().toISOString();
      const terms = input.acceptTerms === true ? now : null;
      if (existing === null) {
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const id = random(AUTHOR_ID_ALPHABET, AUTHOR_ID_LENGTH);
          const taken = await db
            .prepare('SELECT 1 AS taken FROM authors WHERE author_id = ?')
            .bind(id)
            .first();
          if (taken !== null) continue;
          await db
            .prepare(
              `INSERT INTO authors (account, author_id, display_name, terms_accepted_at, created_at)
               VALUES (?, ?, ?, ?, ?) ON CONFLICT (account) DO NOTHING`,
            )
            .bind(account, id, name, terms, now)
            .run();
          return { ok: true, value: (await author(account))! };
        }
        throw new Error('author id space exhausted');
      }
      await db
        .prepare(
          'UPDATE authors SET display_name = ?, terms_accepted_at = COALESCE(terms_accepted_at, ?) WHERE account = ?',
        )
        .bind(name, terms, account)
        .run();
      await db
        .prepare(
          "UPDATE indexed_repositories SET owner = ? WHERE author_account = ? AND source = 'upload'",
        )
        .bind(name, account)
        .run();
      return { ok: true, value: (await author(account))! };
    },

    async saveAvatar(account, bytes, origin) {
      const existing = await author(account);
      if (existing === null) return refuse('author-required');
      if (bytes.byteLength > MAX_AUTHOR_AVATAR_BYTES) return refuse('avatar-too-large');
      const type = AVATAR_TYPES.find(([ext]) => contentMatchesKind(`avatar.${ext}`, bytes));
      if (type === undefined) return refuse('avatar-type-refused');
      const file = `${await sha256Hex(bytes)}.${type[0]}`;
      const url = `${origin}/v1/authors/${existing.id}/avatar/${file}`;
      if (url === existing.avatar) return { ok: true, value: existing };
      await bucket.put(authorAvatarKey(existing.id, file), bytes);
      await setAvatar(account, url);
      const previous = avatarKeyOf(existing.avatar);
      if (previous !== undefined) await bucket.delete(previous);
      return { ok: true, value: { ...existing, avatar: url } };
    },

    async removeAvatar(account) {
      const existing = await author(account);
      if (existing === null) return refuse('author-required');
      await setAvatar(account, null);
      const previous = avatarKeyOf(existing.avatar);
      if (previous !== undefined) await bucket.delete(previous);
      return { ok: true, value: { ...existing, avatar: null } };
    },

    async readAvatar(authorId, file) {
      const match = AVATAR_FILE.exec(file);
      if (match === null) return undefined;
      const current = await db
        .prepare('SELECT avatar FROM authors WHERE author_id = ?')
        .bind(authorId)
        .first<{ avatar: string | null }>();
      if (current?.avatar?.endsWith(`/v1/authors/${authorId}/avatar/${file}`) !== true)
        return undefined;
      const object = await bucket.get(authorAvatarKey(authorId, file));
      if (object === null) return undefined;
      const contentType = AVATAR_TYPES.find(([ext]) => ext === match[1])![1];
      return { bytes: await object.arrayBuffer(), contentType };
    },

    async begin(account, input) {
      if ((await author(account))?.termsAcceptedAt == null) return refuse('author-required');
      const replaces = input['replaces'];
      if (replaces !== undefined && typeof replaces !== 'string') return refuse('invalid-upload');
      const presentation = parsePresentation(input);
      const files = input['files'];
      if (presentation === undefined || !Array.isArray(files) || files.length === 0)
        return refuse('invalid-upload');
      if (files.length > MAX_UPLOAD_FILES) return refuse('too-many-files');
      const manifest: Array<{ path: string; size: number; sha256: string; kind: UploadFileKind }> =
        [];
      const seen = new Set<string>();
      let total = 0;
      for (const file of files as unknown[]) {
        const entry =
          typeof file === 'object' && file !== null ? (file as Record<string, unknown>) : {};
        const { path, size, sha256 } = entry;
        if (typeof path !== 'string' || !isUploadPath(path))
          return refuse('invalid-path', typeof path === 'string' ? path : undefined);
        if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0)
          return refuse('invalid-upload', path);
        if (typeof sha256 !== 'string' || !SHA256.test(sha256))
          return refuse('invalid-upload', path);
        if (seen.has(path)) return refuse('duplicate-path', path);
        seen.add(path);
        const kind = uploadFileKind(path);
        if (kind === undefined) return refuse('file-type-refused', path);
        if (size > MAX_UPLOAD_FILE_BYTES) return refuse('file-too-large', path);
        total += size;
        if (total > MAX_UPLOAD_BYTES) return refuse('too-large');
        manifest.push({ path, size, sha256, kind });
      }
      await discardStale(account);
      const now = deps.now();
      if (replaces === undefined) {
        const counted = await db
          .prepare(
            `SELECT (SELECT count(*) FROM indexed_repositories WHERE author_account = ? AND source = 'upload')
                  + (SELECT count(*) FROM uploads WHERE account = ? AND replaces IS NULL) AS total`,
          )
          .bind(account, account)
          .first<{ total: number }>();
        if ((counted?.total ?? 0) >= MAX_BOTS_PER_ACCOUNT) return refuse('bot-limit');
      } else {
        if ((await owned(account, replaces)) === null) return refuse('bot-not-found');
        const since = new Date(now.getTime() - REPLACEMENT_WINDOW_MS).toISOString();
        const recent = await db
          .prepare(
            'SELECT count(*) AS total FROM upload_replacements WHERE account = ? AND created_at > ?',
          )
          .bind(account, since)
          .first<{ total: number }>();
        if ((recent?.total ?? 0) >= MAX_REPLACEMENTS_PER_HOUR) return refuse('replace-limit');
        await discardPending('replaces', replaces);
        await db
          .prepare('INSERT INTO upload_replacements (account, bot_id, created_at) VALUES (?, ?, ?)')
          .bind(account, replaces, now.toISOString())
          .run();
      }
      const botId = `U_${random(AUTHOR_ID_ALPHABET, 20)}`;
      const id = random('0123456789abcdef', 32);
      await db
        .prepare(
          `INSERT INTO uploaded_files (bot_id, path, size, sha256, kind)
           SELECT ?, json_extract(value, '$.path'), json_extract(value, '$.size'),
                  json_extract(value, '$.sha256'), json_extract(value, '$.kind')
           FROM json_each(?)`,
        )
        .bind(botId, JSON.stringify(manifest))
        .run();
      await db
        .prepare(
          'INSERT INTO uploads (upload_id, account, bot_id, presentation, created_at, replaces) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .bind(id, account, botId, JSON.stringify(presentation), now.toISOString(), replaces ?? null)
        .run();
      return { ok: true, value: { id, botId: replaces ?? botId } };
    },

    async putFile(account, uploadId, path, bytes) {
      const pending = await upload(account, uploadId);
      if (pending === null) return refuse('upload-not-found');
      const expected = await db
        .prepare('SELECT size, sha256 FROM uploaded_files WHERE bot_id = ? AND path = ?')
        .bind(pending.bot_id, path)
        .first<{ size: number; sha256: string }>();
      if (expected === null) return refuse('file-not-in-upload', path);
      if (
        bytes.byteLength !== expected.size ||
        (await sha256Hex(bytes)) !== expected.sha256 ||
        !contentMatchesKind(path, bytes)
      )
        return refuse('file-mismatch', path);
      await bucket.put(fileKey(pending.bot_id, path), bytes);
      await db
        .prepare('UPDATE uploaded_files SET stored = 1 WHERE bot_id = ? AND path = ?')
        .bind(pending.bot_id, path)
        .run();
      return { ok: true, value: { path } };
    },

    async publish(account, uploadId, origin) {
      const pending = await upload(account, uploadId);
      if (pending === null) return refuse('upload-not-found');
      const owner = await author(account);
      if (owner?.termsAcceptedAt == null) return refuse('author-required');
      const missing = await db
        .prepare('SELECT path FROM uploaded_files WHERE bot_id = ? AND stored = 0 LIMIT 1')
        .bind(pending.bot_id)
        .first<{ path: string }>();
      if (missing !== null) return refuse('files-missing', missing.path);
      const presentation = JSON.parse(pending.presentation) as Presentation;
      const filesId = pending.bot_id;
      const replaced = pending.replaces === null ? null : await owned(account, pending.replaces);
      if (pending.replaces !== null && replaced === null) {
        await discardPending('upload_id', uploadId);
        return refuse('bot-not-found');
      }
      const botId = pending.replaces ?? filesId;
      const names = new Set(
        (
          await db
            .prepare('SELECT path FROM uploaded_files WHERE bot_id = ?')
            .bind(filesId)
            .all<{ path: string }>()
        ).results.map((row) => row.path),
      );
      const descriptorText = names.has(BOT_DESCRIPTOR_PATH)
        ? await readText(filesId, BOT_DESCRIPTOR_PATH, MAX_DESCRIPTOR_BYTES)
        : undefined;
      const descriptor =
        descriptorText === undefined ? undefined : parseBotDescriptor(descriptorText);
      const base = `${origin}/v1/bots/${botId}/files`;
      const presented = <T>(art: { recipe: T } | { image: string } | undefined): string | null =>
        art === undefined
          ? null
          : 'recipe' in art
            ? JSON.stringify({ recipe: art.recipe })
            : names.has(art.image) && imageContentType(art.image) !== undefined
              ? JSON.stringify({
                  image: `${base}/${art.image.split('/').map(encodeURIComponent).join('/')}`,
                })
              : null;
      const readmePath = [...names].find((name) => /^readme\.md$/iu.test(name));
      const readme =
        readmePath === undefined
          ? null
          : ((await readText(filesId, readmePath, MAX_UPLOAD_FILE_BYTES))?.slice(
              0,
              MAX_README_LENGTH,
            ) ?? null);
      const now = deps.now().toISOString();
      if (replaced !== null) {
        await db
          .prepare(
            `UPDATE indexed_repositories SET
               owner = ?, name = ?, description = ?, pushed_at = ?, last_refreshed_at = ?,
               readme = ?, readme_pushed_at = ?, display_name = ?, roles = ?, bio = ?, banner = ?,
               avatar = ?, files_id = ?, author_avatar = ?
             WHERE node_id = ?`,
          )
          .bind(
            owner.name,
            presentation.displayName,
            presentation.bio,
            now,
            now,
            readme,
            now,
            presentation.displayName,
            JSON.stringify(presentation.tags),
            presentation.bio,
            presented(descriptor?.banner),
            presented(descriptor?.avatar),
            filesId,
            owner.avatar,
            botId,
          )
          .run();
        await db.prepare('DELETE FROM uploads WHERE upload_id = ?').bind(uploadId).run();
        await discardBotFiles(replaced.files);
        return { ok: true, value: botId };
      }
      await db
        .prepare(
          `INSERT INTO indexed_repositories (
            node_id, owner, name, html_url, clone_url, description, topics, stars, pushed_at,
            default_branch, head_sha, head_committed_at, visibility, first_seen_at, last_refreshed_at,
            created_at, readme, readme_pushed_at, display_name, roles, bio, banner, avatar,
            source, author_account, author_id, author_avatar
          ) VALUES (?, ?, ?, ?, '', ?, '[]', 0, ?, 'main', NULL, NULL, 'listed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upload', ?, ?, ?)`,
        )
        .bind(
          botId,
          owner.name,
          presentation.displayName,
          `${origin}/v1/bots/${botId}`,
          presentation.bio,
          now,
          now,
          now,
          now,
          readme,
          now,
          presentation.displayName,
          JSON.stringify(presentation.tags),
          presentation.bio,
          presented(descriptor?.banner),
          presented(descriptor?.avatar),
          account,
          owner.id,
          owner.avatar,
        )
        .run();
      await db.prepare('DELETE FROM uploads WHERE upload_id = ?').bind(uploadId).run();
      return { ok: true, value: botId };
    },

    async files(botId) {
      const files = await filesOf(botId);
      if (files === undefined) return [];
      const { results } = await db
        .prepare(
          'SELECT path, size, kind FROM uploaded_files WHERE bot_id = ? AND stored = 1 ORDER BY path',
        )
        .bind(files)
        .all<UploadedFile>();
      return results;
    },

    async readText(botId, path) {
      const listed = await listedFile(botId, path);
      if (listed === null) return undefined;
      if (listed.kind === 'image') return null;
      const object = await bucket.get(fileKey(listed.files, path));
      if (object === null) return undefined;
      return {
        path,
        size: object.size,
        type: uploadFileType(path, listed.kind),
        text: new TextDecoder().decode(await object.arrayBuffer()),
      };
    },

    async readFile(botId, path) {
      const listed = await listedFile(botId, path);
      if (listed === null) return undefined;
      const object = await bucket.get(fileKey(listed.files, path));
      if (object === null) return undefined;
      return {
        bytes: await object.arrayBuffer(),
        contentType:
          listed.kind === 'image'
            ? (imageContentType(path) ?? 'application/octet-stream')
            : 'text/plain; charset=utf-8',
      };
    },
  };
}
