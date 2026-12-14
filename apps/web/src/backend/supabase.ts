import {
  distanceKm,
  NO_ENTITLEMENTS,
  parseEntitlements,
  type CheckoutRequest,
} from '@pacemates/shared'
import type {
  Organizer,
  ChatMessage,
  ChatThread,
  ClubPhoto,
  CommunityClub,
  LeaderboardEntry,
  Profile,
  ProfileUpdate,
  RaceAttendee,
  RacePost,
  SlotDetail,
  SlotSummary,
  UserSlot,
} from '@pacemates/shared'
import {
  createClient,
  type AuthChangeEvent,
  type PostgrestError,
  type Session as AuthSession,
} from '@supabase/supabase-js'
import { reportError } from '../lib/monitoring'
import { newClubSlug } from './clubSlug'
import { MESSAGES, waitSeconds } from './messages'
import { BackendError, type AuthEvent, type Backend, type Session } from './types'

/*
 * Talks to Supabase directly from the browser. Row-level security in the database decides
 * what each user may read or write; the SQL functions in
 * supabase/migrations/*_app_functions.sql shape the JSON this file reads.
 */

interface ProfileRow {
  id: string
  name: string
  avatar_url: string | null
  bio: string | null
  sports: Profile['sports']
  default_paces: Profile['defaultPaces']
  strava_id: string | null
  city: string | null
  onboarded_at: string | null
}

const PROFILE_COLUMNS =
  'id, name, avatar_url, bio, sports, default_paces, strava_id, city, onboarded_at'
/*
 * Until the database has the newer migrations (profiles.city, list_slots_near), fall back to
 * what an older schema has, so deploying the app before migrating doesn't break it.
 */
const LEGACY_PROFILE_COLUMNS =
  'id, name, avatar_url, bio, sports, default_paces, strava_id, onboarded_at'
const isMissingColumn = (error: PostgrestError) => error.code === '42703'
const isMissingFunction = (error: PostgrestError) => error.code === 'PGRST202'
const isMissingTable = (error: PostgrestError) =>
  error.code === 'PGRST205' || error.code === '42P01'

interface MessageRow {
  id: string
  slot_id: string
  content: string
  created_at: string
  sender: { id: string; name: string; avatar_url: string | null } | null
}

const MESSAGE_COLUMNS = 'id, slot_id, content, created_at, sender:profiles(id, name, avatar_url)'

interface PersonRow {
  id: string
  name: string
  avatar_url: string | null
}

interface RacePostRow {
  id: string
  race_slug: string
  parent_id: string | null
  topic: RacePost['topic']
  content: string
  created_at: string
  author: PersonRow | null
}

interface ClubPhotoRow {
  id: string
  club_slug: string
  path: string
  created_at: string
  author: PersonRow | null
}

interface ClubRow {
  slug: string
  name: string
  types: CommunityClub['types']
  city: string
  description: string
  schedule: string[]
  meeting_place: string | null
  website: string | null
  facebook: string | null
  instagram: string | null
  strava: string | null
  email: string | null
  lat: number
  lng: number
  status: CommunityClub['status']
}

/** Every column but submitted_by, which isn't readable: who added a club stays private. */
const CLUB_COLUMNS =
  'slug, name, types, city, description, schedule, meeting_place, website, facebook, instagram, strava, email, lat, lng, status'

const toCommunityClub = (row: ClubRow): CommunityClub => ({
  slug: row.slug,
  name: row.name,
  types: row.types,
  city: row.city,
  description: row.description,
  schedule: row.schedule,
  meetingPlace: row.meeting_place,
  level: null,
  membership: null,
  website: row.website,
  facebook: row.facebook,
  instagram: row.instagram,
  strava: row.strava,
  email: row.email,
  founded: null,
  location: { lat: row.lat, lng: row.lng },
  status: row.status,
})

const CLUB_PHOTO_COLUMNS = 'id, club_slug, path, created_at, author:profiles(id, name, avatar_url)'

const RACE_POST_COLUMNS =
  'id, race_slug, parent_id, topic, content, created_at, author:profiles(id, name, avatar_url)'

const person = (row: PersonRow | null) =>
  row
    ? { id: row.id, name: row.name, avatarUrl: row.avatar_url }
    : { id: 'unknown', name: 'Kažkas', avatarUrl: null }

const toRacePost = (row: RacePostRow): RacePost => ({
  id: row.id,
  raceSlug: row.race_slug,
  parentId: row.parent_id,
  topic: row.topic,
  content: row.content,
  createdAt: row.created_at,
  author: person(row.author),
})

/** Supabase Auth error codes, reworded for people. */
const AUTH_ERROR_CODES: Record<string, string> = {
  invalid_credentials: MESSAGES.wrongCredentials,
  email_not_confirmed: MESSAGES.emailNotConfirmed,
  user_already_exists: MESSAGES.emailTaken,
  email_exists: MESSAGES.emailTaken,
  weak_password: MESSAGES.weakPassword,
  same_password: MESSAGES.samePassword,
  email_address_invalid: MESSAGES.invalidEmail,
  validation_failed: MESSAGES.invalidEmail,
  over_email_send_rate_limit: MESSAGES.emailRateLimited,
  over_request_rate_limit: MESSAGES.rateLimited,
  otp_expired: MESSAGES.linkExpired,
  flow_state_expired: MESSAGES.linkExpired,
  session_not_found: MESSAGES.sessionExpired,
  session_expired: MESSAGES.sessionExpired,
  refresh_token_not_found: MESSAGES.sessionExpired,
  reauthentication_needed: MESSAGES.reauthNeeded,
  signup_disabled: MESSAGES.signupsDisabled,
  email_provider_disabled: MESSAGES.signupsDisabled,
}

/** Database and auth errors that are worth showing, matched on their text. */
const FRIENDLY_ERRORS: [RegExp, string][] = [
  [/workout is full/i, MESSAGES.full],
  [/workout is cancelled/i, MESSAGES.cancelled],
  [/workout is completed/i, MESSAGES.completed],
  [/workout has finished/i, MESSAGES.workoutFinished],
  [/new start is in the past/i, MESSAGES.startInPast],
  [/fewer places than people going/i, MESSAGES.fewerPlacesThanGoing],
  [/only the host can edit/i, MESSAGES.hostOnlyEdit],
  [/reply must belong|replies can only/i, MESSAGES.notAllowed],
  [/only approved organizers/i, MESSAGES.notOrganizer],
  [/series has 2 to 12 weeks/i, MESSAGES.seriesWeeks],
  [/rate limit/i, MESSAGES.rateLimited],
  [/too many requests/i, MESSAGES.rateLimited],
  [/invalid login credentials/i, MESSAGES.wrongCredentials],
  [/email not confirmed/i, MESSAGES.emailNotConfirmed],
  [/user already registered/i, MESSAGES.emailTaken],
  [/password should (be at least|contain)/i, MESSAGES.weakPassword],
  [/different from the old password/i, MESSAGES.samePassword],
  [/invalid format|unable to validate email/i, MESSAGES.invalidEmail],
  [/jwt expired|auth session missing|refresh token/i, MESSAGES.sessionExpired],
  [/link is invalid or has expired|token has expired|otp/i, MESSAGES.linkExpired],
  [/violates check constraint/i, MESSAGES.invalidInput],
  [/row-level security|permission denied/i, MESSAGES.notAllowed],
  [/sign in to/i, MESSAGES.signInFirst],
  [/timeouterror|timed out/i, MESSAGES.timeout],
  [/failed to fetch|network ?error|load failed/i, MESSAGES.offline],
]

function fail(error: PostgrestError | { message: string; code?: string }): never {
  const seconds = /only request this after (\d+) seconds/i.exec(error.message)?.[1]
  if (seconds) throw new BackendError(waitSeconds(Number(seconds)))
  const byCode = error.code ? AUTH_ERROR_CODES[error.code] : undefined
  const friendly = byCode ?? FRIENDLY_ERRORS.find(([pattern]) => pattern.test(error.message))?.[1]
  if (friendly) throw new BackendError(friendly)
  // Something we didn't plan for: tell the person plainly and record the details.
  reportError(new Error(`Supabase: ${error.message}`), { code: error.code })
  throw new BackendError(MESSAGES.unknown)
}

const toProfile = (row: ProfileRow): Profile => ({
  id: row.id,
  name: row.name,
  avatarUrl: row.avatar_url,
  bio: row.bio,
  sports: row.sports,
  defaultPaces: row.default_paces,
  stravaId: row.strava_id,
  city: row.city ?? null,
  onboarded: row.onboarded_at !== null,
})

const AVATARS = 'avatars'
const CLUB_PHOTOS = 'club-photos'
/** Newest photos loaded for a club's grid. */
const CLUB_PHOTO_LIMIT = 60
/** One photo per person, replaced in place; the URL carries a version to skip stale caches. */
const avatarPath = (userId: string) => `${userId}/avatar`

const toMessage = (row: MessageRow): ChatMessage => ({
  id: row.id,
  slotId: row.slot_id,
  content: row.content,
  createdAt: row.created_at,
  sender: row.sender
    ? { id: row.sender.id, name: row.sender.name, avatarUrl: row.sender.avatar_url }
    : { id: 'unknown', name: 'Kažkas', avatarUrl: null },
})

const toSession = (session: AuthSession | null): Session | null =>
  session ? { userId: session.user.id, email: session.user.email ?? null } : null

const toAuthEvent = (event: AuthChangeEvent): AuthEvent =>
  event === 'SIGNED_IN' ||
  event === 'SIGNED_OUT' ||
  event === 'PASSWORD_RECOVERY' ||
  event === 'USER_UPDATED'
    ? event
    : 'OTHER'

/*
 * On a weak signal a request can hang for minutes, leaving a spinner that never stops. Give
 * every call to Supabase a deadline instead, so the person gets a clear message and can retry.
 */
const REQUEST_TIMEOUT_MS = 20_000
/** Newest chat messages and forum posts loaded at once – old ones fall off the end. */
const MESSAGE_LIMIT = 300
const RACE_POST_LIMIT = 500
const UPLOAD_TIMEOUT_MS = 90_000

export function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}) {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const ms = url.includes('/storage/v1/') ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS
  const controller = new AbortController()
  const timer = setTimeout(
    () => controller.abort(new DOMException('Request timed out', 'TimeoutError')),
    ms,
  )
  const outer = init.signal
  if (outer?.aborted) controller.abort(outer.reason)
  else outer?.addEventListener('abort', () => controller.abort(outer.reason), { once: true })
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer))
}

/** Where links in auth emails land: /auth/callback reads the result and moves on. */
const callbackUrl = () => `${window.location.origin}/auth/callback`

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const supabase = createClient(url, anonKey, {
    global: { fetch: fetchWithTimeout },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Email links carry the session in the URL #fragment. The implicit flow lets a link
      // work even when it's opened in a different browser than the one that asked for it.
      detectSessionInUrl: true,
      flowType: 'implicit',
    },
  })

  const toClubPhoto = (row: ClubPhotoRow): ClubPhoto => ({
    id: row.id,
    clubSlug: row.club_slug,
    url: supabase.storage.from(CLUB_PHOTOS).getPublicUrl(row.path).data.publicUrl,
    createdAt: row.created_at,
    author: person(row.author),
  })

  async function requireUserId(): Promise<string> {
    const { data } = await supabase.auth.getSession()
    if (!data.session) throw new BackendError(MESSAGES.signInFirst)
    return data.session.user.id
  }

  async function updateProfile(patch: ProfileUpdate): Promise<Profile> {
    const userId = await requireUserId()
    const row: Partial<ProfileRow> = {}
    if (patch.name !== undefined) row.name = patch.name.trim()
    if (patch.bio !== undefined) row.bio = patch.bio
    if (patch.sports !== undefined) row.sports = patch.sports
    if (patch.defaultPaces !== undefined) row.default_paces = patch.defaultPaces
    if (patch.stravaId !== undefined) row.strava_id = patch.stravaId
    if (patch.avatarUrl !== undefined) row.avatar_url = patch.avatarUrl
    if (patch.city !== undefined) row.city = patch.city
    if (patch.onboarded) row.onboarded_at = new Date().toISOString()
    if (row.name !== undefined && row.name.length < 2) throw new BackendError(MESSAGES.nameRequired)
    const save = (values: Partial<ProfileRow>, columns: string) =>
      supabase.from('profiles').update(values).eq('id', userId).select(columns).single<ProfileRow>()
    let { data, error } = await save(row, PROFILE_COLUMNS)
    if (error && isMissingColumn(error)) {
      const { city: _, ...rest } = row
      ;({ data, error } = await save(rest, LEGACY_PROFILE_COLUMNS))
    }
    if (error) fail(error)
    return toProfile(data!)
  }

  return {
    mode: 'supabase',

    async getSession() {
      const { data } = await supabase.auth.getSession()
      return toSession(data.session)
    },

    onAuthChange(listener) {
      const { data } = supabase.auth.onAuthStateChange((event, session) =>
        listener(toSession(session), toAuthEvent(event)),
      )
      return () => data.subscription.unsubscribe()
    },

    async signIn({ email, password }) {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) fail(error)
    },

    async signUp({ name, email, password }) {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: callbackUrl(),
          // Read by the handle_new_user() trigger to name the profile.
          data: { name: name.trim(), terms_accepted_at: new Date().toISOString() },
        },
      })
      if (error) fail(error)
      // With email confirmation on, an address that's already registered gets the same
      // answer as a new one (no session), so the form can't reveal who has an account.
      return { needsEmailConfirmation: !data.session }
    },

    async resendConfirmation(email) {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: callbackUrl() },
      })
      if (error) fail(error)
    },

    async requestPasswordReset(email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: callbackUrl(),
      })
      if (error) fail(error)
    },

    async updatePassword(password) {
      const { data } = await supabase.auth.getSession()
      if (!data.session) throw new BackendError(MESSAGES.linkExpired)
      const { error } = await supabase.auth.updateUser({ password })
      if (error) fail(error)
    },

    async deleteAccount() {
      const userId = await requireUserId()
      // A subscription must not outlive the account it belongs to: stop it first, and refuse to
      // delete if that fails, so nobody keeps being charged for an account that no longer exists.
      const { data: plan } = await supabase.rpc('my_entitlements')
      if (['trialing', 'active', 'past_due'].includes(parseEntitlements(plan).status)) {
        try {
          await billing({ action: 'cancel' })
        } catch {
          throw new BackendError(MESSAGES.cancelSubscriptionFirst)
        }
      }
      // Storage files aren't rows that cascade, so remove the photos first (best effort).
      await supabase.storage.from(AVATARS).remove([avatarPath(userId)])
      const { data: photos } = await supabase
        .from('club_photos')
        .select('path')
        .eq('author_id', userId)
        .returns<{ path: string }[]>()
      if (photos?.length) await supabase.storage.from(CLUB_PHOTOS).remove(photos.map((p) => p.path))
      const { error } = await supabase.rpc('delete_account')
      if (error) fail(error)
      // The login no longer exists; drop the local session without calling the server.
      await supabase.auth.signOut({ scope: 'local' })
    },

    async signOut() {
      const { error } = await supabase.auth.signOut()
      // Already signed out on the server (e.g. expired): still clear this device.
      if (error) await supabase.auth.signOut({ scope: 'local' })
    },

    async getProfile(userId) {
      const load = (columns: string) =>
        supabase.from('profiles').select(columns).eq('id', userId).maybeSingle<ProfileRow>()
      let { data, error } = await load(PROFILE_COLUMNS)
      if (error && isMissingColumn(error)) ({ data, error } = await load(LEGACY_PROFILE_COLUMNS))
      if (error) fail(error)
      return data ? toProfile(data) : null
    },

    updateProfile,

    async setAvatar(image) {
      const userId = await requireUserId()
      const bucket = supabase.storage.from(AVATARS)
      if (image === null) {
        // Best effort: once the profile stops pointing at it, the old file is unreachable anyway.
        await bucket.remove([avatarPath(userId)])
        return updateProfile({ avatarUrl: null })
      }
      const { error } = await bucket.upload(avatarPath(userId), image, {
        upsert: true,
        contentType: image.type || 'image/jpeg',
        cacheControl: '3600',
      })
      if (error) {
        reportError(new Error(`Avatar upload: ${error.message}`))
        throw new BackendError(MESSAGES.photoUpload)
      }
      const { publicUrl } = bucket.getPublicUrl(avatarPath(userId)).data
      return updateProfile({ avatarUrl: `${publicUrl}?v=${Date.now()}` })
    },

    async listSlots({ from, to }, area) {
      const { data, error } = area
        ? await supabase.rpc('list_slots_near', {
            p_from: from,
            p_to: to,
            p_lat: area.lat,
            p_lng: area.lng,
            p_radius_m: area.radiusKm * 1000,
          })
        : await supabase.rpc('list_slots', { p_from: from, p_to: to })
      if (error && area && isMissingFunction(error)) {
        const all = await this.listSlots({ from, to })
        return all.filter((slot) => distanceKm(area, slot.meetingPoint) <= area.radiusKm)
      }
      if (error) fail(error)
      return data as SlotSummary[]
    },

    async getLeaderboard({ from, to }, area) {
      const { data, error } = await supabase.rpc('leaderboard', {
        p_from: from,
        p_to: to,
        p_lat: area?.lat ?? null,
        p_lng: area?.lng ?? null,
        p_radius_m: area ? area.radiusKm * 1000 : null,
      })
      if (error) fail(error)
      return data as LeaderboardEntry[]
    },

    async getSlot(slotId) {
      const { data, error } = await supabase.rpc('get_slot', { p_id: slotId })
      if (error) fail(error)
      return (data as SlotDetail | null) ?? null
    },

    async listUserSlots(userId) {
      const { data, error } = await supabase.rpc('list_user_slots', { p_user: userId })
      if (error) fail(error)
      return data as UserSlot[]
    },

    async createSlot(input) {
      await requireUserId()
      const { data, error } = await supabase.rpc('create_slot', { p: input })
      if (error) fail(error)
      return data as SlotSummary
    },

    async updateSlot(slotId, input) {
      await requireUserId()
      const { data, error } = await supabase.rpc('update_slot', { p_id: slotId, p: input })
      if (error) fail(error)
      return data as SlotSummary
    },

    async cancelSlot(slotId) {
      const userId = await requireUserId()
      const { data, error } = await supabase
        .from('workout_slots')
        .update({ status: 'CANCELLED' })
        .eq('id', slotId)
        .eq('host_id', userId)
        .select('id')
      if (error) fail(error)
      if (data.length === 0) throw new BackendError(MESSAGES.hostOnlyCancel)
    },

    async joinSlot(slotId) {
      const userId = await requireUserId()
      const { error } = await supabase
        .from('slot_participants')
        .upsert({ slot_id: slotId, user_id: userId }, { ignoreDuplicates: true })
      if (error) fail(error)
    },

    async leaveSlot(slotId) {
      const userId = await requireUserId()
      const { data: slot } = await supabase
        .from('workout_slots')
        .select('host_id')
        .eq('id', slotId)
        .maybeSingle<{ host_id: string }>()
      if (slot?.host_id === userId) {
        throw new BackendError(MESSAGES.hostCantLeave)
      }
      const { error } = await supabase
        .from('slot_participants')
        .delete()
        .eq('slot_id', slotId)
        .eq('user_id', userId)
      if (error) fail(error)
    },

    async listMessages(slotId) {
      const { data, error } = await supabase
        .from('slot_messages')
        .select(MESSAGE_COLUMNS)
        .eq('slot_id', slotId)
        // The latest messages are what matter; a busy chat never loads unbounded.
        .order('created_at', { ascending: false })
        .limit(MESSAGE_LIMIT)
        .returns<MessageRow[]>()
      if (error) fail(error)
      return data.map(toMessage).reverse()
    },

    async sendMessage(slotId, content) {
      const userId = await requireUserId()
      const text = content.trim()
      if (text.length === 0) throw new BackendError(MESSAGES.emptyMessage)
      const { data, error } = await supabase
        .from('slot_messages')
        .insert({ slot_id: slotId, sender_id: userId, content: text })
        .select(MESSAGE_COLUMNS)
        .single<MessageRow>()
      if (error) {
        if (/row-level security/i.test(error.message)) {
          throw new BackendError(MESSAGES.joinToChat)
        }
        fail(error)
      }
      return toMessage(data)
    },

    subscribeToMessages(slotId, onChange) {
      const channel = supabase
        .channel(`slot-messages:${slotId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'slot_messages',
            filter: `slot_id=eq.${slotId}`,
          },
          () => onChange(),
        )
        .subscribe()
      return () => void supabase.removeChannel(channel)
    },

    async listThreads() {
      const { data, error } = await supabase.rpc('list_threads')
      if (error) fail(error)
      return data as ChatThread[]
    },

    subscribeToChanges(onChange) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const debounced = () => {
        clearTimeout(timer)
        timer = setTimeout(onChange, 400)
      }
      const channel = supabase
        .channel('timeline-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'workout_slots' }, debounced)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'slot_participants' },
          debounced,
        )
        .subscribe()
      return () => {
        clearTimeout(timer)
        void supabase.removeChannel(channel)
      }
    },

    async listRaceAttendance() {
      const { data, error } = await supabase.rpc('race_attendance_counts')
      if (error) fail(error)
      const counts: Record<string, number> = {}
      for (const row of data as { race_slug: string; attendees: number }[]) {
        counts[row.race_slug] = Number(row.attendees)
      }
      return counts
    },

    async listRaceAttendees(raceSlug) {
      const { data, error } = await supabase
        .from('race_attendees')
        .select('distance_km, created_at, profile:profiles(id, name, avatar_url)')
        .eq('race_slug', raceSlug)
        .order('created_at')
        .returns<{ distance_km: number | null; created_at: string; profile: PersonRow | null }[]>()
      if (error) fail(error)
      return data.map((row): RaceAttendee => ({
        ...person(row.profile),
        distanceKm: row.distance_km,
        joinedAt: row.created_at,
      }))
    },

    async listUserRaces(userId) {
      const { data, error } = await supabase
        .from('race_attendees')
        .select('race_slug, distance_km')
        .eq('user_id', userId)
        .returns<{ race_slug: string; distance_km: number | null }[]>()
      if (error) fail(error)
      return data.map((row) => ({ raceSlug: row.race_slug, distanceKm: row.distance_km }))
    },

    async setRaceAttendance(raceSlug, attendance) {
      const userId = await requireUserId()
      if (attendance === null) {
        const { error } = await supabase
          .from('race_attendees')
          .delete()
          .eq('race_slug', raceSlug)
          .eq('user_id', userId)
        if (error) fail(error)
        return
      }
      const { error } = await supabase
        .from('race_attendees')
        .upsert({ race_slug: raceSlug, user_id: userId, distance_km: attendance.distanceKm })
      if (error) fail(error)
    },

    async listRacePosts(raceSlug) {
      const { data, error } = await supabase
        .from('race_posts')
        .select(RACE_POST_COLUMNS)
        .eq('race_slug', raceSlug)
        .order('created_at', { ascending: false })
        .limit(RACE_POST_LIMIT)
        .returns<RacePostRow[]>()
      if (error) fail(error)
      return data.map(toRacePost).reverse()
    },

    async createRacePost(raceSlug, post) {
      const userId = await requireUserId()
      const content = post.content.trim()
      if (content.length === 0) throw new BackendError(MESSAGES.emptyMessage)
      if (content.length > 2000) throw new BackendError(MESSAGES.longMessage)
      const { data, error } = await supabase
        .from('race_posts')
        .insert({
          race_slug: raceSlug,
          author_id: userId,
          parent_id: post.parentId,
          topic: post.topic,
          content,
        })
        .select(RACE_POST_COLUMNS)
        .single<RacePostRow>()
      if (error) fail(error)
      return toRacePost(data)
    },

    async deleteRacePost(postId) {
      await requireUserId()
      const { data, error } = await supabase
        .from('race_posts')
        .delete()
        .eq('id', postId)
        .select('id')
      if (error) fail(error)
      if (data.length === 0) throw new BackendError(MESSAGES.notAllowed)
    },

    subscribeToRace(raceSlug, onChange) {
      const filter = `race_slug=eq.${raceSlug}`
      const channel = supabase
        .channel(`race:${raceSlug}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'race_posts', filter }, () =>
          onChange(),
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'race_attendees', filter },
          () => onChange(),
        )
        .subscribe()
      return () => void supabase.removeChannel(channel)
    },

    async listClubPhotos(clubSlug) {
      const { data, error } = await supabase
        .from('club_photos')
        .select(CLUB_PHOTO_COLUMNS)
        .eq('club_slug', clubSlug)
        .order('created_at', { ascending: false })
        .limit(CLUB_PHOTO_LIMIT)
        .returns<ClubPhotoRow[]>()
      if (error) fail(error)
      return data.map(toClubPhoto)
    },

    async addClubPhoto(clubSlug, image) {
      const userId = await requireUserId()
      const bucket = supabase.storage.from(CLUB_PHOTOS)
      const ext = image.type === 'image/webp' ? 'webp' : 'jpg'
      // Always in the uploader's own folder – the storage rules and the table both insist.
      const path = `${userId}/${clubSlug}/${crypto.randomUUID()}.${ext}`
      const upload = await bucket.upload(path, image, {
        contentType: ext === 'webp' ? 'image/webp' : 'image/jpeg',
        cacheControl: '31536000',
      })
      if (upload.error) {
        reportError(new Error(`Club photo upload: ${upload.error.message}`))
        throw new BackendError(MESSAGES.photoUpload)
      }
      const { data, error } = await supabase
        .from('club_photos')
        .insert({ club_slug: clubSlug, author_id: userId, path })
        .select(CLUB_PHOTO_COLUMNS)
        .single<ClubPhotoRow>()
      if (error) {
        await bucket.remove([path])
        fail(error)
      }
      return toClubPhoto(data)
    },

    async deleteClubPhoto(photoId) {
      await requireUserId()
      const { data, error } = await supabase
        .from('club_photos')
        .delete()
        .eq('id', photoId)
        .select('path')
        .returns<{ path: string }[]>()
      if (error) fail(error)
      if (data.length === 0) throw new BackendError(MESSAGES.notAllowed)
      await supabase.storage.from(CLUB_PHOTOS).remove(data.map((p) => p.path))
    },

    async listCommunityClubs() {
      const { data, error } = await supabase
        .from('club_submissions')
        .select(CLUB_COLUMNS)
        .in('status', ['APPROVED', 'PENDING'])
        .order('name')
        .limit(500)
        .returns<ClubRow[]>()
      if (error) {
        // Deployed before the migration: just the listed clubs.
        if (isMissingTable(error)) return []
        fail(error)
      }
      return data.map(toCommunityClub)
    },

    async listMyOrganizerships() {
      const userId = await requireUserId()
      const { data, error } = await supabase
        .from('club_organizers')
        .select('club_slug, status')
        .eq('user_id', userId)
      if (error) fail(error)
      return data.map((r) => ({
        clubSlug: r.club_slug as string,
        status: r.status as Organizer['status'],
      }))
    },

    async requestOrganizer(clubSlug, note) {
      const userId = await requireUserId()
      const { error } = await supabase
        .from('club_organizers')
        .insert({ club_slug: clubSlug, user_id: userId, note })
      if (error && error.code !== '23505') fail(error)
      return { clubSlug, status: 'PENDING' }
    },

    async createSeries(input) {
      await requireUserId()
      const { data, error } = await supabase.rpc('create_slot_series', {
        p: input.slot,
        p_club: input.clubSlug,
        p_weeks: input.weeks,
      })
      if (error) fail(error)
      return data as SlotSummary[]
    },

    async cancelSeries(seriesId) {
      await requireUserId()
      const { data, error } = await supabase.rpc('cancel_slot_series', { p_series: seriesId })
      if (error) fail(error)
      return data as number
    },

    async submitClub(input) {
      const userId = await requireUserId()
      const { data, error } = await supabase
        .from('club_submissions')
        .insert({
          slug: newClubSlug(input.name),
          name: input.name,
          types: input.types,
          city: input.city,
          description: input.description,
          schedule: input.schedule,
          meeting_place: input.meetingPlace,
          website: input.website,
          facebook: input.facebook,
          instagram: input.instagram,
          strava: input.strava,
          email: input.email,
          lat: input.location.lat,
          lng: input.location.lng,
          submitted_by: userId,
        })
        .select(CLUB_COLUMNS)
        .single<ClubRow>()
      if (error) fail(error)
      return toCommunityClub(data)
    },

    async reportContent(report) {
      const { data } = await supabase.auth.getSession()
      if (!data.session && (!report.reporterName || !report.reporterEmail)) {
        throw new BackendError(MESSAGES.reporterDetails)
      }
      // No .select(): reports can be sent but never read back through the API.
      const { error } = await supabase.from('content_reports').insert({
        subject: report.subject,
        path: report.path,
        target_id: report.targetId,
        reason: report.reason,
        details: report.details,
        reporter_name: report.reporterName,
        reporter_email: report.reporterEmail,
      })
      if (error) fail(error)
    },

    async getEntitlements() {
      const { data: auth } = await supabase.auth.getSession()
      if (!auth.session) return NO_ENTITLEMENTS
      const { data, error } = await supabase.rpc('my_entitlements')
      if (error) fail(error)
      return parseEntitlements(data)
    },

    async startCheckout(request: CheckoutRequest) {
      await requireUserId()
      return billing({ action: 'checkout', request })
    },

    async openBillingPortal() {
      await requireUserId()
      return billing({ action: 'portal' })
    },

    async listPlusMembers(userIds) {
      const ids = [...new Set(userIds)].slice(0, 50)
      if (ids.length === 0) return []
      const { data: auth } = await supabase.auth.getSession()
      if (!auth.session) return []
      const { data, error } = await supabase.rpc('plus_among', { p_users: ids })
      if (error) fail(error)
      return Array.isArray(data) ? data.filter((x): x is string => typeof x === 'string') : []
    },
  }

  /**
   * Talks to the `billing` edge function (supabase/functions/billing), which holds the payment
   * provider's secret key. It answers { url } to send the person to, or { error: code }.
   */
  async function billing(body: {
    action: 'checkout' | 'portal' | 'cancel'
    request?: CheckoutRequest
  }): Promise<{ url: string | null }> {
    const { data, error } = await supabase.functions.invoke('billing', {
      body: { ...body, returnUrl: window.location.origin },
    })
    if (error) {
      // A non-2xx answer carries the function's JSON in error.context.
      let code: string | undefined
      try {
        code = ((await (error as { context?: Response }).context?.json()) as { error?: string })
          ?.error
      } catch {
        code = undefined
      }
      if (code === 'already_has_access') throw new BackendError(MESSAGES.alreadyHaveAccess)
      if (code === 'payments_off') throw new BackendError(MESSAGES.paymentsOff)
      if (code === 'unauthorized') throw new BackendError(MESSAGES.signInFirst)
      reportError(new Error(`billing: ${error.message}`), { code })
      throw new BackendError(
        /failed to fetch|network/i.test(error.message) ? MESSAGES.offline : MESSAGES.paymentFailed,
      )
    }
    const url = (data as { url?: unknown } | null)?.url
    return { url: typeof url === 'string' && url.startsWith('https://') ? url : null }
  }
}
