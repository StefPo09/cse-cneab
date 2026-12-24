const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type HealthResponse = {
  status: string;
  database: string;
};

export type Post = {
  id: number;
  title: string;
  excerpt: string | null;
  slug: string;
  published_at: string | null;
  created_at: string;
};

export type Event = {
  id: number;
  title: string;
  description: string;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
};

export type FeedbackInput = {
  name?: string;
  email?: string;
  category: string;
  message: string;
};

export type TeamMember = {
  id: number;
  name: string;
  position: string;
  bio: string | null;
  photo_url: string | null;
  display_order: number;
  is_active: boolean;
};

export async function getHealth(): Promise<HealthResponse | null> {
  try {
    const response = await fetch(`${API_URL}/api/v1/health`, {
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

async function getPublicItems<T>(path: string): Promise<T[] | null> {
  try {
    const response = await fetch(`${API_URL}${path}`, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    return response.json();
  } catch {
    return null;
  }
}

export function getLatestPosts(): Promise<Post[] | null> {
  return getPublicItems<Post>("/api/v1/posts?status=published&limit=3");
}

export function getPublishedEvents(): Promise<Event[] | null> {
  return getPublicItems<Event>("/api/v1/events?status=published&limit=100");
}

export function getActiveTeamMembers(): Promise<TeamMember[] | null> {
  return getPublicItems<TeamMember>("/api/v1/team-members?active_only=true&limit=12");
}

export function getTeamMember(memberId: number): Promise<TeamMember | null> {
  return getPublicItem<TeamMember>(`/api/v1/team-members/${memberId}`);
}

async function getPublicItem<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${API_URL}${path}`, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    return response.json();
  } catch {
    return null;
  }
}

export async function submitFeedback(feedback: FeedbackInput): Promise<void> {
  const response = await fetch(`${API_URL}/api/v1/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(feedback),
  });

  if (!response.ok) {
    throw new Error("Nu am putut trimite mesajul. Verifică datele și încearcă din nou.");
  }
}
