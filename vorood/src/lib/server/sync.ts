import type { PoolClient } from "pg";
import {
  isValidEntry,
  isValidProfile,
  type EntryChange,
  type SyncAnswer,
  type SyncRequest,
} from "@/lib/sync/protocol";
import type { DiaryEntry, UserProfile } from "@/lib/types";
import { ApiError } from "./api-error";
import { inTransaction } from "./db";

const PAGE_SIZE = 500;

const rememberChange = (table: string, change: string) =>
  `(array_append(${table}.recent_changes, ${change}))[greatest(1, cardinality(${table}.recent_changes) - 8):]`;

type EntryRow = {
  id: string;
  date_key: string;
  name: string;
  calories: string;
  protein_g: string;
  carb_g: string;
  fat_g: string;
  source: DiaryEntry["source"];
  created_at: Date;
  revision: string;
  deleted_at: Date | null;
};

function toEntry(row: EntryRow): DiaryEntry {
  return {
    id: row.id,
    dateKey: row.date_key,
    name: row.name,
    calories: Number(row.calories),
    proteinG: Number(row.protein_g),
    carbG: Number(row.carb_g),
    fatG: Number(row.fat_g),
    source: row.source,
    createdAt: row.created_at.toISOString(),
  };
}

async function saveEntry(
  client: PoolClient,
  userId: string,
  { change, entry, mode }: Extract<EntryChange, { entry: DiaryEntry }>,
  revision: number,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO diary_entries
       (user_id, id, date_key, name, calories, protein_g, carb_g, fat_g, source, created_at,
        revision, recent_changes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, ARRAY[$12::text])
     ON CONFLICT (user_id, id) DO UPDATE
       SET date_key = excluded.date_key, name = excluded.name, calories = excluded.calories,
           protein_g = excluded.protein_g, carb_g = excluded.carb_g, fat_g = excluded.fat_g,
           source = excluded.source, created_at = excluded.created_at,
           updated_at = now(), deleted_at = NULL, revision = excluded.revision,
           recent_changes = ${rememberChange("diary_entries", "$12")}
     WHERE $12 <> ALL (diary_entries.recent_changes)
       AND (diary_entries.deleted_at IS NULL OR $13)
       AND NOT $14`,
    [
      userId,
      entry.id,
      entry.dateKey,
      entry.name,
      entry.calories,
      entry.proteinG,
      entry.carbG,
      entry.fatG,
      entry.source,
      new Date(entry.createdAt),
      revision,
      change,
      mode === "restore",
      mode === "join",
    ],
  );
  return rowCount === 1;
}

/** Keeps only the id. Written even for an unknown meal, in case its creation arrives late. */
async function deleteEntry(
  client: PoolClient,
  userId: string,
  { change, id }: EntryChange,
  revision: number,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO diary_entries
       (user_id, id, date_key, name, calories, protein_g, carb_g, fat_g, source, created_at,
        revision, deleted_at, recent_changes)
     VALUES ($1, $2, '1970-01-01', '', 0, 0, 0, 0, 'manual', now(), $3, now(), ARRAY[$4::text])
     ON CONFLICT (user_id, id) DO UPDATE
       SET name = '', calories = 0, protein_g = 0, carb_g = 0, fat_g = 0,
           updated_at = now(), deleted_at = now(), revision = excluded.revision,
           recent_changes = ${rememberChange("diary_entries", "$4")}
     WHERE $4 <> ALL (diary_entries.recent_changes) AND diary_entries.deleted_at IS NULL`,
    [userId, id, revision, change],
  );
  return rowCount === 1;
}

async function saveProfile(
  client: PoolClient,
  userId: string,
  { change, profile, mode }: NonNullable<SyncRequest["profile"]>,
  revision: number,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO profiles
       (user_id, id, name, sex, age, height_cm, weight_kg, target_weight_kg, activity, level,
        daily_calorie_target, protein_target_g, carb_target_g, fat_target_g, created_at,
        updated_at, revision, recent_changes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
             ARRAY[$18::text])
     ON CONFLICT (user_id) DO UPDATE
       SET id = excluded.id, name = excluded.name, sex = excluded.sex, age = excluded.age,
           height_cm = excluded.height_cm, weight_kg = excluded.weight_kg,
           target_weight_kg = excluded.target_weight_kg, activity = excluded.activity,
           level = excluded.level, daily_calorie_target = excluded.daily_calorie_target,
           protein_target_g = excluded.protein_target_g, carb_target_g = excluded.carb_target_g,
           fat_target_g = excluded.fat_target_g, created_at = excluded.created_at,
           updated_at = excluded.updated_at, revision = excluded.revision,
           recent_changes = ${rememberChange("profiles", "$18")}
     WHERE $18 <> ALL (profiles.recent_changes) AND NOT $19`,
    [
      userId,
      profile.id,
      profile.name,
      profile.sex,
      profile.age,
      profile.heightCm,
      profile.weightKg,
      profile.targetWeightKg,
      profile.activity,
      profile.level,
      profile.dailyCalorieTarget,
      profile.proteinTargetG,
      profile.carbTargetG,
      profile.fatTargetG,
      new Date(profile.createdAt),
      new Date(profile.updatedAt),
      revision,
      change,
      mode === "join",
    ],
  );
  return rowCount === 1;
}

async function readProfile(
  client: PoolClient,
  userId: string,
  since: number,
  until: number,
): Promise<UserProfile | null> {
  const { rows } = await client.query(
    "SELECT * FROM profiles WHERE user_id = $1 AND revision > $2 AND revision <= $3",
    [userId, since, until],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    sex: row.sex,
    age: Number(row.age),
    heightCm: Number(row.height_cm),
    weightKg: Number(row.weight_kg),
    targetWeightKg: Number(row.target_weight_kg),
    activity: row.activity,
    level: row.level,
    dailyCalorieTarget: Number(row.daily_calorie_target),
    proteinTargetG: Number(row.protein_target_g),
    carbTargetG: Number(row.carb_target_g),
    fatTargetG: Number(row.fat_target_g),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

/** Applies a device's changes, then answers with everything it has not seen yet. */
export async function synchronize(userId: string, request: SyncRequest): Promise<SyncAnswer> {
  return inTransaction(async (client) => {
    // The lock puts all requests of one user in a single order, so revisions
    // become visible in the order they were given out.
    const { rows: users } = await client.query<{ data_revision: string; data_epoch: string }>(
      "SELECT data_revision, data_epoch FROM users WHERE id = $1 FOR UPDATE",
      [userId],
    );
    if (!users[0]) throw new ApiError(401, "signed_out");
    const before = Number(users[0].data_revision);
    const epoch = users[0].data_epoch;
    if (request.since > before || (request.epoch !== null && request.epoch !== epoch)) {
      throw new ApiError(409, "server_restored");
    }

    let revision = before;
    const rejected: string[] = [];
    const refused: string[] = [];
    for (const change of request.changes) {
      if ("entry" in change && (!isValidEntry(change.entry) || change.entry.id !== change.id)) {
        rejected.push(change.id);
        continue;
      }
      const applied =
        "entry" in change
          ? await saveEntry(client, userId, change, revision + 1)
          : await deleteEntry(client, userId, change, revision + 1);
      if (applied) revision += 1;
      else refused.push(change.id);
    }
    const profileRejected = request.profile ? !isValidProfile(request.profile.profile) : false;
    let profileRefused = false;
    if (request.profile && !profileRejected) {
      if (await saveProfile(client, userId, request.profile, revision + 1)) revision += 1;
      else profileRefused = true;
    }
    if (revision > before) {
      await client.query("UPDATE users SET data_revision = $2 WHERE id = $1", [userId, revision]);
    }

    // What this request itself wrote is newer than `before`; the device already has it.
    const { rows } = await client.query<EntryRow>(
      `SELECT * FROM diary_entries
        WHERE user_id = $1 AND revision > $2 AND revision <= $3
        ORDER BY revision LIMIT $4`,
      [userId, request.since, before, PAGE_SIZE + 1],
    );
    const more = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);
    const { rows: refusedRows } = await client.query<EntryRow>(
      "SELECT * FROM diary_entries WHERE user_id = $1 AND id = ANY ($2)",
      [userId, refused],
    );
    // A refused change means the server holds something else; send that back.
    const seen = new Map([...page, ...refusedRows].map((row) => [row.id, row]));
    const current = [...seen.values()];
    return {
      epoch,
      revision: more ? Number(page[PAGE_SIZE - 1].revision) : revision,
      more,
      entries: current.filter((row) => !row.deleted_at).map(toEntry),
      deleted: current.filter((row) => row.deleted_at).map((row) => row.id),
      profile: await readProfile(client, userId, profileRefused ? 0 : request.since, before),
      rejected,
      profileRejected,
    };
  });
}
