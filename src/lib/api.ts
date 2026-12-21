import { supabase } from './supabaseClient';
import type {
  Address,
  CourseSegment,
  CrewAccessEntry,
  CrewNoteEntry,
  FeedbackCategory,
  GpxRoute,
  DnfReason,
  Injury,
  InjuryCause,
  LoggedRun,
  PastRace,
  RaceResult,
  SharedPlanEntry,
  SharedRoute,
  TrainingPlan,
} from '../types';
import { durationToSeconds, formatDurationParts } from './format';
import { toDnfReason } from './raceResult';
import { buildPhaseSummary, buildTrainingPlan } from './planGenerator';
import { clearSavedFueling } from './fuelingSaved';
import { clearCachedAccess } from './access';

// ─── Auth ───────────────────────────────────────────────────────────────

/** Where the confirmation-email link sends people. Explicit (not Supabase's
 * default of the bare site URL) so a freshly confirmed user lands inside the
 * app: RequireAuth waits for the session in the URL, then RequirePlan sends a
 * new account on to onboarding (or Shared Plans for a crew-only invitee).
 * Must match an allowed Redirect URL in Supabase Auth settings. */
function confirmationRedirect() {
  return `${window.location.origin}${import.meta.env.BASE_URL}home`;
}

export async function signUp(email: string, password: string, name: string, address?: Address) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // The address rides along as user metadata and the handle_new_user
      // trigger copies it into `profiles` when the account is created. When
      // email confirmation is on there is no session yet at this point (so
      // the client can't save the profile itself), and the person may well
      // confirm on a different device than the one they signed up on.
      data: { name, ...(address ?? {}) },
      emailRedirectTo: confirmationRedirect(),
    },
  });
  if (error) throw error;
  return data;
}

/** Emails a password-reset link. The link lands on /reset-password, which
 * must match an allowed Redirect URL in Supabase Auth settings. Supabase
 * answers the same whether or not the address has an account. */
export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}reset-password`,
  });
  if (error) throw error;
}

/** Sets a new password for the signed-in (recovery-link) session. */
export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

/** Sends the signup confirmation email again (for "I can't find it"). */
export async function resendConfirmation(email: string) {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: confirmationRedirect() },
  });
  if (error) throw error;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  clearSavedFueling(); // the saved fueling plan is on this device only, so signing out forgets it
  clearCachedAccess();
}

export async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/** Fetches everything needed to hydrate local state for a signed-in user
 * in one call. Used both by AppContext (on load / on auth state change)
 * and directly by SignIn (so it can decide whether to route to onboarding
 * or the dashboard without racing the auth-state-change listener). Also
 * claims any pending crew invites addressed to this user's email — see
 * claimPendingInvites — so accepting an invite requires nothing more than
 * signing in with the invited address. */
export async function hydrateUserData(userId: string) {
  const { data: sessionData } = await supabase.auth.getSession();
  const email = sessionData.session?.user.email ?? '';
  if (email) {
    // Best-effort — a failure here shouldn't block the rest of sign-in.
    try {
      await claimPendingInvites(userId, email);
    } catch {
      // ignore
    }
  }

  const [profile, ownPlans, loggedRuns, sharedPlans] = await Promise.all([
    fetchProfile(userId),
    fetchTrainingPlans(userId),
    fetchLoggedRuns(userId),
    fetchSharedPlans(userId),
  ]);
  // The race in focus at boot is the primary one (or the soonest, if none
  // is flagged). Screens still read state.trainingPlan until they're
  // ported to route by id.
  const trainingPlan = ownPlans.find((p) => p.isPrimary) ?? ownPlans[0] ?? null;
  return {
    name: profile?.name ?? '',
    address: {
      street: profile?.street ?? '',
      unit: profile?.unit ?? '',
      city: profile?.city ?? '',
      state: profile?.state ?? '',
      zip: profile?.zip ?? '',
      phone: profile?.phone ?? '',
    },
    garminConnected: profile?.garmin_connected ?? false,
    trainingPlan,
    ownPlans,
    loggedRuns,
    sharedPlans,
    email,
  };
}

// ─── Profile (name + address + garmin) ─────────────────────────────────

export async function fetchProfile(userId: string) {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveProfileAddress(userId: string, name: string, address: Address) {
  const { error } = await supabase
    .from('profiles')
    .update({
      name,
      street: address.street,
      unit: address.unit,
      city: address.city,
      state: address.state,
      zip: address.zip,
      phone: address.phone,
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId);
  if (error) throw error;
}

export async function setGarminConnected(userId: string, connected: boolean) {
  const { error } = await supabase.from('profiles').update({ garmin_connected: connected }).eq('id', userId);
  if (error) throw error;
}

// ─── Training plan ───────────────────────────────────────────────────────

/** The column payload shared by create/replace of a training plan.
 * `is_primary` is set by the caller, not here. */
function planColumns(userId: string, plan: TrainingPlan) {
  return {
    user_id: userId,
    race_name: plan.raceName,
    distance_goal: plan.distanceGoal,
    ultra_miles: plan.ultraMiles != null ? Math.round(plan.ultraMiles) : null,
    first_time: plan.firstTime,
    hill_access: plan.hillAccess || null,
    gpx_route: plan.gpxRoute ?? null,
    race_date: plan.raceDate,
    race_start_time: plan.raceStartTime ?? null,
    goal_finish_minutes: plan.goalFinishMinutes ?? null,
    pace: plan.pace ?? null,
    pace_unit: plan.paceUnit ?? null,
    custom_pace: plan.customPace ?? null,
    crew_notes: plan.crewNotes ?? {},
    course_segments: plan.courseSegments ?? null,
    mandatory_gear_image: plan.mandatoryGearImage ?? null,
    mandatory_gear_notes: plan.mandatoryGearNotes || null,
    total_weeks: plan.totalWeeks,
    quote: plan.quote,
    // Only plans built with the "current running" answers carry these (null =
    // skipped). Older plan objects leave the columns alone.
    ...(plan.currentWeeklyMiles !== undefined ? { current_weekly_miles: plan.currentWeeklyMiles } : {}),
    ...(plan.longestRunMiles !== undefined ? { longest_run_miles: plan.longestRunMiles } : {}),
  };
}

async function replaceWeekRows(planId: string, plan: TrainingPlan) {
  await supabase.from('training_plan_weeks').delete().eq('plan_id', planId);
  if (plan.rows.length === 0) return;
  const weekRows = plan.rows.map((r) => ({
    plan_id: planId,
    week_number: r.week,
    phase: r.phase,
    mon: r.mon,
    tue: r.tue,
    wed: r.wed,
    thu: r.thu,
    fri: r.fri,
    sat: r.sat,
    sun: r.sun,
    total_miles: r.totalMiles,
    total_hours: r.totalHours ?? null,
    is_race_week: r.isRaceWeek,
  }));
  const { error: weeksErr } = await supabase.from('training_plan_weeks').insert(weekRows);
  if (weeksErr) throw weeksErr;
}

/** Creates or replaces the user's PRIMARY race (the onboarding path).
 * A user has at most one primary plan; if one exists it's updated in
 * place, otherwise a new row is inserted. Additional (non-primary) races
 * go through createTrainingPlan instead. */
export async function saveTrainingPlan(userId: string, plan: TrainingPlan) {
  const { data: existing, error: findErr } = await supabase
    .from('training_plans')
    .select('id')
    .eq('user_id', userId)
    .eq('is_primary', true)
    .maybeSingle();
  if (findErr) throw findErr;

  const columns = { ...planColumns(userId, plan), is_primary: true };
  const query = existing
    ? supabase.from('training_plans').update(columns).eq('id', existing.id)
    : supabase.from('training_plans').insert(columns);
  const { data: planRow, error: planErr } = await query.select().single();
  if (planErr) throw planErr;

  await replaceWeekRows(planRow.id, plan);
  return planRow;
}

/** Inserts an additional race (the "My Races → Add a race" path). Never
 * primary. Writes week rows only if the plan carries any (the short
 * add-a-race flow doesn't generate a weekly schedule). */
export async function createTrainingPlan(userId: string, plan: TrainingPlan) {
  const { data: planRow, error: planErr } = await supabase
    .from('training_plans')
    .insert({ ...planColumns(userId, plan), is_primary: false })
    .select()
    .single();
  if (planErr) throw planErr;
  await replaceWeekRows(planRow.id, plan);
  return planRow;
}

/** Saves "Edit race details" — the questionnaire answers (name, distance,
 * ultra miles, race date, goal time, first-time, hill access). Pass the
 * fully rebuilt plan; when `regenerateWeeks` is true the weekly schedule
 * rows are replaced too (only relevant for the primary race). Does not
 * touch crew_notes / course_segments. */
export async function updateRaceDetails(planId: string, plan: TrainingPlan, opts: { regenerateWeeks: boolean }) {
  const { error } = await supabase
    .from('training_plans')
    .update({
      race_name: plan.raceName,
      distance_goal: plan.distanceGoal,
      ultra_miles: plan.ultraMiles != null ? Math.round(plan.ultraMiles) : null,
      first_time: plan.firstTime,
      hill_access: plan.hillAccess || null,
      gpx_route: plan.gpxRoute ?? null,
      race_date: plan.raceDate,
      goal_finish_minutes: plan.goalFinishMinutes ?? null,
      total_weeks: plan.totalWeeks,
      quote: plan.quote,
      // "Current running" (Edit race can change these); only sent when the plan carries them.
      ...(plan.currentWeeklyMiles !== undefined ? { current_weekly_miles: plan.currentWeeklyMiles } : {}),
      ...(plan.longestRunMiles !== undefined ? { longest_run_miles: plan.longestRunMiles } : {}),
    })
    .eq('id', planId);
  if (error) throw error;
  if (opts.regenerateWeeks) await replaceWeekRows(planId, plan);
}

export interface RaceResultInput {
  result: RaceResult | null;
  finishSeconds: number | null;
  milesCompleted: number | null;
  dnfReason: DnfReason | '';
  note: string;
}

/** Records how a past race went ("How did it go?" on My Races). Owner-only in the database.
 * Each result keeps only the details that belong to it: a time for finished / DNF / cancelled
 * (finish time or time on feet), miles for DNF / cancelled, a reason for DNF, a note for DNF /
 * cancelled. Pass result null to clear everything. */
export async function saveRaceResult(planId: string, input: RaceResultInput) {
  const r = input.result;
  const ran = r === 'dnf' || r === 'cancelled';
  const { error } = await supabase
    .from('training_plans')
    .update({
      race_result: r,
      race_finish_seconds: r === 'finished' || ran ? input.finishSeconds : null,
      race_miles_completed: ran ? input.milesCompleted : null,
      race_dnf_reason: r === 'dnf' && input.dnfReason ? input.dnfReason : null,
      race_result_note: ran && input.note.trim() ? input.note.trim() : null,
    })
    .eq('id', planId);
  if (error) throw error;
}

/** Builds the weekly schedule for `plan` from its stored details and
 * persists it. Returns the fields to PLAN_PATCH into state. Throws if the
 * race has no date/distance. Used by the "Generate training plan" action
 * on My Races and the Training Plan screen. */
export async function regeneratePlanWeeks(plan: TrainingPlan): Promise<Partial<TrainingPlan>> {
  if (!plan.id) throw new Error('This race hasn’t been saved yet.');
  const rebuilt = buildTrainingPlan(
    plan.raceDate,
    plan.distanceGoal,
    plan.firstTime,
    plan.raceName,
    plan.hillAccess,
    plan.ultraMiles,
    plan.gpxRoute,
    plan.goalFinishMinutes,
    { weeklyMiles: plan.currentWeeklyMiles ?? null, longestRunMiles: plan.longestRunMiles ?? null },
  );
  if (!rebuilt) throw new Error('This race needs a date and distance first — set them on Edit race.');
  const merged = { ...plan, rows: rebuilt.rows, totalWeeks: rebuilt.totalWeeks, phases: rebuilt.phases, quote: rebuilt.quote };
  await updateRaceDetails(plan.id, merged, { regenerateWeeks: true });
  return { rows: rebuilt.rows, totalWeeks: rebuilt.totalWeeks, phases: rebuilt.phases, quote: rebuilt.quote };
}

/** Moves the "primary race" flag to `planId`. Clears the existing primary
 * first so the partial unique index (one is_primary per user) never sees
 * two; the brief zero-primary window in between is harmless. */
export async function setPrimaryRace(userId: string, planId: string) {
  const { error: clearErr } = await supabase
    .from('training_plans')
    .update({ is_primary: false })
    .eq('user_id', userId)
    .eq('is_primary', true);
  if (clearErr) throw clearErr;
  const { error: setErr } = await supabase.from('training_plans').update({ is_primary: true }).eq('id', planId);
  if (setErr) throw setErr;
}

/** Deletes one race. training_plan_weeks and crew_plan_access cascade via
 * FK; segment images in Storage don't, so clear course-segments/<planId>/
 * first (best-effort — a leftover object is harmless). */
export async function deleteTrainingPlan(planId: string) {
  try {
    const { data: objects } = await supabase.storage.from('course-segments').list(planId);
    if (objects && objects.length > 0) {
      await supabase.storage.from('course-segments').remove(objects.map((o) => `${planId}/${o.name}`));
    }
  } catch {
    // ignore — image cleanup shouldn't block the delete
  }
  const { error } = await supabase.from('training_plans').delete().eq('id', planId);
  if (error) throw error;
}

// ─── Delete account ──────────────────────────────────────────────────────

/** What the delete-account confirm screen shows beyond what is already in memory. */
export async function fetchAccountSummary(userId: string): Promise<{ crewMembers: number; sharedRoutes: number }> {
  const [crew, routes] = await Promise.all([
    supabase.from('crew_plan_access').select('id', { count: 'exact', head: true }).eq('owner_user_id', userId),
    supabase.from('shared_routes').select('id', { count: 'exact', head: true }).eq('uploader_user_id', userId),
  ]);
  if (crew.error) throw crew.error;
  if (routes.error) throw routes.error;
  return { crewMembers: crew.count ?? 0, sharedRoutes: routes.count ?? 0 };
}

/** Removes every file in a storage folder (best-effort: a leftover file is not fatal, but the
 * database step below fails if a storage object still points at the user, so errors surface there). */
async function removeFolder(bucket: string, folder: string) {
  try {
    const { data: objects } = await supabase.storage.from(bucket).list(folder, { limit: 1000 });
    if (objects && objects.length > 0) {
      await supabase.storage.from(bucket).remove(objects.map((o) => `${folder}/${o.name}`));
    }
  } catch {
    // ignore; see above
  }
}

/** Permanently deletes the signed-in person's account: their uploaded files first (course
 * images and GPX files don't cascade), then the account itself through the delete_my_account()
 * database function (hand-run SQL in supabase/delete_account.sql), which cascades to all their
 * rows. Finally clears the local session. Throws, with nothing deleted, if the function isn't
 * installed or the call fails. */
export async function deleteMyAccount(userId: string, ownPlanIds: string[]): Promise<void> {
  await Promise.all([
    ...ownPlanIds.map((planId) => removeFolder(COURSE_SEGMENTS_BUCKET, planId)),
    removeFolder(ROUTE_LIBRARY_BUCKET, userId),
  ]);
  const { error } = await supabase.rpc('delete_my_account');
  if (error) {
    if (error.code === 'PGRST202' || /could not find the function/i.test(error.message)) {
      throw new Error("Deleting accounts isn't switched on yet. Nothing was deleted. Please contact us and we'll delete it for you.");
    }
    throw new Error('Could not delete the account. Please try again, or contact us. (' + error.message + ')');
  }
  // The account no longer exists server-side, so only clear this browser's session.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
}

async function mapPlanRow(planRow: Record<string, any>): Promise<TrainingPlan> {
  const { data: weekRows, error: weeksErr } = await supabase
    .from('training_plan_weeks')
    .select('*')
    .eq('plan_id', planRow.id)
    .order('week_number', { ascending: true });
  if (weeksErr) throw weeksErr;

  return {
    id: planRow.id,
    isPrimary: planRow.is_primary ?? false,
    raceName: planRow.race_name,
    distanceGoal: planRow.distance_goal,
    ultraMiles: planRow.ultra_miles ?? null,
    firstTime: planRow.first_time,
    hillAccess: planRow.hill_access ?? '',
    gpxRoute: planRow.gpx_route ?? null,
    raceDate: planRow.race_date,
    raceStartTime: planRow.race_start_time ?? null,
    goalFinishMinutes: planRow.goal_finish_minutes != null ? Number(planRow.goal_finish_minutes) : null,
    currentWeeklyMiles: planRow.current_weekly_miles != null ? Number(planRow.current_weekly_miles) : null,
    longestRunMiles: planRow.longest_run_miles != null ? Number(planRow.longest_run_miles) : null,
    createdAt: planRow.created_at ?? undefined,
    raceResult: ['finished', 'dnf', 'dns', 'cancelled'].includes(planRow.race_result) ? (planRow.race_result as RaceResult) : null,
    raceFinishSeconds: planRow.race_finish_seconds != null ? Number(planRow.race_finish_seconds) : null,
    raceMilesCompleted: planRow.race_miles_completed != null ? Number(planRow.race_miles_completed) : null,
    raceDnfReason: toDnfReason(planRow.race_dnf_reason),
    raceResultNote: planRow.race_result_note ?? '',
    pace: planRow.pace ?? null,
    paceUnit: planRow.pace_unit ?? null,
    customPace: planRow.custom_pace ?? null,
    crewNotes: planRow.crew_notes ?? {},
    courseSegments: planRow.course_segments ?? null,
    mandatoryGearImage: planRow.mandatory_gear_image ?? null,
    mandatoryGearNotes: planRow.mandatory_gear_notes ?? '',
    totalWeeks: planRow.total_weeks,
    quote: planRow.quote ?? '',
    // Short-runway ultra plans are marked by their 'Race Prep' weeks, so a plan saved
    // before this existed keeps its original phase summary.
    phases: buildPhaseSummary(
      planRow.total_weeks,
      (weekRows ?? []).some((w) => w.phase === 'Race Prep'),
    ),
    rows: (weekRows ?? []).map((w) => ({
      week: w.week_number,
      phase: w.phase,
      mon: w.mon,
      tue: w.tue,
      wed: w.wed,
      thu: w.thu,
      fri: w.fri,
      sat: w.sat,
      sun: w.sun,
      totalMiles: Number(w.total_miles),
      totalHours: w.total_hours != null ? Number(w.total_hours) : undefined,
      isRaceWeek: w.is_race_week,
    })),
  };
}

/** Every race this user owns, primary first then soonest race date. */
export async function fetchTrainingPlans(userId: string): Promise<TrainingPlan[]> {
  const { data: rows, error } = await supabase
    .from('training_plans')
    .select('*')
    .eq('user_id', userId)
    .order('is_primary', { ascending: false })
    .order('race_date', { ascending: true });
  if (error) throw error;
  return Promise.all((rows ?? []).map(mapPlanRow));
}

/** Back-compat shim — the user's primary race (or the soonest one if
 * somehow none is flagged primary). Prefer fetchTrainingPlans. */
export async function fetchTrainingPlan(userId: string): Promise<TrainingPlan | null> {
  const plans = await fetchTrainingPlans(userId);
  return plans.find((p) => p.isPrimary) ?? plans[0] ?? null;
}

/** Fetches a plan by its id rather than by owner — used for the Crew Plan
 * screen when viewed by an accepted crew member, who doesn't own the plan
 * themselves. RLS ("crew members can view shared plans") is what actually
 * enforces that only accepted crew can read it; this function doesn't
 * check that itself. Returns null if the plan doesn't exist or RLS denies
 * access (Supabase returns no row rather than an error in that case). */
export async function fetchTrainingPlanById(planId: string): Promise<{ plan: TrainingPlan; ownerUserId: string } | null> {
  const { data: planRow, error: planErr } = await supabase.from('training_plans').select('*').eq('id', planId).maybeSingle();
  if (planErr) throw planErr;
  if (!planRow) return null;
  const plan = await mapPlanRow(planRow);
  return { plan, ownerUserId: planRow.user_id };
}

/** Saves edits made on the Crew Plan screen — race start time, goal finish
 * time, and per-aid-station notes. Deliberately separate from
 * saveTrainingPlan: this never touches training_plan_weeks, since the plan
 * generated from onboarding never changes, only this crew-logistics layer
 * on top of it does. */
export async function updateCrewPlan(
  userId: string,
  updates: {
    raceDate?: string;
    raceStartTime?: string | null;
    goalFinishMinutes?: number | null;
    crewNotes?: Record<string, CrewNoteEntry>;
    courseSegments?: CourseSegment[] | null;
    gpxRoute?: GpxRoute | null;
  },
) {
  const patch: Record<string, unknown> = {};
  if ('raceDate' in updates && updates.raceDate) patch.race_date = updates.raceDate;
  if ('raceStartTime' in updates) patch.race_start_time = updates.raceStartTime ?? null;
  if ('goalFinishMinutes' in updates) patch.goal_finish_minutes = updates.goalFinishMinutes ?? null;
  if ('crewNotes' in updates) patch.crew_notes = updates.crewNotes ?? {};
  if ('courseSegments' in updates) patch.course_segments = updates.courseSegments ?? null;
  if ('gpxRoute' in updates) patch.gpx_route = updates.gpxRoute ?? null;

  const { error } = await supabase.from('training_plans').update(patch).eq('user_id', userId);
  if (error) throw error;
}

/** Same as updateCrewPlan, but scoped by plan id instead of owner user id
 * — for the Chief Crew editing a plan that isn't their own. RLS ("chief
 * crew can edit shared plans") is what actually enforces they only succeed
 * on plans where they hold the chief role. */
export async function updateCrewPlanById(
  planId: string,
  updates: {
    raceDate?: string;
    raceStartTime?: string | null;
    goalFinishMinutes?: number | null;
    crewNotes?: Record<string, CrewNoteEntry>;
    courseSegments?: CourseSegment[] | null;
    gpxRoute?: GpxRoute | null;
    mandatoryGearImage?: string | null;
    mandatoryGearNotes?: string;
  },
) {
  const patch: Record<string, unknown> = {};
  if ('raceDate' in updates && updates.raceDate) patch.race_date = updates.raceDate;
  if ('raceStartTime' in updates) patch.race_start_time = updates.raceStartTime ?? null;
  if ('goalFinishMinutes' in updates) patch.goal_finish_minutes = updates.goalFinishMinutes ?? null;
  if ('crewNotes' in updates) patch.crew_notes = updates.crewNotes ?? {};
  if ('courseSegments' in updates) patch.course_segments = updates.courseSegments ?? null;
  if ('gpxRoute' in updates) patch.gpx_route = updates.gpxRoute ?? null;
  if ('mandatoryGearImage' in updates) patch.mandatory_gear_image = updates.mandatoryGearImage ?? null;
  if ('mandatoryGearNotes' in updates) patch.mandatory_gear_notes = updates.mandatoryGearNotes || null;

  // RLS doesn't error when it filters an update down to zero rows — it just
  // updates nothing — so without checking, a view-only crew member's save
  // would look like it succeeded. Only the owner and Chief Crew can edit.
  const { data, error } = await supabase.from('training_plans').update(patch).eq('id', planId).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("You don't have permission to edit this plan — only the runner and Chief Crew can.");
  }
}

// ─── Crew Plan — course segment images ───────────────────────────────────
// Elevation-profile images for a plan's course segments live in the
// private `course-segments` Storage bucket, keyed <planId>/<uuid>.<ext>.
// A CourseSegment's `profileImage` stores that object path prefixed
// `storage:`. Bundled BigFoot images use a plain asset URL and skip all
// of this. Bucket RLS (supabase/schema.sql): any accepted crew reads,
// owner / Chief Crew writes.

export const COURSE_SEGMENT_STORAGE_PREFIX = 'storage:';
const COURSE_SEGMENTS_BUCKET = 'course-segments';

/** Resolves a segment's `profileImage` to a value usable as an <img src>.
 * A `storage:`-prefixed path is a private bucket object and gets a
 * time-limited signed URL; anything else (a bundled asset URL) is
 * returned unchanged. Null if signing fails. */
export async function resolveCourseSegmentImage(profileImage: string): Promise<string | null> {
  if (!profileImage.startsWith(COURSE_SEGMENT_STORAGE_PREFIX)) return profileImage;
  const path = profileImage.slice(COURSE_SEGMENT_STORAGE_PREFIX.length);
  const { data, error } = await supabase.storage.from(COURSE_SEGMENTS_BUCKET).createSignedUrl(path, 60 * 60);
  if (error) return null;
  return data.signedUrl;
}

/** Uploads one elevation-profile image for a plan's course segment and
 * returns the value to store in `CourseSegment.profileImage` (a
 * `storage:`-prefixed object path). Throws if the bucket RLS rejects the
 * write (caller isn't the plan owner or Chief Crew) or the upload fails. */
export async function uploadCourseSegmentImage(planId: string, file: File): Promise<string> {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const path = `${planId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(COURSE_SEGMENTS_BUCKET).upload(path, file, {
    contentType: file.type || undefined,
    upsert: false,
  });
  if (error) throw error;
  return `${COURSE_SEGMENT_STORAGE_PREFIX}${path}`;
}

/** Best-effort delete of a previously uploaded segment image. No-op for a
 * non-storage value (bundled asset). Never throws — a leftover object is
 * harmless and cleanup shouldn't fail the edit that triggered it. */
export async function deleteCourseSegmentImage(profileImage: string): Promise<void> {
  if (!profileImage.startsWith(COURSE_SEGMENT_STORAGE_PREFIX)) return;
  const path = profileImage.slice(COURSE_SEGMENT_STORAGE_PREFIX.length);
  await supabase.storage.from(COURSE_SEGMENTS_BUCKET).remove([path]).then(
    () => {},
    () => {},
  );
}

// ─── Route Library ────────────────────────────────────────────────────────
// "Local Trails, Global Guru." Standalone GPX sharing — deliberately NOT
// wired into any race's own GPX upload. Any signed-in user can browse and
// upload; only the uploader can delete their own (RLS, supabase/schema.sql).

const ROUTE_LIBRARY_BUCKET = 'route-library';

function mapSharedRouteRow(row: any): SharedRoute {
  return {
    id: row.id,
    uploaderUserId: row.uploader_user_id,
    uploaderName: row.uploader_name ?? null,
    title: row.title,
    description: row.description ?? '',
    locationTag: row.location_tag ?? '',
    gpxRoute: row.gpx_route,
    gpxFilePath: row.gpx_file_path,
    referenceUrl: row.reference_url ?? null,
    createdAt: row.created_at,
  };
}

export async function fetchSharedRoutes(): Promise<SharedRoute[]> {
  const { data, error } = await supabase.from('shared_routes').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapSharedRouteRow);
}

/** `gpxRoute` is the already-parsed summary (parseGpxFile, same as every
 * other GPX upload in the app — see CrewPlan.tsx's handleGpxReplace for
 * the pattern); `file` is the original, uploaded as-is so it stays a real
 * downloadable GPX for whoever picks this route later. */
export async function uploadSharedRoute(
  userId: string,
  uploaderName: string,
  details: { title: string; description: string; locationTag: string; referenceUrl?: string },
  gpxRoute: GpxRoute,
  file: File,
): Promise<SharedRoute> {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'gpx';
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadErr } = await supabase.storage.from(ROUTE_LIBRARY_BUCKET).upload(path, file, {
    contentType: file.type || 'application/gpx+xml',
    upsert: false,
  });
  if (uploadErr) throw uploadErr;

  const { data, error } = await supabase
    .from('shared_routes')
    .insert({
      uploader_user_id: userId,
      uploader_name: uploaderName || null,
      title: details.title,
      description: details.description || null,
      location_tag: details.locationTag || null,
      gpx_route: gpxRoute,
      gpx_file_path: path,
      reference_url: details.referenceUrl?.trim() || null,
    })
    .select()
    .single();
  if (error) {
    // Best-effort cleanup — don't leave an orphaned file if the row
    // insert failed (e.g. a RLS/validation rejection).
    await supabase.storage.from(ROUTE_LIBRARY_BUCKET).remove([path]).then(
      () => {},
      () => {},
    );
    throw error;
  }
  return mapSharedRouteRow(data);
}

/** Time-limited signed URL for downloading one route's original GPX. */
export async function resolveSharedRouteDownloadUrl(gpxFilePath: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(ROUTE_LIBRARY_BUCKET).createSignedUrl(gpxFilePath, 60 * 60);
  if (error) return null;
  return data.signedUrl;
}

/** RLS only lets this succeed for the route's own uploader. Pass
 * `replacement` when the uploader is also swapping in a new GPX file — the
 * new file is uploaded and the row is updated before the old storage
 * object is removed, so a failure never leaves the route without a file. */
export async function updateSharedRoute(
  routeId: string,
  currentGpxFilePath: string,
  userId: string,
  details: { description: string; referenceUrl?: string },
  replacement?: { gpxRoute: GpxRoute; file: File },
): Promise<SharedRoute> {
  const update: Record<string, unknown> = {
    description: details.description || null,
    reference_url: details.referenceUrl?.trim() || null,
  };

  let newPath: string | null = null;
  if (replacement) {
    const ext = (replacement.file.name.split('.').pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'gpx';
    newPath = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadErr } = await supabase.storage.from(ROUTE_LIBRARY_BUCKET).upload(newPath, replacement.file, {
      contentType: replacement.file.type || 'application/gpx+xml',
      upsert: false,
    });
    if (uploadErr) throw uploadErr;
    update.gpx_route = replacement.gpxRoute;
    update.gpx_file_path = newPath;
  }

  const { data, error } = await supabase.from('shared_routes').update(update).eq('id', routeId).select().single();
  if (error) {
    if (newPath) {
      await supabase.storage.from(ROUTE_LIBRARY_BUCKET).remove([newPath]).then(
        () => {},
        () => {},
      );
    }
    throw error;
  }
  if (newPath) {
    await supabase.storage.from(ROUTE_LIBRARY_BUCKET).remove([currentGpxFilePath]).then(
      () => {},
      () => {},
    );
  }
  return mapSharedRouteRow(data);
}

/** RLS only lets this succeed for the route's own uploader. */
export async function deleteSharedRoute(routeId: string, gpxFilePath: string): Promise<void> {
  const { error } = await supabase.from('shared_routes').delete().eq('id', routeId);
  if (error) throw error;
  await supabase.storage.from(ROUTE_LIBRARY_BUCKET).remove([gpxFilePath]).then(
    () => {},
    () => {},
  );
}

// ─── Feedback ────────────────────────────────────────────────────────────
// Write-only from the app — the table has an insert policy and nothing else
// (supabase/schema.sql); the developer reads rows in the Supabase dashboard.

export async function submitFeedback(
  userId: string,
  fb: { category: FeedbackCategory; message: string; page: string; email: string | null; name: string | null },
): Promise<void> {
  const { error } = await supabase.from('feedback').insert({
    user_id: userId,
    user_email: fb.email,
    user_name: fb.name,
    category: fb.category,
    message: fb.message,
    page: fb.page,
    user_agent: navigator.userAgent.slice(0, 300),
  });
  if (error) throw error;
}

// ─── Crew Plan collaboration ─────────────────────────────────────────────

/** Invites someone (by email) to collaborate on a plan's Crew Plan screen.
 * Creates a 'pending' row — it becomes 'accepted' automatically the next
 * time anyone signs in with that email (see claimPendingInvites). There's
 * no email sent by the app itself — the person needs to know to sign up
 * or sign in with that exact address. */
export async function inviteCrewMember(ownerUserId: string, planId: string, email: string, makeChief: boolean = false) {
  const normalizedEmail = email.trim().toLowerCase();
  const { error } = await supabase
    .from('crew_plan_access')
    .upsert(
      { plan_id: planId, owner_user_id: ownerUserId, invited_email: normalizedEmail },
      { onConflict: 'plan_id,invited_email', ignoreDuplicates: true },
    );
  if (error) throw error;

  if (makeChief) {
    // ignoreDuplicates means the upsert above silently did nothing if
    // this email was already invited — fetch the row's id either way and
    // promote it explicitly, rather than trying to fold role-setting
    // into the upsert itself.
    const { data: row, error: fetchErr } = await supabase
      .from('crew_plan_access')
      .select('id')
      .eq('plan_id', planId)
      .eq('invited_email', normalizedEmail)
      .single();
    if (fetchErr) throw fetchErr;
    await promoteToChief(planId, row.id);
  }
}

/** Promotes one crew member to Chief Crew, demoting whoever currently
 * holds it first — the database's partial unique index (one chief per
 * plan) would reject inserting/updating a second one, so the existing
 * chief has to step down before the new one can step up, not after. */
export async function promoteToChief(planId: string, accessId: string) {
  const { error: demoteErr } = await supabase.from('crew_plan_access').update({ role: 'crew' }).eq('plan_id', planId).eq('role', 'chief');
  if (demoteErr) throw demoteErr;

  const { error: promoteErr } = await supabase.from('crew_plan_access').update({ role: 'chief' }).eq('id', accessId);
  if (promoteErr) throw promoteErr;
}

/** Steps a Chief Crew member back down to regular (view-only) crew. Only the
 * plan owner can do this (RLS: "owners manage their plan's crew access").
 * Checks a row actually changed, since RLS filters a disallowed update to
 * zero rows without raising an error. */
export async function demoteToCrew(accessId: string) {
  const { data, error } = await supabase.from('crew_plan_access').update({ role: 'crew' }).eq('id', accessId).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error("Couldn't change that crew member's role.");
}

export async function fetchCrewAccessList(planId: string): Promise<CrewAccessEntry[]> {
  const { data, error } = await supabase
    .from('crew_plan_access')
    .select('id, invited_email, status, role')
    .eq('plan_id', planId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({ id: r.id, invitedEmail: r.invited_email, status: r.status, role: r.role ?? 'crew' }));
}

// ─── Crew Plan check-in/check-out ────────────────────────────────────────
// A lightweight soft-lock so two people (owner + crew, or two crew
// members) don't silently overwrite each other while both have the Crew
// Plan screen open. Polling-based rather than a real-time websocket
// connection — deliberately simpler and more robust for this scale (a
// handful of crew, not hundreds of concurrent editors): no channel
// lifecycle to manage, and a dropped connection or backgrounded phone
// can't leave anyone in an inconsistent state, it just misses a poll.

export const CREW_PLAN_LOCK_TIMEOUT_MS = 3 * 60 * 1000; // no heartbeat for 3 minutes = treat as abandoned

export interface CrewPlanLockState {
  userId: string | null;
  name: string | null;
  startedAt: string | null;
}

export function isCrewPlanLockActive(lock: CrewPlanLockState): boolean {
  if (!lock.userId || !lock.startedAt) return false;
  return Date.now() - new Date(lock.startedAt).getTime() < CREW_PLAN_LOCK_TIMEOUT_MS;
}

export async function fetchCrewPlanLock(planId: string): Promise<CrewPlanLockState> {
  const { data, error } = await supabase
    .from('training_plans')
    .select('active_editor_user_id, active_editor_name, active_editor_started_at')
    .eq('id', planId)
    .single();
  if (error) throw error;
  return { userId: data.active_editor_user_id, name: data.active_editor_name, startedAt: data.active_editor_started_at };
}

/** Attempts to claim the editing lock. Succeeds if nobody else holds an
 * active one, or if this same user already does (re-entering the page).
 * Otherwise returns claimed: false with who currently has it, so the
 * caller can show a read-only view instead. Fetch-then-update rather than
 * a single atomic operation — a genuine simultaneous double-claim is
 * possible in principle, but vanishingly unlikely at this scale (a
 * handful of people, not a high-concurrency system) and not worth the
 * complexity of a database function for this. */
export async function claimCrewPlanLock(planId: string, userId: string, name: string): Promise<{ claimed: boolean; heldBy: CrewPlanLockState }> {
  const current = await fetchCrewPlanLock(planId);
  if (isCrewPlanLockActive(current) && current.userId !== userId) {
    return { claimed: false, heldBy: current };
  }
  const startedAt = new Date().toISOString();
  const { error } = await supabase
    .from('training_plans')
    .update({ active_editor_user_id: userId, active_editor_name: name, active_editor_started_at: startedAt })
    .eq('id', planId);
  if (error) throw error;
  return { claimed: true, heldBy: { userId, name, startedAt } };
}

/** Keeps an already-claimed lock fresh — call periodically while the
 * holder still has the page open, or it'll expire and let someone else
 * claim it out from under them. */
export async function heartbeatCrewPlanLock(planId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('training_plans')
    .update({ active_editor_started_at: new Date().toISOString() })
    .eq('id', planId)
    .eq('active_editor_user_id', userId);
  if (error) throw error;
}

/** Releases the lock — only succeeds if this user is the one currently
 * holding it, so a stale/delayed release call can't clear someone else's
 * active session. */
export async function releaseCrewPlanLock(planId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('training_plans')
    .update({ active_editor_user_id: null, active_editor_name: null, active_editor_started_at: null })
    .eq('id', planId)
    .eq('active_editor_user_id', userId);
  if (error) throw error;
}

/** A crew member's own role for a shared plan — used to decide whether
 * to show the Upload/Replace GPX control at all in shared mode. This is
 * a UI convenience only; the actual restriction is enforced server-side
 * by the enforce_gpx_route_chief_only trigger regardless of what this
 * returns. */
export async function fetchMyCrewRole(planId: string, userId: string): Promise<'crew' | 'chief' | null> {
  const { data, error } = await supabase
    .from('crew_plan_access')
    .select('role')
    .eq('plan_id', planId)
    .eq('crew_user_id', userId)
    .eq('status', 'accepted')
    .maybeSingle();
  if (error) throw error;
  return data?.role ?? null;
}

export async function removeCrewAccess(accessId: string) {
  const { error } = await supabase.from('crew_plan_access').delete().eq('id', accessId);
  if (error) throw error;
}

/** Called on every sign-in (see AppContext). Claims any pending invite(s)
 * addressed to this user's email by attaching their user id and flipping
 * status to 'accepted' — that's what actually activates the RLS policies
 * granting them access to the plan. A no-op if there are none, so it's
 * safe to call unconditionally every time. */
export async function claimPendingInvites(userId: string, email: string) {
  if (!email) return;
  const { error } = await supabase
    .from('crew_plan_access')
    .update({ crew_user_id: userId, status: 'accepted' })
    .eq('invited_email', email.trim().toLowerCase())
    .eq('status', 'pending');
  if (error) throw error;
}

/** All plans (accepted invites only) shared with this user as crew —
 * someone could conceivably be crewing for more than one runner. */
export async function fetchSharedPlans(userId: string): Promise<SharedPlanEntry[]> {
  const { data: accessRows, error: accessErr } = await supabase
    .from('crew_plan_access')
    .select('id, plan_id, owner_user_id')
    .eq('crew_user_id', userId)
    .eq('status', 'accepted');
  if (accessErr) throw accessErr;
  if (!accessRows || accessRows.length === 0) return [];

  const results = await Promise.all(
    accessRows.map(async (row) => {
      const fetched = await fetchTrainingPlanById(row.plan_id);
      if (!fetched) return null;
      // `profiles` is owner-select-only, so the runner's name comes
      // through this one narrow RPC instead of a normal query — see
      // get_plan_owner_name in schema.sql. Best-effort: a failure here
      // shouldn't hide the plan itself, just its owner's name.
      let ownerName: string | null = null;
      try {
        const { data } = await supabase.rpc('get_plan_owner_name', { p_plan_id: row.plan_id });
        ownerName = data ?? null;
      } catch {
        // leave ownerName null
      }
      return { accessId: row.id, ownerUserId: row.owner_user_id, ownerName, plan: fetched.plan };
    }),
  );
  return results.filter((r): r is SharedPlanEntry => r !== null);
}

// ─── Logged runs ─────────────────────────────────────────────────────────

function mapRunRow(r: any): LoggedRun {
  const totalSeconds = r.duration_seconds;
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const tempDigits = typeof r.temperature_label === 'string' ? r.temperature_label.match(/-?\d+/)?.[0] : undefined;
  return {
    id: r.id,
    date: r.run_date,
    distance: String(r.distance_miles),
    duration: formatDurationParts(days, hours, minutes, seconds),
    timeOfDay: r.time_of_day ?? '',
    paceLabel: r.pace_label ?? '—',
    temperature: r.temperature_label ?? '—',
    electrolytes: r.electrolytes_count > 0 && r.electrolytes_brand ? `${r.electrolytes_count}x ${r.electrolytes_brand}` : '—',
    nutrition: r.nutrition_count > 0 && r.nutrition_brand ? `${r.nutrition_count}x ${r.nutrition_brand}` : '—',
    comment: r.comment ?? '',
    routePoints: r.route_points ?? undefined,
    activityName: r.activity_name ?? undefined,
    activityType: r.activity_type ?? undefined,
    avgHeartRate: r.avg_heart_rate ?? undefined,
    maxHeartRate: r.max_heart_rate ?? undefined,
    minHeartRate: r.min_heart_rate ?? undefined,
    avgCadence: r.avg_cadence ?? undefined,
    maxCadence: r.max_cadence ?? undefined,
    elevationGainFt: r.elevation_gain_ft ?? undefined,
    elevationLossFt: r.elevation_loss_ft ?? undefined,
    // Raw, editable-form-shaped values — the fields above are all
    // display-formatted (e.g. duration as "1h 16m 25s"), which isn't safe
    // to parse back apart for repopulating the Log a Run form when
    // editing. These are the same values before formatting.
    raw: {
      distanceMiles: Number(r.distance_miles),
      days,
      hours,
      minutes,
      seconds,
      timeOfDay: r.time_of_day ?? '',
      temperature: tempDigits ?? '',
      electrolytesCount: r.electrolytes_count ?? 0,
      electrolytesBrand: r.electrolytes_brand ?? '',
      nutritionCount: r.nutrition_count ?? 0,
      nutritionBrand: r.nutrition_brand ?? '',
      comment: r.comment ?? '',
    },
  };
}

export async function fetchLoggedRuns(userId: string): Promise<LoggedRun[]> {
  const { data, error } = await supabase
    .from('logged_runs')
    .select('*')
    .eq('user_id', userId)
    .order('run_date', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapRunRow);
}

export interface NewRunInput {
  date: string;
  distanceMiles: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  timeOfDay: string;
  paceLabel: string;
  temperatureLabel: string;
  electrolytesCount: number;
  electrolytesBrand: string;
  nutritionCount: number;
  nutritionBrand: string;
  comment: string;
  routePoints?: { lat: number; lon: number }[]; // only set for GPX-imported runs
  activityName?: string;
  activityType?: string;
  avgHeartRate?: number;
  maxHeartRate?: number;
  minHeartRate?: number;
  avgCadence?: number;
  maxCadence?: number;
  elevationGainFt?: number;
  elevationLossFt?: number;
}

function runInputToRow(run: NewRunInput) {
  const totalSeconds = run.days * 86400 + run.hours * 3600 + run.minutes * 60 + run.seconds;
  return {
    run_date: run.date,
    distance_miles: run.distanceMiles,
    duration_seconds: totalSeconds,
    time_of_day: run.timeOfDay,
    pace_label: run.paceLabel,
    temperature_label: run.temperatureLabel,
    electrolytes_count: run.electrolytesCount,
    electrolytes_brand: run.electrolytesBrand,
    nutrition_count: run.nutritionCount,
    nutrition_brand: run.nutritionBrand,
    comment: run.comment,
  };
}

export async function insertLoggedRun(userId: string, run: NewRunInput): Promise<LoggedRun> {
  const { data, error } = await supabase
    .from('logged_runs')
    .insert({
      user_id: userId,
      ...runInputToRow(run),
      route_points: run.routePoints ?? null,
      activity_name: run.activityName ?? null,
      activity_type: run.activityType ?? null,
      avg_heart_rate: run.avgHeartRate ?? null,
      max_heart_rate: run.maxHeartRate ?? null,
      min_heart_rate: run.minHeartRate ?? null,
      avg_cadence: run.avgCadence ?? null,
      max_cadence: run.maxCadence ?? null,
      elevation_gain_ft: run.elevationGainFt ?? null,
      elevation_loss_ft: run.elevationLossFt ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return mapRunRow(data);
}

/** Updates an existing logged run. `preserveGpxMetadata` should be true
 * unless the person re-uploaded a fresh GPX during this edit — otherwise
 * an edit of a GPX-imported run's manual fields (say, fixing a typo in
 * comments) would silently wipe out its heart rate/cadence/route data by
 * writing nulls over it. */
export async function updateLoggedRun(runId: string, run: NewRunInput, preserveGpxMetadata: boolean): Promise<LoggedRun> {
  const patch: Record<string, unknown> = runInputToRow(run);
  if (!preserveGpxMetadata) {
    patch.route_points = run.routePoints ?? null;
    patch.activity_name = run.activityName ?? null;
    patch.activity_type = run.activityType ?? null;
    patch.avg_heart_rate = run.avgHeartRate ?? null;
    patch.max_heart_rate = run.maxHeartRate ?? null;
    patch.min_heart_rate = run.minHeartRate ?? null;
    patch.avg_cadence = run.avgCadence ?? null;
    patch.max_cadence = run.maxCadence ?? null;
    patch.elevation_gain_ft = run.elevationGainFt ?? null;
    patch.elevation_loss_ft = run.elevationLossFt ?? null;
  }
  const { data, error } = await supabase.from('logged_runs').update(patch).eq('id', runId).select().single();
  if (error) throw error;
  return mapRunRow(data);
}

export async function deleteLoggedRun(runId: string): Promise<void> {
  const { error } = await supabase.from('logged_runs').delete().eq('id', runId);
  if (error) throw error;
}

export async function updateLoggedRunTemperature(runId: string, label: string) {
  const { error } = await supabase.from('logged_runs').update({ temperature_label: label }).eq('id', runId);
  if (error) throw error;
}

// ─── Running background (past races + injuries) ─────────────────────────
// Both tables are owner-only in the database (supabase/running_background.sql):
// there is no read path for crew or other runners, by design.

export interface PastRaceInput {
  name: string;
  date: string;
  distance: string;
  finishSeconds: number | null;
  result: 'finished' | 'dnf';
  milesCompleted: number | null;
  dnfReason: DnfReason | '';
  notes: string;
}

export interface InjuryInput {
  area: string;
  status: 'current' | 'past';
  startedOn: string;
  cause: InjuryCause;
  notes: string;
}

function mapPastRaceRow(r: any): PastRace {
  return {
    id: r.id,
    name: r.race_name,
    date: r.race_date,
    distance: r.distance_label,
    finishSeconds: r.finish_seconds ?? null,
    result: r.result === 'dnf' ? 'dnf' : 'finished',
    milesCompleted: r.miles_completed != null ? Number(r.miles_completed) : null,
    dnfReason: toDnfReason(r.dnf_reason),
    notes: r.notes ?? '',
  };
}

function pastRaceColumns(input: PastRaceInput) {
  return {
    race_name: input.name.trim(),
    race_date: input.date,
    distance_label: input.distance.trim(),
    finish_seconds: input.finishSeconds,
    result: input.result,
    miles_completed: input.result === 'dnf' ? input.milesCompleted : null,
    dnf_reason: input.result === 'dnf' && input.dnfReason ? input.dnfReason : null,
    notes: input.notes.trim() || null,
  };
}

export async function fetchPastRaces(userId: string): Promise<PastRace[]> {
  const { data, error } = await supabase
    .from('runner_past_races')
    .select('*')
    .eq('user_id', userId)
    .order('race_date', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapPastRaceRow);
}

export async function insertPastRace(userId: string, input: PastRaceInput): Promise<PastRace> {
  const { data, error } = await supabase
    .from('runner_past_races')
    .insert({ user_id: userId, ...pastRaceColumns(input) })
    .select()
    .single();
  if (error) throw error;
  return mapPastRaceRow(data);
}

export async function updatePastRace(id: string, input: PastRaceInput): Promise<PastRace> {
  const { data, error } = await supabase.from('runner_past_races').update(pastRaceColumns(input)).eq('id', id).select().single();
  if (error) throw error;
  return mapPastRaceRow(data);
}

export async function deletePastRace(id: string): Promise<void> {
  const { error } = await supabase.from('runner_past_races').delete().eq('id', id);
  if (error) throw error;
}

function mapInjuryRow(r: any): Injury {
  return {
    id: r.id,
    area: r.body_area,
    status: r.status === 'past' ? 'past' : 'current',
    startedOn: r.started_on ?? '',
    cause: (['race', 'training', 'other', 'unsure'].includes(r.cause) ? r.cause : '') as InjuryCause,
    notes: r.notes ?? '',
  };
}

function injuryColumns(input: InjuryInput) {
  return {
    body_area: input.area.trim(),
    status: input.status,
    started_on: input.startedOn || null,
    cause: input.cause || null,
    notes: input.notes.trim() || null,
  };
}

export async function fetchInjuries(userId: string): Promise<Injury[]> {
  const { data, error } = await supabase
    .from('runner_injuries')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapInjuryRow);
}

export async function insertInjury(userId: string, input: InjuryInput): Promise<Injury> {
  const { data, error } = await supabase
    .from('runner_injuries')
    .insert({ user_id: userId, ...injuryColumns(input) })
    .select()
    .single();
  if (error) throw error;
  return mapInjuryRow(data);
}

export async function updateInjury(id: string, input: InjuryInput): Promise<Injury> {
  const { data, error } = await supabase.from('runner_injuries').update(injuryColumns(input)).eq('id', id).select().single();
  if (error) throw error;
  return mapInjuryRow(data);
}

export async function deleteInjury(id: string): Promise<void> {
  const { error } = await supabase.from('runner_injuries').delete().eq('id', id);
  if (error) throw error;
}

// re-exported for convenience where callers need duration math without a
// round-trip to the DB (e.g. computing pace client-side before insert)
export { durationToSeconds };
