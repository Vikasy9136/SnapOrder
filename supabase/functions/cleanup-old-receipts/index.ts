// Supabase Edge Function: cleanup-old-receipts
// Daily retention job that deletes stored order receipt PDFs older than 30 days
// and clears `orders.receipt_url` while setting `orders.receipt_expired = true`.
//
// REQUIRED SECRETS (Dashboard -> Edge Functions -> Secrets):
//   - SUPABASE_URL              (automatically injected by Supabase)
//   - SUPABASE_SERVICE_ROLE_KEY (server-side only; automatically injected)
//   - CRON_SECRET               (random 32+ char secret matching x-cron-secret header)
//
// OPTIONAL SECRETS:
//   - RECEIPTS_BUCKET           (default: "order-receipts")
//   - RECEIPT_RETENTION_DAYS    (default: "30")

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const DEFAULT_BUCKET = 'order-receipts';
const DEFAULT_RETENTION_DAYS = 30;
const LIST_PAGE_SIZE = 100;
const DELETE_BATCH_SIZE = 100;
const UPDATE_BATCH_SIZE = 200;
const MAX_LIST_DEPTH = 4;

interface StoredFileEntry {
  path: string;
  createdAtMs: number;
}

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i += 1) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

function isMissingBucketError(msg?: string): boolean {
  const lower = String(msg || '').toLowerCase();
  return lower.includes('bucket not found') || lower.includes('not found');
}

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return code === '42703' || msg.includes('receipt_url') || msg.includes('receipt_expired');
}

async function listExpiredPdfFiles(
  admin: ReturnType<typeof createClient>,
  bucket: string,
  cutoffMs: number,
  prefix = '',
  depth = 0
): Promise<{ files: StoredFileEntry[]; bucketMissing: boolean; errors: string[] }> {
  const files: StoredFileEntry[] = [];
  const errors: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, {
      limit: LIST_PAGE_SIZE,
      offset,
      sortBy: { column: 'created_at', order: 'asc' },
    });

    if (error) {
      if (offset === 0 && prefix === '' && isMissingBucketError(error.message)) {
        return { files: [], bucketMissing: true, errors: [] };
      }
      errors.push(`list(${prefix || '/'}): ${error.message}`);
      break;
    }

    if (!data || data.length === 0) break;

    for (const item of data) {
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      // Supabase Storage returns folders with `id === null` and no metadata
      if (item.id === null) {
        if (depth < MAX_LIST_DEPTH) {
          const sub = await listExpiredPdfFiles(admin, bucket, cutoffMs, fullPath, depth + 1);
          files.push(...sub.files);
          errors.push(...sub.errors);
        }
        continue;
      }

      if (!item.name.toLowerCase().endsWith('.pdf')) continue;

      const rawTs = item.created_at || item.updated_at || '';
      const createdAtMs = rawTs ? Date.parse(rawTs) : NaN;
      if (Number.isFinite(createdAtMs) && createdAtMs < cutoffMs) {
        files.push({ path: fullPath, createdAtMs });
      }
    }

    if (data.length < LIST_PAGE_SIZE) break;
    offset += LIST_PAGE_SIZE;
  }

  return { files, bucketMissing: false, errors };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed. Use POST.' }, 405);
  }

  const cronSecret = (Deno.env.get('CRON_SECRET') || '').trim();
  if (!cronSecret) {
    return jsonResponse(
      { ok: false, error: 'CRON_SECRET is not configured on this Edge Function.' },
      500
    );
  }

  const providedSecret = (req.headers.get('x-cron-secret') || '').trim();
  if (!providedSecret || !timingSafeEqual(providedSecret, cronSecret)) {
    return jsonResponse({ ok: false, error: 'Unauthorized: invalid x-cron-secret.' }, 401);
  }

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim();
  const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      { ok: false, error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.' },
      500
    );
  }

  const bucket = (Deno.env.get('RECEIPTS_BUCKET') || DEFAULT_BUCKET).trim() || DEFAULT_BUCKET;
  const parsedDays = Number(Deno.env.get('RECEIPT_RETENTION_DAYS') || DEFAULT_RETENTION_DAYS);
  const retentionDays = Number.isFinite(parsedDays) && parsedDays >= 1 ? Math.floor(parsedDays) : DEFAULT_RETENTION_DAYS;

  let dryRun = new URL(req.url).searchParams.get('dryRun') === 'true';
  try {
    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = (await req.json()) as { dryRun?: boolean };
      if (typeof body?.dryRun === 'boolean') dryRun = body.dryRun;
    }
  } catch {
    // empty/non-JSON body is valid for cron calls
  }

  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const cutoffIso = new Date(cutoffMs).toISOString();

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const errors: string[] = [];

  // 1. Find & delete expired PDFs in Supabase Storage in batches
  const listRes = await listExpiredPdfFiles(admin, bucket, cutoffMs);
  errors.push(...listRes.errors);

  let deletedFiles = 0;
  const deletedPaths: string[] = [];

  if (!listRes.bucketMissing && listRes.files.length > 0 && !dryRun) {
    for (let i = 0; i < listRes.files.length; i += DELETE_BATCH_SIZE) {
      const batch = listRes.files.slice(i, i + DELETE_BATCH_SIZE).map((f) => f.path);
      const { data: removed, error: removeErr } = await admin.storage.from(bucket).remove(batch);
      if (removeErr) {
        errors.push(`remove(batch ${Math.floor(i / DELETE_BATCH_SIZE) + 1}): ${removeErr.message}`);
        continue;
      }
      const removedNames = Array.isArray(removed)
        ? removed.map((r) => String(r.name || '')).filter(Boolean)
        : batch;
      deletedFiles += removedNames.length;
      deletedPaths.push(...removedNames);
    }
  }

  // 2. Mark expired orders in `public.orders` (clear `receipt_url`, set `receipt_expired = true`)
  let expiredOrdersFound = 0;
  let updatedOrders = 0;
  let schemaHint: string | undefined;

  if (!dryRun) {
    while (true) {
      const { data: rows, error: selectErr } = await admin
        .from('orders')
        .select('id')
        .lt('created_at', cutoffIso)
        .or('receipt_url.not.is.null,receipt_expired.eq.false')
        .limit(UPDATE_BATCH_SIZE);

      if (selectErr) {
        if (isMissingColumnError(selectErr)) {
          schemaHint =
            'Run supabase/migrations/20261225_receipts_retention_30d.sql to add orders.receipt_url and orders.receipt_expired.';
        } else {
          errors.push(`orders.select: ${selectErr.message}`);
        }
        break;
      }

      if (!rows || rows.length === 0) break;

      const ids = rows.map((r) => String(r.id)).filter(Boolean);
      expiredOrdersFound += ids.length;

      const { error: updateErr } = await admin
        .from('orders')
        .update({
          receipt_url: null,
          receipt_expired: true,
        })
        .in('id', ids);

      if (updateErr) {
        errors.push(`orders.update: ${updateErr.message}`);
        break;
      }

      updatedOrders += ids.length;
      if (rows.length < UPDATE_BATCH_SIZE) break;
    }

    // Clear any remaining order rows whose `receipt_url` pointed directly to a deleted file
    if (deletedPaths.length > 0 && !schemaHint) {
      for (const path of deletedPaths) {
        const safeLike = `%/${path.replace(/[%_]/g, '')}`;
        const { error: urlErr } = await admin
          .from('orders')
          .update({ receipt_url: null, receipt_expired: true })
          .ilike('receipt_url', safeLike);
        if (urlErr) {
          errors.push(`orders.clearUrl(${path}): ${urlErr.message}`);
        }
      }
    }
  } else {
    const { count, error: countErr } = await admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .lt('created_at', cutoffIso)
      .or('receipt_url.not.is.null,receipt_expired.eq.false');

    if (countErr) {
      if (isMissingColumnError(countErr)) {
        schemaHint =
          'Run supabase/migrations/20261225_receipts_retention_30d.sql to add orders.receipt_url and orders.receipt_expired.';
      } else {
        errors.push(`orders.count: ${countErr.message}`);
      }
    } else {
      expiredOrdersFound = count || 0;
    }
  }

  return jsonResponse({
    ok: errors.length === 0,
    bucket,
    bucketMissing: listRes.bucketMissing,
    retentionDays,
    cutoffIso,
    dryRun,
    expiredFilesFound: listRes.files.length,
    deletedFiles,
    expiredOrdersFound,
    updatedOrders,
    ...(schemaHint ? { schemaHint } : {}),
    ...(errors.length > 0 ? { errors } : {}),
  });
});
