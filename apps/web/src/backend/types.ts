import type {
  Area,
  CheckoutRequest,
  Entitlements,
  ChatMessage,
  ClubPhoto,
  ChatThread,
  CommunityClub,
  NewClubInput,
  NewReport,
  NewSeriesInput,
  Organizer,
  NewRacePost,
  LeaderboardEntry,
  NewSlotInput,
  Profile,
  ProfileUpdate,
  RaceAttendee,
  RacePost,
  SlotDetail,
  SlotSummary,
  UserRace,
  UserSlot,
} from '@pacemates/shared'

export interface Session {
  userId: string
  email: string | null
}

/** What changed, for screens that care (the reset-password page waits for recovery). */
export type AuthEvent = 'SIGNED_IN' | 'SIGNED_OUT' | 'PASSWORD_RECOVERY' | 'USER_UPDATED' | 'OTHER'

/** Errors whose message is safe to show to the user as-is. */
export class BackendError extends Error {
  override name = 'BackendError'
}

export interface DateRange {
  from: string
  to: string
}

/**
 * Everything the app needs from a backend. `demo` keeps data on the device; `supabase`
 * talks to the shared database, so other people see your workouts and messages.
 */
export interface Backend {
  readonly mode: 'demo' | 'supabase'

  getSession(): Promise<Session | null>
  onAuthChange(listener: (session: Session | null, event: AuthEvent) => void): () => void
  signIn(credentials: { email: string; password: string }): Promise<void>
  /** `needsEmailConfirmation`: the account exists but the user must click the emailed link. */
  signUp(input: {
    name: string
    email: string
    password: string
  }): Promise<{ needsEmailConfirmation: boolean }>
  /** Sends the sign-up confirmation email again. */
  resendConfirmation(email: string): Promise<void>
  /**
   * Emails a link that opens /reset-password signed in for recovery. Succeeds whether or not
   * the address has an account, so the form can't be used to find out who's registered.
   */
  requestPasswordReset(email: string): Promise<void>
  /** New password for the signed-in user, including a password-recovery session. */
  updatePassword(password: string): Promise<void>
  /** Deletes the signed-in user's account and everything that belongs to it, then signs out. */
  deleteAccount(): Promise<void>
  /** Demo only: sign in as one of the sample athletes. */
  signInAsSample?: () => Promise<void>
  /** Demo only: forget everything saved on this device. */
  resetDemo?: () => Promise<void>
  signOut(): Promise<void>

  getProfile(userId: string): Promise<Profile | null>
  updateProfile(patch: ProfileUpdate): Promise<Profile>
  /** Stores a square photo (already cropped and resized) as the profile picture; null removes it. */
  setAvatar(image: Blob | null): Promise<Profile>

  /** Workouts in the date range, optionally only those within an area. */
  listSlots(range: DateRange, area?: Area | null): Promise<SlotSummary[]>
  /** Who ran, rode and turned up most in the date range (whole country when area is null). */
  getLeaderboard(range: DateRange, area: Area | null): Promise<LeaderboardEntry[]>
  getSlot(slotId: string): Promise<SlotDetail | null>
  /** Workouts the user hosts or has joined, oldest first. */
  listUserSlots(userId: string): Promise<UserSlot[]>
  createSlot(input: NewSlotInput): Promise<SlotSummary>
  /** The host changes their workout's details (not once it's over or cancelled). */
  updateSlot(slotId: string, input: NewSlotInput): Promise<SlotSummary>
  cancelSlot(slotId: string): Promise<void>
  joinSlot(slotId: string): Promise<void>
  leaveSlot(slotId: string): Promise<void>

  listMessages(slotId: string): Promise<ChatMessage[]>
  sendMessage(slotId: string, content: string): Promise<ChatMessage>
  /** Calls `onChange` when a slot's chat gets new messages. */
  subscribeToMessages(slotId: string, onChange: () => void): () => void
  /** Chats for the workouts the signed-in user is part of. */
  listThreads(): Promise<ChatThread[]>
  /** Calls `onChange` when data changed somewhere else (another tab, another user). */
  subscribeToChanges(onChange: () => void): () => void

  /** How many people are going to each race, by race slug. */
  listRaceAttendance(): Promise<Record<string, number>>
  listRaceAttendees(raceSlug: string): Promise<RaceAttendee[]>
  listUserRaces(userId: string): Promise<UserRace[]>
  /** Mark the signed-in user as going (with an optional course), or null to stop going. */
  setRaceAttendance(
    raceSlug: string,
    attendance: { distanceKm: number | null } | null,
  ): Promise<void>
  /** A race's forum, oldest first; replies carry their parent's id. */
  listRacePosts(raceSlug: string): Promise<RacePost[]>
  createRacePost(raceSlug: string, post: NewRacePost): Promise<RacePost>
  deleteRacePost(postId: string): Promise<void>
  /** Calls `onChange` when a race's posts or attendance change. */
  subscribeToRace(raceSlug: string, onChange: () => void): () => void

  /** A club's photo grid, newest first. */
  listClubPhotos(clubSlug: string): Promise<ClubPhoto[]>
  /** Adds a photo (already resized) as the signed-in user. */
  addClubPhoto(clubSlug: string, image: Blob): Promise<ClubPhoto>
  /** Removes one of your own photos. */
  deleteClubPhoto(photoId: string): Promise<void>
  /** Clubs people added: approved ones, plus your own while they wait for review. */
  listCommunityClubs(): Promise<CommunityClub[]>
  /** Adds a club for review, as the signed-in user. */
  submitClub(input: NewClubInput): Promise<CommunityClub>

  /** The clubs the signed-in person asked to organise, with whether they're approved yet. */
  listMyOrganizerships(): Promise<Organizer[]>
  /** Asks to organise a club's sessions; the operator approves. */
  requestOrganizer(clubSlug: string, note: string | null): Promise<Organizer>
  /** Posts a weekly series for a club (approved organizers only). */
  createSeries(input: NewSeriesInput): Promise<SlotSummary[]>
  /** Cancels a series' sessions that haven't happened yet; returns how many. */
  cancelSeries(seriesId: string): Promise<number>

  /** Sends the operator a notice about content; works signed in or not. */
  reportContent(report: NewReport): Promise<void>

  /** What the signed-in person's plan unlocks (nothing when signed out). */
  getEntitlements(): Promise<Entitlements>
  /**
   * Starts paying for Plus or a race pass. Returns the address of the payment page to send the
   * person to; `null` means it was done right here (preview mode has no payments).
   */
  startCheckout(request: CheckoutRequest): Promise<{ url: string | null }>
  /** The payment provider's page for cancelling, changing card and invoices; null in preview mode. */
  openBillingPortal(): Promise<{ url: string | null }>
  /** Which of these people are Plus members, for the profile badge. */
  listPlusMembers(userIds: string[]): Promise<string[]>
  /** Preview mode only: stop the pretend subscription at the end of its period. */
  demoCancelPlus?: () => Promise<void>
}
