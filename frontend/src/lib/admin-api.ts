import type {
  Faq,
  FaqInput,
  User,
  Account,
  AccountInput,
  LoginBan,
  StaffNotification,
  Feedback,
  TeamPresentation,
  AdminDocument,
  AdminPoll,
  Post,
  Event,
  TeamMember,
  PostInput,
  EventInput,
  DocumentInput,
  Passkey,
  SecurityOverview,
  SecurityEvent,
  SecondFactor,
  TwoFactorRequired,
  EmailStatus,
  MediaAsset,
  TwoFactorStatus,
  AuthenticatorSetup,
  NewRecoveryCodes,
  TwoFactorAccounts,
  Monitoring,
} from "@/lib/api";
import type { CacheTag } from "@/lib/cache-tags";
import { READ_TIMEOUT_MS } from "@/lib/polling";
import { createPasskey, getPasskey } from "@/lib/webauthn";

/** Sign-in and staff requests. Only the pages under `/admin` may import this. */

export const ROLE_LABELS = {
  admin: "Administrator",
  president: "Președinte",
  vice_president: "Vicepreședinte",
  secretary: "Secretar Executiv",
  user: "Utilizator",
} as const;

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
    Pick<Account, "username" | "first_name" | "last_name" | "email" | "role" | "member_id" | "is_active" | "receives_contact">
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

export function getMonitoring(): Promise<Monitoring> {
  return adminRequest<Monitoring>("/monitoring");
}
