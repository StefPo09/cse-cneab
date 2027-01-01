import type { ROLE_LABELS } from "@/lib/admin-api";
import type { MediaInfo } from "@/lib/media";
import type { EventCategory } from "@/lib/events";
import { PUBLIC_PATHS, publicPath } from "@/lib/public-paths";

/**
 * What every visitor may download: the shared types and the public requests.
 * Staff requests belong in `admin-api.ts`, so that public pages never ship them.
 */

export const FAQ_CATEGORIES = {
  about: "Despre CȘE și reprezentare",
  bex: "Biroul executiv",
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
  second_step_missing?: boolean;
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
  /** Vice-presidents told about contact form messages. */
  receives_contact: boolean;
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

export type ContactInput = {
  name: string;
  email: string;
  subject: string;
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

export type SecondFactor = "totp" | "email" | "recovery";

/** The password was right, but there is no session until the second step. */
export type TwoFactorRequired = {
  two_factor_required: true;
  methods: SecondFactor[];
};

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

export function getPublicFaqs(): Promise<Faq[] | null> {
  return getPublicItems<Faq>(PUBLIC_PATHS.faq);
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

async function sendMessage(path: string, body: FeedbackInput | ContactInput): Promise<void> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    // A sending limit says when to try again; checking the data would not help.
    const limit = response.status === 429 ? await response.json().catch(() => null) : null;
    throw new Error(
      limit?.detail ?? "Nu am putut trimite mesajul. Verifică datele și încearcă din nou.",
    );
  }
}

export function submitFeedback(feedback: FeedbackInput): Promise<void> {
  return sendMessage("/api/v1/feedback", feedback);
}

export function submitContact(contact: ContactInput): Promise<void> {
  return sendMessage("/api/v1/contact", contact);
}

export function submitComplaint(complaint: ComplaintInput): Promise<void> {
  return submitFeedback({ ...complaint, category: "sesizare" });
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
