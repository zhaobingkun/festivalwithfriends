import {
  adsPolicySchema, featureKeySchema, featurePolicySchema, freeAds, monetizationMode,
} from "@festival/monetization";

type Value = string | number | null;
type Stored = Record<string, Value> & { version: number };

export type ConfigTarget = {
  kind: "mode" | "feature" | "ads";
  siteId: string;
  festivalId?: string;
  featureKey?: string;
};

function targetSpec(target: ConfigTarget) {
  if (target.kind === "ads") {
    if (target.festivalId || target.featureKey) throw new Error("Ads are configured at site level.");
    return {
      table: "ad_configs",
      keys: { site_id: target.siteId },
      fields: ["enabled", "publisher_id", "slots_json", "route_allowlist_json"],
    };
  }
  const scopeKey = target.festivalId ? `festival:${target.festivalId}` : "site";
  const scoped = { site_id: target.siteId, scope_key: scopeKey };
  if (target.kind === "mode") {
    if (target.featureKey) throw new Error("Feature key applies only to a feature policy.");
    return { table: "monetization_configs", keys: scoped, fields: ["mode", "active"] };
  }
  return {
    table: "feature_configs",
    keys: { ...scoped, feature_key: featureKeySchema.parse(target.featureKey) },
    fields: ["enabled", "access_mode", "price_minor", "currency", "product_key", "active"],
  };
}

const targetKey = (target: ConfigTarget) => JSON.stringify([target.kind, target.festivalId ?? null, target.featureKey ?? null]);

export function validateChange(target: ConfigTarget, input: unknown, testPaid: boolean): Record<string, Value> {
  targetSpec(target);
  if (target.kind === "mode") {
    const mode = monetizationMode.parse(input);
    if ((mode === "PAID_ONLY" || mode === "HYBRID") && !testPaid) {
      throw new Error("PAYMENT_DISABLED: paying modes are limited to explicit local tests.");
    }
    return { mode, active: 1 };
  }
  if (target.kind === "ads") {
    const policy = adsPolicySchema.parse(input);
    return {
      enabled: Number(policy.enabled), publisher_id: policy.publisherId,
      slots_json: JSON.stringify(policy.slots), route_allowlist_json: JSON.stringify(policy.routeAllowlist),
    };
  }
  const policy = featurePolicySchema.parse(input);
  return {
    enabled: Number(policy.enabled), access_mode: policy.accessMode, price_minor: policy.priceMinor,
    currency: policy.currency, product_key: policy.productKey, active: 1,
  };
}

function filter(spec: ReturnType<typeof targetSpec>) {
  return Object.keys(spec.keys).map((key) => `${key} = ?`).join(" AND ");
}

export function readCommercialConfig(db: D1Database, target: ConfigTarget) {
  const spec = targetSpec(target);
  return db.prepare(`SELECT ${spec.fields.join(", ")}, version FROM ${spec.table} WHERE ${filter(spec)}`)
    .bind(...Object.values(spec.keys)).first<Stored>();
}

type Change = {
  target: ConfigTarget;
  expectedVersion: number;
  actor: string;
  testPaid: boolean;
} & ({ action: "update"; input: unknown } | { action: "rollback"; auditId: string });

async function rollbackFields(db: D1Database, change: Extract<Change, { action: "rollback" }>) {
  const { target, auditId, testPaid } = change;
  const audit = await db.prepare(`
    SELECT before_json FROM audit_logs WHERE id = ? AND site_id = ? AND target_key = ?
  `).bind(auditId, target.siteId, targetKey(target)).first<{ before_json: string | null }>();
  if (!audit) throw new Error("Audit entry not found for this target.");

  const before = audit.before_json ? JSON.parse(audit.before_json) as Stored : undefined;
  if (target.kind === "mode") {
    return { ...validateChange(target, before?.mode ?? "FREE", testPaid), active: before?.active ?? 0 };
  }
  if (target.kind === "ads") {
    const policy = before ? {
      enabled: before.enabled === 1,
      publisherId: before.publisher_id,
      slots: JSON.parse(String(before.slots_json)),
      routeAllowlist: JSON.parse(String(before.route_allowlist_json)),
    } : freeAds;
    return validateChange(target, policy, testPaid);
  }
  const policy = before ? {
    enabled: before.enabled === 1, accessMode: before.access_mode, priceMinor: before.price_minor,
    currency: before.currency, productKey: before.product_key,
  } : { enabled: false, accessMode: "free", priceMinor: 0, currency: "USD", productKey: null };
  return { ...validateChange(target, policy, testPaid), active: before?.active ?? 0 };
}

export async function updateCommercialConfig(db: D1Database, change: Change) {
  const { target, expectedVersion, actor } = change;
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || !/^[a-zA-Z0-9._@-]{1,100}$/.test(actor)) {
    throw new Error("A valid operator identifier and expected version are required.");
  }
  const spec = targetSpec(target);
  const ensureSite = await db.prepare("SELECT id FROM sites WHERE id = ?").bind(target.siteId).first();
  if (!ensureSite) throw new Error("Site not found.");
  const before = await readCommercialConfig(db, target);
  if ((before?.version ?? 0) !== expectedVersion) throw new Error("CONFIG_CONFLICT");

  const fields = change.action === "update"
    ? validateChange(target, change.input, change.testPaid)
    : await rollbackFields(db, change);
  const version = expectedVersion + 1;
  const auditId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const after = { ...fields, version };
  const conflictKey = Object.keys(spec.keys).join(", ");
  const record: Record<string, Value> = { ...spec.keys, ...after };
  if (target.kind !== "ads") {
    record.festival_id = target.festivalId ?? null;
    record.updated_at = now;
  }
  if (target.kind === "mode") record.id = crypto.randomUUID();
  const columns = Object.keys(record);
  const replace = [...Object.keys(after), ...(target.kind === "ads" ? [] : ["updated_at"])]
    .map((column) => `${column} = excluded.${column}`).join(", ");
  const [audit] = await db.batch([
    db.prepare(`
      INSERT INTO audit_logs (id, site_id, actor_id, action, target_key, before_json, after_json, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?
      WHERE COALESCE((SELECT version FROM ${spec.table} WHERE ${filter(spec)}), 0) = ?
    `).bind(auditId, target.siteId, actor, change.action, targetKey(target), before ? JSON.stringify(before) : null,
      JSON.stringify(after), now, ...Object.values(spec.keys), expectedVersion),
    db.prepare(`
      INSERT INTO ${spec.table} (${columns.join(", ")})
      SELECT ${columns.map(() => "?").join(", ")} WHERE EXISTS (SELECT 1 FROM audit_logs WHERE id = ?)
      ON CONFLICT (${conflictKey}) DO UPDATE SET ${replace}
    `).bind(...Object.values(record), auditId),
  ]);
  if (!audit.meta.changes) throw new Error("CONFIG_CONFLICT");
  return { version, auditId };
}
