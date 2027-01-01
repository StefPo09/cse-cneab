/**
 * Each section fetches its data on the server inside its own Suspense boundary
 * and hands it to the interactive component. Without data (backend down or
 * slow) that component loads it in the browser, with its own error and retry.
 */
import { Suspense } from "react";

import { LatestNews, UpcomingActivities } from "@/components/community-feed";
import { ContactPresident, ContactPresidentSkeleton } from "@/components/contact-president";
import { ContactRow } from "@/components/contact-row";
import { EventsList } from "@/components/events-list";
import { HomeFaq } from "@/components/home-faq";
import { MemberProfile } from "@/components/member-profile";
import { NewsArchive } from "@/components/news-archive";
import { PublicDocuments } from "@/components/public-documents";
import { PublicFaq } from "@/components/public-faq";
import { ResultsArchive } from "@/components/results-archive";
import {
  CompactEventSkeletons,
  DocumentCardSkeletons,
  EventCardSkeletons,
  FaqSkeletons,
  MemberProfileSkeleton,
  PostCardSkeletons,
  TeamCardSkeletons,
} from "@/components/skeleton";
import { TeamGrid } from "@/components/team-grid";
import { PresentationText, TeamPresentationCopy } from "@/components/team-presentation-copy";
import {
  readDocuments,
  readFaqs,
  readLatestEvents,
  readLatestNews,
  readNews,
  readPastEvents,
  readResults,
  readTeam,
  readTeamMember,
  readTeamPresentation,
  readUpcomingEvents,
} from "@/lib/server/public";

const archiveGrid = "grid gap-5 sm:grid-cols-2 lg:grid-cols-3";

export function ServerNewsArchive() {
  return (
    <Suspense
      fallback={
        <PostCardSkeletons label="Se încarcă noutățile..." count={3} className={archiveGrid} />
      }
    >
      <NewsData />
    </Suspense>
  );
}

async function NewsData() {
  return <NewsArchive initialPage={await readNews()} />;
}

export function ServerResultsArchive() {
  return (
    <Suspense
      fallback={
        <PostCardSkeletons label="Se încarcă rezultatele..." count={3} className={archiveGrid} />
      }
    >
      <ResultsData />
    </Suspense>
  );
}

async function ResultsData() {
  return <ResultsArchive initialPage={await readResults()} />;
}

export function ServerEventsList() {
  return (
    <Suspense fallback={<EventCardSkeletons label="Se încarcă evenimentele..." />}>
      <EventsData />
    </Suspense>
  );
}

async function EventsData() {
  const [upcoming, past] = await Promise.all([readUpcomingEvents(), readPastEvents()]);
  return <EventsList initialUpcoming={upcoming} initialPast={past} />;
}

export function ServerLatestNews() {
  return (
    <Suspense
      fallback={
        <PostCardSkeletons
          label="Se încarcă noutățile..."
          count={2}
          className="grid gap-4 md:grid-cols-2"
        />
      }
    >
      <LatestNewsData />
    </Suspense>
  );
}

async function LatestNewsData() {
  return <LatestNews initialPosts={(await readLatestNews())?.items ?? null} />;
}

export function ServerUpcomingActivities() {
  return (
    <Suspense fallback={<CompactEventSkeletons label="Se încarcă activitățile..." />}>
      <UpcomingData />
    </Suspense>
  );
}

async function UpcomingData() {
  return <UpcomingActivities initialEvents={(await readLatestEvents())?.items ?? null} />;
}

export function ServerDocuments() {
  return (
    <Suspense fallback={<DocumentCardSkeletons label="Se încarcă documentele..." />}>
      <DocumentData />
    </Suspense>
  );
}

async function DocumentData() {
  return <PublicDocuments initialPage={await readDocuments()} />;
}

export function ServerFaq() {
  return (
    <Suspense fallback={<FaqSkeletons label="Se încarcă întrebările..." />}>
      <FaqData />
    </Suspense>
  );
}

async function FaqData() {
  return <PublicFaq initialFaqs={await readFaqs()} />;
}

export function ServerHomeFaq() {
  return (
    <Suspense fallback={<FaqSkeletons label="Se încarcă întrebările..." />}>
      <HomeFaqData />
    </Suspense>
  );
}

async function HomeFaqData() {
  return <HomeFaq initialFaqs={await readFaqs()} />;
}

export function ServerTeamGrid() {
  return (
    <Suspense fallback={<TeamCardSkeletons label="Se încarcă echipa..." />}>
      <TeamData />
    </Suspense>
  );
}

async function TeamData() {
  return <TeamGrid initialMembers={await readTeam()} />;
}

export function ServerContactPresident() {
  return (
    <Suspense
      fallback={
        <ContactRow label="Reprezentant">
          <ContactPresidentSkeleton />
        </ContactRow>
      }
    >
      <ContactPresidentData />
    </Suspense>
  );
}

async function ContactPresidentData() {
  return <ContactPresident initialMembers={await readTeam()} />;
}

export function ServerTeamPresentation() {
  // The fallback must not be the loading component: it would request the same data.
  return (
    <Suspense fallback={<PresentationText />}>
      <PresentationData />
    </Suspense>
  );
}

async function PresentationData() {
  return <TeamPresentationCopy initialPresentation={await readTeamPresentation()} />;
}

export function ServerMemberProfile({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-bg-page text-text-primary">
          <MemberProfileSkeleton label="Se încarcă profilul..." />
        </main>
      }
    >
      <MemberData params={params} />
    </Suspense>
  );
}

async function MemberData({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const member = Number.isSafeInteger(id) && id > 0 ? await readTeamMember(id) : null;
  return <MemberProfile initialMember={member} />;
}
