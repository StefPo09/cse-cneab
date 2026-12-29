import type { MediaInfo } from "@/lib/media";
import type { EventCategory } from "@/lib/events";
import type { CacheTag } from "@/lib/cache-tags";
import { PUBLIC_PATHS, publicPath } from "@/lib/public-paths";
import { createPasskey, getPasskey } from "@/lib/webauthn";
import { READ_TIMEOUT_MS } from "@/lib/polling";

export const ROLE_LABELS = {
  admin: "Administrator",
  president: "Președinte",
  vice_president: "Vicepreședinte",
  secretary: "Secretar Executiv",
  user: "Utilizator",
} as const;

export const FAQ_CATEGORIES = {
  about: "Despre CȘE și reprezentare",
  bex: "Biroul Executiv",
  events: "Evenimente și participare",
  feedback: "Idei, feedback și sesizări",
  elections: "Alegeri și implicare",
  documents: "Documente și informații oficiale",
} as const;

export type FaqCategory = keyof typeof FAQ_CATEGORIES;

export type Faq = {
  id: number;
  question: string;
  answer: string;
  category: FaqCategory;
  display_order: number;
  status: "draft" | "published" | "archived";
  created_at: string;
  updated_at: string;
};

export type FaqInput = Pick<Faq, "question" | "answer" | "category" | "display_order" | "status">;

export type User = {
  username: string;
  display_name: string;
  role: keyof typeof ROLE_LABELS;
  member_id: number | null;
  must_change_password?: boolean;
};

export type Account = {
  id: number;
  /** Permanent database name, such as "user_2". */
  code: string;
  username: string;
  first_name: string;
  last_name: string;
  email: string | null;
  role: User["role"];
  member_id: number | null;
  is_active: boolean;
  must_change_password: boolean;
};

export type AccountInput = {
  /** Empty means: generate it from the names. */
  username: string;
  first_name: string;
  last_name: string;
  email: string | null;
  role: User["role"];
  member_id: number | null;
  password: string;
};

export type LoginBan = {
  id: string;
  banned_at: string | null;
  browser: string | null;
  username: string | null;
};

export type StaffNotification = {
  id: number;
  title: string;
  message: string;
  priority: "normal" | "important";
  kind: "new" | "important" | "warning";
  details: string | null;
  href: string | null;
  created_at: string;
  read_at: string | null;
};

export type Feedback = {
  id: number;
  name: string | null;
  email: string | null;
  phone: string | null;
  category: string;
  message: string;
  status: "new" | "reviewed" | "resolved" | "archived" | "rejected";
  created_at: string;
  closed_at: string | null;
  delete_after: string | null;
};

export type TeamPresentation = {
  title: string;
  description: string;
  updated_at: string;
};

export type AdminDocument = {
  id: number;
  title: string;
  description: string | null;
  category: string;
  file_url: string;
  file_name: string | null;
  is_public: boolean;
  published_at: string;
};

export type AdminPoll = {
  id: number;
  question: string;
  description: string | null;
  status: "draft" | "open" | "closed" | "archived";
  opens_at: string | null;
  closes_at: string | null;
  has_voted: boolean;
  voted_option_id: number | null;
  options: { id: number; text: string; vote_count: number }[];
};

export type HealthResponse = {
  status: string;
  database: string;
};

export type Post = {
  id: number;
  title: string;
  excerpt: string | null;
  slug: string;
  post_type: "news" | "impact";
  cover_image_url: string | null;
  cover_image_media?: MediaInfo | null;
  cover_image_alt?: string | null;
  published_at: string | null;
  created_at: string;
  content: string;
  status: "draft" | "published" | "archived";
  updated_at: string;
  category: "general" | "important" | "opportunity" | "event_update";
  tags: (
    | "burse"
    | "concursuri"
    | "examene"
    | "program"
    | "voluntariat"
    | "proiecte"
    | "sport"
    | "cultura"
  )[];
  is_pinned: boolean;
  expires_at: string | null;
  is_expired: boolean;
  content_updated_at: string | null;
};

export type Event = {
  id: number;
  title: string;
  slug: string;
  description: string;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  cover_image_url: string | null;
  cover_image_media?: MediaInfo | null;
  cover_image_alt?: string | null;
  updated_at: string;
  status?: string;
  category: EventCategory | null;
  audience: string | null;
  registration: "unknown" | "required" | "not_required";
  registration_url: string | null;
  registration_deadline: string | null;
  registration_note: string | null;
  info_url: string | null;
  organiser_contact: string | null;
  rescheduled: boolean;
  change_note: string | null;
};

export type Page<T> = {
  items: T[];
  /** `null` on the last page. */
  next_cursor: string | null;
};

export type PostSummary = Pick<
  Post,
  | "id"
  | "title"
  | "slug"
  | "post_type"
  | "cover_image_url"
  | "cover_image_alt"
  | "cover_image_media"
  | "published_at"
  | "created_at"
  | "updated_at"
  | "category"
  | "tags"
  | "is_pinned"
  | "expires_at"
  | "is_expired"
  | "content_updated_at"
> & { summary: string };

/** A page of posts, with the filter choices of the whole section. */
export type PostPage = Page<PostSummary> & {
  categories: Post["category"][];
  tags: Post["tags"];
};

export type EventSummary = Pick<
  Event,
  | "id"
  | "title"
  | "slug"
  | "location"
  | "starts_at"
  | "ends_at"
  | "cover_image_url"
  | "updated_at"
  | "status"
  | "category"
  | "rescheduled"
> & { summary: string };

export type EventPage = Page<EventSummary> & {
  categories: EventCategory[];
  /** When this page arrived; added by whoever fetched it. */
  now: number;
};

export type DocumentPage = Page<AdminDocument> & { categories: string[] };

export type FeedbackInput = {
  name?: string;
  email?: string;
  phone?: string;
  category: string;
  message: string;
};

export type ComplaintInput = {
  name: string;
  email?: string;
  phone?: string;
  message: string;
};

export type TeamMember = {
  id: number;
  name: string;
  position: string;
  bio: string | null;
  responsibilities: string[] | null;
  projects: string[] | null;
  achievements: string[] | null;
  contact_email: string | null;
  contact_url: string | null;
  photo_url: string | null;
  photo_media?: MediaInfo | null;
  photo_alt?: string | null;
  display_order: number;
  is_active: boolean;
  updated_at: string;
};

export type PostInput = {
  title: string;
  slug: string;
  excerpt?: string | null;
  content: string;
  post_type: Post["post_type"];
  status: "draft" | "published" | "archived";
  cover_image_url?: string | null;
  cover_image_alt?: string | null;
  published_at?: string | null;
  category: Post["category"];
  tags: Post["tags"];
  is_pinned: boolean;
  expires_at: string | null;
};

export type EventInput = {
  title: string;
  slug: string;
  description: string;
  location?: string | null;
  starts_at: string;
  ends_at?: string | null;
  cover_image_url?: string | null;
  cover_image_alt?: string | null;
  status: "draft" | "published" | "cancelled" | "archived";
} & Partial<
  Pick<
    Event,
    | "category"
    | "audience"
    | "registration"
    | "registration_url"
    | "registration_deadline"
    | "registration_note"
    | "info_url"
    | "organiser_contact"
    | "rescheduled"
    | "change_note"
  >
>;

export type DocumentInput = {
  title: string;
  description?: string | null;
  category: string;
  file_url: string;
  file_name?: string | null;
  is_public: boolean;
};

export type Passkey = {
  id: number;
  label: string;
  transports: string[];
  backup_eligible: boolean;
  backed_up: boolean;
  created_at: string;
  last_used_at: string | null;
};

export type ActiveSession = {
  /** Identifies the session without being its cookie. */
  ref: string;
  current: boolean;
  method: "password" | "passkey" | SecondFactor | null;
  browser: string | null;
  created_at: string;
  last_seen_at: string | null;
};

export type SecurityOverview = {
  passkeys: Passkey[];
  sessions: ActiveSession[];
  /** Until when sensitive changes are allowed. */
  confirmed_until: string | null;
};

export type SecurityEvent = {
  id: number;
  event: string;
  method: string | null;
  success: boolean;
  browser: string | null;
  created_at: string;
};

type CeremonyOptions = {
  ceremony_id: string;
  public_key: Record<string, unknown>;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

let authErrorListener: ((status: 401 | 403) => void) | null = null;

/** Lets the admin panel react when the server refuses the session. */
export function onAuthError(listener: (status: 401 | 403) => void): () => void {
  authErrorListener = listener;
  return () => {
    if (authErrorListener === listener) authErrorListener = null;
  };
}

/**
 * A read that never answers would stop its section from refreshing, so it is
 * given up. Changes are left alone: the server may already have applied them.
 */
async function adminRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  if (init.method && init.method !== "GET") return sendRequest<T>(path, init);
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error("Serverul nu a răspuns la timp.")),
    READ_TIMEOUT_MS,
  );
  try {
    return await sendRequest<T>(path, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function sendRequest<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    cache: "no-store",
    credentials: "include",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    let message = "Operația nu a reușit.";
    try {
      const body = (await response.json()) as { detail?: unknown };
      // Validation errors (422) carry a list rather than a message.
      if (typeof body.detail === "string") message = body.detail;
      else if (body.detail) message = "Date invalide. Verifică câmpurile.";
    } catch {
      message = `Eroare de server (${response.status}).`;
    }
    if (response.status === 401 || response.status === 403) {
      authErrorListener?.(response.status);
    }
    throw new ApiError(message, response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

/**
 * Runs a change to public content and, only once the API has confirmed it,
 * drops the server's cached copies. If that step fails the change still stands
 * and the cache expires on its own.
 */
async function publicChange<T>(tag: CacheTag, change: Promise<T>): Promise<T> {
  const result = await change;
  try {
    await fetch("/revalidare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {}
  return result;
}

export type SecondFactor = "totp" | "email" | "recovery";

/** The password was right, but there is no session until the second step. */
export type TwoFactorRequired = {
  two_factor_required: true;
  methods: SecondFactor[];
};

export function adminLogin(
  username: string,
  password: string,
): Promise<User | TwoFactorRequired> {
  return adminRequest<User | TwoFactorRequired>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

const post = <T>(path: string, body?: unknown) =>
  adminRequest<T>(path, {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

/** Asks the server for a challenge and lets the authenticator answer it. */
async function answerChallenge(
  path: string,
  answer: (options: Record<string, unknown>) => Promise<unknown>,
) {
  const options = await post<CeremonyOptions>(path);
  return {
    ceremony_id: options.ceremony_id,
    credential: await answer(options.public_key),
  };
}

export async function passkeyLogin(): Promise<User> {
  return post<User>(
    "/auth/passkey/verify",
    await answerChallenge("/auth/passkey/options", getPasskey),
  );
}

export function getSecurityOverview(): Promise<SecurityOverview> {
  return adminRequest<SecurityOverview>("/security");
}

export function getSecurityActivity(): Promise<SecurityEvent[]> {
  return adminRequest<SecurityEvent[]>("/security/activity");
}

/** `method` and `code` are needed when the account uses two-factor sign-in. */
export function confirmWithPassword(
  password: string,
  method?: SecondFactor,
  code?: string,
): Promise<void> {
  return post<void>("/security/confirm", { password, method, code });
}

export async function confirmWithPasskey(): Promise<void> {
  return post<void>(
    "/security/confirm/passkey",
    await answerChallenge("/security/confirm/passkey/options", getPasskey),
  );
}

export async function addPasskey(label: string): Promise<Passkey> {
  const answer = await answerChallenge("/security/passkeys/options", createPasskey);
  return post<Passkey>("/security/passkeys", { ...answer, label });
}

export function renamePasskey(id: number, label: string): Promise<Passkey> {
  return adminRequest<Passkey>(`/security/passkeys/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ label }),
  });
}

export function removePasskey(id: number): Promise<void> {
  return adminRequest<void>(`/security/passkeys/${id}`, { method: "DELETE" });
}

export function revokeSession(ref: string): Promise<void> {
  return adminRequest<void>(`/security/sessions/${encodeURIComponent(ref)}`, {
    method: "DELETE",
  });
}

export function revokeOtherSessions(): Promise<void> {
  return post<void>("/security/sessions/revoke-others");
}

export function removeAccountPasskeys(id: number): Promise<void> {
  return adminRequest<void>(`/users/${id}/passkeys`, { method: "DELETE" });
}

export function requestPasswordReset(identifier: string): Promise<{ detail: string }> {
  return adminRequest<{ detail: string }>("/auth/password/forgot", {
    method: "POST",
    body: JSON.stringify({ identifier }),
  });
}

export function resetPassword(token: string, newPassword: string): Promise<void> {
  return adminRequest<void>("/auth/password/reset", {
    method: "POST",
    body: JSON.stringify({ token, new_password: newPassword }),
  });
}

export function getCurrentUser(): Promise<User> {
  return adminRequest<User>("/auth/me");
}

export function adminLogout(): Promise<void> {
  return adminRequest<void>("/auth/logout", { method: "POST" });
}

export function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  return adminRequest<void>("/auth/password", {
    method: "POST",
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  });
}

export function getAccounts(): Promise<Account[]> {
  return adminRequest<Account[]>("/users");
}

export function createAccount(account: AccountInput): Promise<Account> {
  return adminRequest<Account>("/users", {
    method: "POST",
    body: JSON.stringify(account),
  });
}

export function updateAccount(
  id: number,
  updates: Partial<
    Pick<Account, "username" | "first_name" | "last_name" | "email" | "role" | "member_id" | "is_active">
  >,
): Promise<Account> {
  return adminRequest<Account>(`/users/${id}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export function resetAccountPassword(id: number, password: string): Promise<void> {
  return adminRequest<void>(`/users/${id}/password`, {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export function getLoginBans(): Promise<LoginBan[]> {
  return adminRequest<LoginBan[]>("/login-bans");
}

export function removeLoginBan(id: string): Promise<void> {
  return adminRequest<void>(`/login-bans/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function getStaffNotifications(): Promise<StaffNotification[]> {
  return adminRequest<StaffNotification[]>("/notifications");
}

export type EmailDelivery = {
  id: number;
  recipient: string;
  address: string | null;
  title: string;
  status: "pending" | "failed";
  attempts: number;
  last_error: string | null;
  created_at: string;
  next_attempt_at: string;
};

export type EmailStatus = {
  /** Why nothing can be sent right now, if the server is not set up. */
  problem: string | null;
  deliveries: EmailDelivery[];
  without_address: string[];
};

export function getEmailStatus(): Promise<EmailStatus> {
  return adminRequest<EmailStatus>("/emails");
}

export function retryEmail(id: number): Promise<void> {
  return adminRequest<void>(`/emails/${id}/retry`, { method: "POST" });
}

export function markNotificationRead(id: number): Promise<StaffNotification> {
  return adminRequest<StaffNotification>(`/notifications/${id}/read`, {
    method: "POST",
  });
}

export function getFeedback(category?: string): Promise<Feedback[]> {
  const categoryFilter = category
    ? `&category=${encodeURIComponent(category)}`
    : "";
  return adminRequest<Feedback[]>(`/feedback?limit=100${categoryFilter}`);
}

export function updateFeedback(
  id: number,
  status: Feedback["status"],
): Promise<Feedback> {
  return adminRequest<Feedback>(`/feedback/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function deleteFeedback(id: number): Promise<void> {
  return adminRequest<void>(`/feedback/${id}`, { method: "DELETE" });
}

export function createEvent(event: EventInput): Promise<Event> {
  return publicChange(
    "events",
    adminRequest<Event>("/events", {
      method: "POST",
      body: JSON.stringify(event),
    }),
  );
}

export function getAdminEvents(): Promise<Event[]> {
  return adminRequest<Event[]>("/events?limit=100");
}

export function updateAdminEvent(
  id: number,
  event: Partial<EventInput>,
): Promise<Event> {
  return publicChange(
    "events",
    adminRequest<Event>(`/events/${id}`, {
      method: "PATCH",
      body: JSON.stringify(event),
    }),
  );
}

export function deleteAdminEvent(id: number): Promise<void> {
  return publicChange(
    "events",
    adminRequest<void>(`/events/${id}`, { method: "DELETE" }),
  );
}

export function getTeamPresentation(): Promise<TeamPresentation> {
  return adminRequest<TeamPresentation>("/team-presentation");
}

export function updateTeamPresentation(
  presentation: Pick<TeamPresentation, "title" | "description">,
): Promise<TeamPresentation> {
  return publicChange(
    "team-presentation",
    adminRequest<TeamPresentation>("/team-presentation", {
      method: "PUT",
      body: JSON.stringify(presentation),
    }),
  );
}

export function getAdminTeamMembers(): Promise<TeamMember[]> {
  return adminRequest<TeamMember[]>("/team-members?limit=100");
}

export function updateTeamMember(
  id: number,
  updates: Partial<
    Pick<
      TeamMember,
      | "name"
      | "bio"
      | "responsibilities"
      | "projects"
      | "achievements"
      | "contact_email"
      | "contact_url"
      | "position"
      | "photo_url"
      | "photo_alt"
      | "display_order"
      | "is_active"
    >
  >,
): Promise<TeamMember> {
  return publicChange(
    "team-members",
    adminRequest<TeamMember>(`/team-members/${id}`, {
      method: "PATCH",
      body: JSON.stringify(updates),
    }),
  );
}

export function createPost(post: PostInput): Promise<Post> {
  return publicChange(
    "posts",
    adminRequest<Post>("/posts", {
      method: "POST",
      body: JSON.stringify(post),
    }),
  );
}

export function getAdminPosts(): Promise<Post[]> {
  return adminRequest<Post[]>("/posts?limit=100");
}

export function deleteAdminPost(id: number): Promise<void> {
  return publicChange(
    "posts",
    adminRequest<void>(`/posts/${id}`, { method: "DELETE" }),
  );
}

export function updateAdminPost(
  id: number,
  post: Partial<PostInput>,
): Promise<Post> {
  return publicChange(
    "posts",
    adminRequest<Post>(`/posts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(post),
    }),
  );
}

export function createDocument(document: DocumentInput): Promise<AdminDocument> {
  return publicChange(
    "documents",
    adminRequest<AdminDocument>("/documents", {
      method: "POST",
      body: JSON.stringify(document),
    }),
  );
}

export function getAdminDocuments(): Promise<AdminDocument[]> {
  return adminRequest<AdminDocument[]>("/documents?public_only=false&limit=100");
}

export function updateAdminDocument(
  id: number,
  document: Partial<DocumentInput>,
): Promise<AdminDocument> {
  return publicChange(
    "documents",
    adminRequest<AdminDocument>(`/documents/${id}`, {
      method: "PATCH",
      body: JSON.stringify(document),
    }),
  );
}

export function deleteAdminDocument(id: number): Promise<void> {
  return publicChange(
    "documents",
    adminRequest<void>(`/documents/${id}`, { method: "DELETE" }),
  );
}

export type MediaAsset = {
  id: number;
  url: string;
  kind: "image" | "document";
  original_name: string;
  content_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  widths: number[];
  alt_text: string | null;
  is_decorative: boolean;
  created_at: string;
  deleted_at: string | null;
  used_by: {
    type: "post" | "event" | "team_member" | "document";
    id: number;
    title: string;
    published: boolean;
  }[];
  can_manage: boolean;
};

export function getMedia(
  filters: { kind?: MediaAsset["kind"]; q?: string; deleted?: boolean } = {},
): Promise<MediaAsset[]> {
  const query = new URLSearchParams({ limit: "100" });
  if (filters.kind) query.set("kind", filters.kind);
  if (filters.q) query.set("q", filters.q);
  if (filters.deleted) query.set("deleted", "true");
  return adminRequest<MediaAsset[]>(`/media?${query}`);
}

/** The body is the file itself; its details travel in percent-encoded headers. */
export function uploadMedia(
  file: File,
  kind: MediaAsset["kind"],
  options: { alt?: string; decorative?: boolean } = {},
): Promise<MediaAsset> {
  return adminRequest<MediaAsset>(`/media?kind=${kind}`, {
    method: "POST",
    body: file,
    headers: {
      "Content-Type": "application/octet-stream",
      "X-File-Name": encodeURIComponent(file.name),
      ...(options.alt ? { "X-Alt-Text": encodeURIComponent(options.alt) } : {}),
      ...(options.decorative ? { "X-Decorative": "true" } : {}),
    },
  });
}

export function updateMedia(
  id: number,
  updates: { alt_text?: string; is_decorative?: boolean },
): Promise<MediaAsset> {
  // Cached pages carry the alternative text of the pictures they show.
  return publicChange(
    "posts",
    publicChange(
      "events",
      publicChange(
        "team-members",
        adminRequest<MediaAsset>(`/media/${id}`, {
          method: "PATCH",
          body: JSON.stringify(updates),
        }),
      ),
    ),
  );
}

export function deleteMedia(id: number): Promise<void> {
  return adminRequest<void>(`/media/${id}`, { method: "DELETE" });
}

export function restoreMedia(id: number): Promise<MediaAsset> {
  return adminRequest<MediaAsset>(`/media/${id}/restore`, { method: "POST" });
}

export function purgeMedia(id: number): Promise<void> {
  return adminRequest<void>(`/media/${id}/permanent`, { method: "DELETE" });
}

export function getAdminFaqs(): Promise<Faq[]> {
  return adminRequest<Faq[]>("/faq?public_only=false");
}

export function createFaq(faq: FaqInput): Promise<Faq> {
  return publicChange(
    "faq",
    adminRequest<Faq>("/faq", {
      method: "POST",
      body: JSON.stringify(faq),
    }),
  );
}

export function updateAdminFaq(id: number, faq: Partial<FaqInput>): Promise<Faq> {
  return publicChange(
    "faq",
    adminRequest<Faq>(`/faq/${id}`, {
      method: "PATCH",
      body: JSON.stringify(faq),
    }),
  );
}

export function deleteAdminFaq(id: number): Promise<void> {
  return publicChange("faq", adminRequest<void>(`/faq/${id}`, { method: "DELETE" }));
}

export function getPublicFaqs(): Promise<Faq[] | null> {
  return getPublicItems<Faq>(PUBLIC_PATHS.faq);
}

export function createPoll(poll: {
  question: string;
  description?: string | null;
  options: { text: string }[];
  status: "draft" | "open";
  opens_at?: string | null;
  closes_at?: string | null;
}): Promise<AdminPoll> {
  return adminRequest<AdminPoll>("/polls", {
    method: "POST",
    body: JSON.stringify(poll),
  });
}

export function getAdminPolls(): Promise<AdminPoll[]> {
  return adminRequest<AdminPoll[]>("/polls?limit=100");
}

export function updateAdminPoll(
  id: number,
  poll: {
    question?: string;
    description?: string | null;
    status?: AdminPoll["status"];
    opens_at?: string | null;
    closes_at?: string | null;
  },
): Promise<AdminPoll> {
  return adminRequest<AdminPoll>(`/polls/${id}`, {
    method: "PATCH",
    body: JSON.stringify(poll),
  });
}

export function deleteAdminPoll(id: number): Promise<void> {
  return adminRequest<void>(`/polls/${id}`, { method: "DELETE" });
}

export function getOpenPolls(): Promise<AdminPoll[] | null> {
  // Vote state belongs to one visitor and must always be fresh.
  return getPublicItems<AdminPoll>("/api/v1/polls?limit=100", { cache: "no-store" });
}

export function voteOnPoll(
  pollId: number,
  optionId: number,
): Promise<AdminPoll> {
  return fetch(`/api/v1/polls/${pollId}/options/${optionId}/vote`, {
    method: "POST",
    cache: "no-store",
  }).then(async (response) => {
    if (!response.ok) {
      let message = "Nu am putut înregistra votul.";
      try {
        const body = (await response.json()) as { detail?: string };
        if (body.detail) message = body.detail;
      } catch {
        message = `Eroare de server (${response.status}).`;
      }
      throw new Error(message);
    }
    return response.json() as Promise<AdminPoll>;
  });
}

export type SearchType = "news" | "impact" | "event" | "document" | "member" | "faq";

export type SearchItem = {
  id: number;
  title: string;
  excerpt: string;
  href: string;
  category: string | null;
  date: string | null;
};

export type SearchResponse = {
  query: string;
  groups: { type: SearchType; total: number; items: SearchItem[] }[];
};

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 80;

export function searchSite(query: string): Promise<SearchResponse | null> {
  return getPublicItem<SearchResponse>(`/api/v1/search?q=${encodeURIComponent(query)}`);
}

export async function getHealth(): Promise<HealthResponse | null> {
  try {
    const response = await fetch("/api/v1/health", {
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    return response.json();
  } catch {
    return null;
  }
}

// Public reads follow the API's Cache-Control: a visitor's browser may keep them
// for a minute, signed-in staff always get a fresh answer.
async function getPublicItems<T>(
  path: string,
  init: RequestInit = {},
): Promise<T[] | null> {
  try {
    const response = await fetch(path, init);
    if (!response.ok) {
      return null;
    }
    return response.json();
  } catch {
    return null;
  }
}

async function getPage<P extends Page<unknown>>(
  path: string,
  params: Record<string, string | number | null | undefined> = {},
): Promise<P | null> {
  const page = await getPublicItem<P>(publicPath(path, params));
  return page && Array.isArray(page.items) ? page : null;
}

export function getNewsPage(
  filters: { search: string; category: string; tag: string },
  cursor: string | null,
): Promise<PostPage | null> {
  const { search: q, category, tag } = filters;
  return getPage("/posts/feed", { type: "news", q, category, tag, cursor });
}

export function getImpactPage(cursor: string | null): Promise<Page<PostSummary> | null> {
  return getPage("/posts/feed", { type: "impact", cursor });
}

export function getEventsPage(params: {
  when?: "upcoming" | "past";
  /** "2026-12" */
  month?: string;
  cursor?: string | null;
  category?: string;
  limit?: number;
}): Promise<EventPage | null> {
  // "Upcoming" is judged from the moment the events arrived.
  return getPage<EventPage>("/events/feed", params).then(
    (page) => page && { ...page, now: Date.now() },
  );
}

export function getDocumentsPage(
  search: string,
  category: string | null,
  cursor: string | null,
): Promise<DocumentPage | null> {
  return getPage("/documents/feed", { q: search, category, cursor });
}

export async function getLatestPosts(): Promise<PostSummary[] | null> {
  const page = await getPublicItem<Page<PostSummary>>(PUBLIC_PATHS.latestNews);
  return page && Array.isArray(page.items) ? page.items : null;
}

export async function getUpcomingEvents(): Promise<EventSummary[] | null> {
  const page = await getPublicItem<Page<EventSummary>>(PUBLIC_PATHS.latestEvents);
  return page && Array.isArray(page.items) ? page.items : null;
}

export function getActiveTeamMembers(): Promise<TeamMember[] | null> {
  return getPublicItems<TeamMember>(PUBLIC_PATHS.team);
}

export function getTeamMember(memberId: number): Promise<TeamMember | null> {
  return getPublicItem<TeamMember>(PUBLIC_PATHS.teamMember(memberId));
}

async function getPublicItem<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(path);
    if (!response.ok) {
      return null;
    }
    return response.json();
  } catch {
    return null;
  }
}

export function getPublicTeamPresentation(): Promise<TeamPresentation | null> {
  return getPublicItem<TeamPresentation>("/api/v1/team-presentation");
}

export async function submitFeedback(feedback: FeedbackInput): Promise<void> {
  const response = await fetch("/api/v1/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(feedback),
  });

  if (!response.ok) {
    throw new Error("Nu am putut trimite mesajul. Verifică datele și încearcă din nou.");
  }
}

export function submitComplaint(complaint: ComplaintInput): Promise<void> {
  return submitFeedback({ ...complaint, category: "sesizare" });
}

const send = <T>(path: string, method: string, body?: unknown) =>
  adminRequest<T>(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

export function sendLoginCode(): Promise<void> {
  return send("/auth/2fa/email", "POST");
}

export function verifySecondFactor(method: SecondFactor, code: string): Promise<User> {
  return send("/auth/2fa/verify", "POST", { method, code });
}

export type TwoFactorStatus = {
  available: boolean;
  email_available: boolean;
  enabled: boolean;
  email: {
    address: string | null;
    enabled: boolean;
    needs_verification: boolean;
    enabled_at: string | null;
    last_used_at: string | null;
  };
  authenticators: {
    id: number;
    label: string;
    enabled_at: string;
    last_used_at: string | null;
  }[];
  preferred_method: "totp" | "email" | null;
  recovery_codes_remaining: number;
};

export type AuthenticatorSetup = { id: number; secret: string; uri: string; qr: string };

export type NewRecoveryCodes = { recovery_codes: string[] | null };

export async function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  const data = await adminRequest<Partial<TwoFactorStatus>>("/security/two-factor");
  // Missing fields must not take the whole security section down with them.
  return {
    available: data.available ?? true,
    email_available: data.email_available ?? false,
    enabled: data.enabled ?? false,
    email: data.email ?? {
      address: null,
      enabled: false,
      needs_verification: false,
      enabled_at: null,
      last_used_at: null,
    },
    authenticators: data.authenticators ?? [],
    preferred_method: data.preferred_method ?? null,
    recovery_codes_remaining: data.recovery_codes_remaining ?? 0,
  };
}

const TWO_FACTOR = "/security/two-factor";

export const twoFactor = {
  sendConfirmationCode: (password: string) =>
    send<void>(`${TWO_FACTOR}/confirm-code`, "POST", { password }),
  startEmail: () => send<void>(`${TWO_FACTOR}/email/start`, "POST"),
  confirmEmail: (code: string) =>
    send<NewRecoveryCodes>(`${TWO_FACTOR}/email/confirm`, "POST", { code }),
  removeEmail: () => send<void>(`${TWO_FACTOR}/email`, "DELETE"),
  startAuthenticator: (label: string) =>
    send<AuthenticatorSetup>(`${TWO_FACTOR}/totp/start`, "POST", { label }),
  confirmAuthenticator: (id: number, code: string) =>
    send<NewRecoveryCodes>(`${TWO_FACTOR}/totp/${id}/confirm`, "POST", { code }),
  removeAuthenticator: (id: number) => send<void>(`${TWO_FACTOR}/totp/${id}`, "DELETE"),
  setPreferred: (method: "totp" | "email") =>
    send<void>(`${TWO_FACTOR}/preferred`, "PUT", { method }),
  regenerateCodes: () => send<NewRecoveryCodes>(`${TWO_FACTOR}/recovery-codes`, "POST"),
  disable: () => send<void>(`${TWO_FACTOR}/disable`, "POST"),
};

export type TwoFactorAccounts = {
  enabled_user_ids: number[];
  pending: {
    id: number;
    user_id: number;
    requested_by: number | null;
    reason: string;
    created_at: string;
  }[];
};

export async function getTwoFactorAccounts(): Promise<TwoFactorAccounts> {
  // Missing lists must not take the whole accounts section down with them.
  const data = await adminRequest<Partial<TwoFactorAccounts>>("/users/two-factor");
  return { enabled_user_ids: data.enabled_user_ids ?? [], pending: data.pending ?? [] };
}

export function requestTwoFactorRecovery(
  userId: number,
  reason: string,
): Promise<{ status: "completed" | "pending" }> {
  return send(`/users/${userId}/two-factor-recovery`, "POST", {
    reason,
    identity_verified: true,
  });
}

export function decideTwoFactorRecovery(id: number, approve: boolean): Promise<void> {
  return approve
    ? send(`/users/two-factor-recoveries/${id}/approve`, "POST")
    : send(`/users/two-factor-recoveries/${id}`, "DELETE");
}

export type VitalRating = "good" | "needs-improvement" | "poor";

/** Mirrors backend/app/schemas/monitoring.py. `*_over`: more than the number. */
export type Monitoring = {
  generated_at: string;
  days: number;
  release: string;
  alerts: string[];
  requests: number;
  server_errors: number;
  database_locked: number;
  email: {
    pending: number;
    retrying: number;
    failed: number;
    overdue: number;
    oldest_pending_minutes: number | null;
    retries_in_period: number;
    failures_in_period: number;
  };
  routes: {
    route: string;
    requests: number;
    server_errors: number;
    client_errors: number;
    p75_ms: number | null;
    p75_over: boolean;
    p95_ms: number | null;
    p95_over: boolean;
    query_p95_ms: number | null;
    query_p95_over: boolean;
  }[];
  vitals: {
    metric: "LCP" | "INP" | "CLS";
    page: string;
    device: "mobile" | "desktop";
    samples: number;
    p75: number;
    p75_over: boolean;
    rating: VitalRating;
  }[];
  trend: {
    day: string;
    release: string;
    requests: number;
    server_errors: number;
    p75_ms: number | null;
    p75_over: boolean;
    lcp_p75_ms: number | null;
    lcp_p75_over: boolean;
  }[];
};

export function getMonitoring(): Promise<Monitoring> {
  return adminRequest<Monitoring>("/monitoring");
}
