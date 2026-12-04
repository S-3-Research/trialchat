import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageShell, PageHeader, SectionHeading, PageFooter, cardCls } from "@/components/page/Page";

export const metadata: Metadata = {
  title: "Privacy | TrialChat",
};

const LAST_UPDATED = "December 4, 2026";

type Section = { heading: string; body: ReactNode };

const SECTIONS: Section[] = [
  {
    heading: "What we don't collect",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>No account or sign-in is required.</li>
        <li>
          We don&apos;t ask for your name, email, or phone number unless you choose to contact a study team, and we never
          ask for your address, date of birth, or any ID number.
        </li>
        <li>We don&apos;t use advertising or third-party tracking cookies, and we don&apos;t sell or share your information for marketing.</li>
      </ul>
    ),
  },
  {
    heading: "What is stored, and why",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>
          <strong>A random anonymous ID</strong>, kept in your browser, so your chats stay separate from other
          visitors&apos;. It isn&apos;t linked to who you are.
        </li>
        <li>
          <strong>Your conversations</strong> (messages and trial search filters) are saved on our servers under that
          anonymous ID so you can come back to them in your chat history.
        </li>
        <li>
          <strong>Saved trials, text size, and theme</strong> are stored only in your own browser.
        </li>
        <li>
          <strong>Link clicks</strong> — when you open a trial or study-site link, we record which link was opened so we
          can understand what&apos;s useful.
        </li>
        <li>
          <strong>Contact requests</strong> — only if you choose &ldquo;Contact trial site&rdquo;: your name, email
          and/or phone number, how you prefer to be reached, the trial and site, and your age and ZIP code if you choose
          to include them. We store this on our servers so our team can pass your request to that trial&apos;s study
          team, and use it only for that. If you tick &ldquo;Remember my details&rdquo;, they&apos;re also kept in your
          browser to pre-fill your next request.
        </li>
      </ul>
    ),
  },
  {
    heading: "Who processes your messages",
    body: (
      <p>
        To generate answers, your messages are sent to OpenAI through its API. Under OpenAI&apos;s API terms, this data is
        not used to train its models. If you use voice input, your recording is sent to OpenAI to be transcribed; we
        don&apos;t keep the audio, only the resulting text as part of your conversation. Trial searches use only your search criteria (such as condition and location) to
        look up studies.
      </p>
    ),
  },
  {
    heading: "Your choices",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Delete any conversation from your chat history — it is removed from our servers.</li>
        <li>Clearing your browser&apos;s site data removes your anonymous ID, saved trials, and settings.</li>
        <li>Remove remembered contact details anytime in Settings. You can ask a study team to stop contacting you at any time.</li>
        <li>
          Please avoid typing details that identify you or someone else (names, contact information, medical record
          numbers) in chat. TrialChat doesn&apos;t need them to find studies.
        </li>
      </ul>
    ),
  },
  {
    heading: "Not medical advice",
    body: (
      <p>
        TrialChat helps you explore clinical trials. It doesn&apos;t provide medical advice and doesn&apos;t enroll you
        in any study. Talk with your healthcare provider or the study team before making decisions about
        participation.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <PageShell>
      <PageHeader
        title="Privacy"
        description="TrialChat works without an account. Here's exactly what we keep and what we don't."
        back={{ href: "/", label: "Back to home" }}
      />
      <div className="mx-auto flex max-w-3xl flex-col gap-8">
        {SECTIONS.map((section) => (
          <section key={section.heading}>
            <SectionHeading>{section.heading}</SectionHeading>
            <div className={`${cardCls} p-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300`}>
              {section.body}
            </div>
          </section>
        ))}
        <p className="text-xs text-slate-500 dark:text-slate-400">Last updated {LAST_UPDATED}</p>
      </div>
      <PageFooter />
    </PageShell>
  );
}
