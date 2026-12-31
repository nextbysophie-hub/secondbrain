"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "nbs-burrito-build";

type Provider = "gmail" | "outlook";
type Schedule = "2h" | "twice" | "daily";
type LogTo = "chat" | "notion" | "top3";
type Tone = "warm" | "short" | "friendly";

type MatterId =
  | "clients"
  | "invoices"
  | "deadlines"
  | "deals"
  | "team";

type Checks = {
  grokOpen: boolean;
  grokJob: boolean;
  oneInbox: boolean;
  copied: boolean;
  pasted: boolean;
  routineOn: boolean;
  liveTest: boolean;
  draftSend: boolean;
  week1: boolean;
  noSecrets: boolean;
};

type Saved = {
  started: boolean;
  provider: Provider | null;
  schedule: Schedule;
  matters: MatterId[];
  logTo: LogTo;
  tone: Tone;
  firstName: string;
  checks: Checks;
};

const EMPTY_CHECKS: Checks = {
  grokOpen: false,
  grokJob: false,
  oneInbox: false,
  copied: false,
  pasted: false,
  routineOn: false,
  liveTest: false,
  draftSend: false,
  week1: false,
  noSecrets: false,
};

const DEFAULTS: Saved = {
  started: false,
  provider: null,
  schedule: "2h",
  matters: ["clients", "invoices"],
  logTo: "chat",
  tone: "warm",
  firstName: "",
  checks: EMPTY_CHECKS,
};

const MATTERS: { id: MatterId; label: string }[] = [
  { id: "clients", label: "Client replies" },
  { id: "invoices", label: "Invoices & payments" },
  { id: "deadlines", label: "Deadlines & calendar invites" },
  { id: "deals", label: "Brand deals / leads" },
  { id: "team", label: "Team / boss messages" },
];

const SCHEDULES: { id: Schedule; label: string; prompt: string }[] = [
  { id: "2h", label: "Every 2 hours (Sophie's pick)", prompt: "Every 2 hours" },
  { id: "twice", label: "Twice a day (9 AM & 3 PM)", prompt: "Twice a day, at 9 AM and 3 PM" },
  { id: "daily", label: "Once a day at 8 AM", prompt: "Once a day at 8 AM" },
];

const LOGS: { id: LogTo; label: string; prompt: string }[] = [
  {
    id: "chat",
    label: "Right inside Grok Bot chat",
    prompt: "Post each to-do right here in this Grok Bot chat, with who wrote, what they need, and any due date.",
  },
  {
    id: "notion",
    label: "Notion To-Do database",
    prompt:
      "Add each to-do as a row in my Notion To-Do database. If Notion is not connected yet, stop and ask me to connect it. Do not invent a database.",
  },
  {
    id: "top3",
    label: "Daily top-3 summary",
    prompt: "Add it to a running list of what needs me: who wrote, what they need, and any due date.",
  },
];

const TONES: { id: Tone; label: string; prompt: string }[] = [
  { id: "warm", label: "Warm & casual", prompt: "warm and casual, like a real person texting a friend" },
  { id: "short", label: "Short & professional", prompt: "short and professional, no fluff" },
  { id: "friendly", label: "Friendly & direct", prompt: "friendly and direct, clear about the next step" },
];

const GUARDRAIL =
  "NEVER send, reply, forward, or delete any email without asking me first. Always save or show a draft so I can review and press Send.";

function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<Saved>;
    return {
      ...DEFAULTS,
      ...parsed,
      matters: Array.isArray(parsed.matters)
        ? parsed.matters.filter((id): id is MatterId => MATTERS.some((m) => m.id === id))
        : DEFAULTS.matters,
      checks: { ...EMPTY_CHECKS, ...(parsed.checks ?? {}) },
    };
  } catch {
    return DEFAULTS;
  }
}

function buildPrompt(state: Saved): string {
  const schedule = SCHEDULES.find((s) => s.id === state.schedule)?.prompt ?? "Every 2 hours";
  const inbox = state.provider === "outlook" ? "Outlook" : "Gmail";
  const matters = MATTERS.filter((m) => state.matters.includes(m.id)).map((m) => m.label);
  const log = LOGS.find((l) => l.id === state.logTo)?.prompt ?? LOGS[0].prompt;
  const tone = TONES.find((t) => t.id === state.tone)?.prompt ?? TONES[0].prompt;
  const name = state.firstName.trim();
  const signOff = name ? ` Sign each draft as ${name}.` : "";
  const dailyDigest =
    state.logTo === "top3"
      ? [
          "",
          "Once a day, send me one short top-3 summary of what actually needs me. Do not send a new digest for every scan or every email.",
        ]
      : [];

  return [
    `${schedule}, scan my connected ${inbox} inbox for new unread emails since the last check.`,
    "",
    "Skip newsletters, promos, and generic receipts unless money is due.",
    "",
    "What matters most to me:",
    ...(matters.length ? matters.map((m) => `- ${m}`) : ["- Real human emails that need a reply or a next step"]),
    "",
    "For every real action item:",
    `1. ${log}`,
    `2. Write a draft reply that sounds ${tone}, and save it as a draft.${signOff}`,
    "3. If nothing needs me, say so in one short line.",
    ...dailyDigest,
    "",
    "CRITICAL RULE: DRAFT ≠ SENT.",
    GUARDRAIL,
  ].join("\n");
}

function clearAppliedPromptChecks(checks: Checks): Checks {
  return { ...checks, copied: false, pasted: false, routineOn: false, liveTest: false };
}

function promptChanged(prev: Saved, next: Saved): boolean {
  return (
    prev.provider !== next.provider ||
    prev.schedule !== next.schedule ||
    prev.logTo !== next.logTo ||
    prev.tone !== next.tone ||
    prev.firstName !== next.firstName ||
    prev.matters.join("|") !== next.matters.join("|")
  );
}

function requiredDone(state: Saved): { done: number; total: number } {
  const flags = [
    state.started,
    state.checks.grokOpen,
    state.checks.grokJob,
    Boolean(state.provider),
    state.checks.oneInbox,
    state.started && state.matters.length > 0,
    state.checks.copied,
    state.checks.pasted,
    state.checks.routineOn,
    state.checks.liveTest,
    state.checks.draftSend,
    state.checks.week1,
    state.checks.noSecrets,
  ];
  return { done: flags.filter(Boolean).length, total: flags.length };
}

export function BurritoGuide() {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<Saved>(DEFAULTS);
  const [copiedFlash, setCopiedFlash] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [promptDirty, setPromptDirty] = useState(false);

  useEffect(() => {
    setState(loadSaved());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* private mode */
    }
  }, [ready, state]);

  useEffect(() => {
    if (!copiedFlash) return;
    const t = window.setTimeout(() => setCopiedFlash(false), 1800);
    return () => window.clearTimeout(t);
  }, [copiedFlash]);

  const prompt = useMemo(() => buildPrompt(state), [state]);
  const progress = requiredDone(state);
  const pct = Math.round((progress.done / progress.total) * 100);
  const finished =
    state.started &&
    state.checks.grokOpen &&
    state.checks.grokJob &&
    Boolean(state.provider) &&
    state.checks.oneInbox &&
    state.matters.length > 0 &&
    state.checks.copied &&
    state.checks.pasted &&
    state.checks.routineOn &&
    state.checks.liveTest &&
    state.checks.draftSend &&
    state.checks.week1 &&
    state.checks.noSecrets;

  function patch(partial: Partial<Saved>) {
    const next = { ...state, ...partial };
    if (!promptChanged(state, next)) {
      setState(next);
      return;
    }
    setPromptDirty(true);
    setState({ ...next, checks: clearAppliedPromptChecks(next.checks) });
  }

  function toggleCheck(key: keyof Checks) {
    setState((prev) => ({
      ...prev,
      checks: { ...prev.checks, [key]: !prev.checks[key] },
    }));
  }

  function toggleMatter(id: MatterId) {
    const on = state.matters.includes(id);
    const matters = on ? state.matters.filter((m) => m !== id) : [...state.matters, id];
    setPromptDirty(true);
    setState({ ...state, matters, checks: clearAppliedPromptChecks(state.checks) });
  }

  async function copyPrompt() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(prompt);
      ok = true;
    } catch {
      const area = document.createElement("textarea");
      try {
        area.value = prompt;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.left = "-9999px";
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand("copy");
      } finally {
        area.remove();
      }
    }
    if (!ok) {
      setCopiedFlash(false);
      setCopyFailed(true);
      return;
    }
    setCopyFailed(false);
    setCopiedFlash(true);
    setPromptDirty(false);
    setState((prev) => ({ ...prev, checks: { ...prev.checks, copied: true } }));
  }

  function start() {
    patch({ started: true });
    window.setTimeout(() => {
      document.getElementById("step-1")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 40);
  }

  function tweakPrompt() {
    document.getElementById("step-3")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetAll() {
    setState(DEFAULTS);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* private mode */
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (!ready) {
    return <div className="burrito-root min-h-dvh" />;
  }

  const providerName = state.provider === "outlook" ? "Outlook" : "Gmail";

  return (
    <div className="burrito-root">
      <div className="sticky top-0 z-30 border-b-2 border-[var(--espresso)] bg-[var(--cream)]/95 px-4 py-3 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3">
          <div className="burrito-kicker text-[var(--ruby)]">Build along</div>
          <div className="burrito-progress min-w-0 flex-1" aria-hidden>
            <span style={{ width: `${Math.max(pct, 4)}%` }} />
          </div>
          <div className="text-[12px] font-semibold text-[var(--choco)]" data-testid="progress-label">
            {progress.done}/{progress.total}
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-3xl px-4 pb-20 pt-8 sm:px-6">
        <section className="text-center">
          <p className="burrito-kicker inline-block rounded-full border-2 border-dashed border-[var(--ruby)] px-3 py-1 text-[var(--ruby)]">
            You commented BURRITO. Here you go.
          </p>
          <h1 className="burrito-title mt-5 text-[40px] text-[var(--ruby)] sm:text-[58px]">
            Let&apos;s build your
            <br />
            first AI agent
          </h1>
          <p className="mt-3">
            <span className="burrito-tape text-[22px] sm:text-[26px]">for dummies</span>
          </p>
          <p className="mx-auto mt-5 max-w-xl text-[17px] font-medium leading-relaxed text-[var(--choco)]">
            You commented BURRITO. Let&apos;s build your first AI agent together. 15 minutes. Hands on
            keyboard. We set up an email bot that drafts replies — and you always press Send.
          </p>
        </section>

        <section className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            ["Ignore the fear", "You cannot break anything by typing a prompt. Take a breath."],
            ["Close the 40 extra tabs", "Keep this guide and Grok Bot open. That is enough."],
            ["Hands on keyboard", "Watching feels busy. Building one real thing is how it clicks."],
          ].map(([title, body]) => (
            <div key={title} className="burrito-card px-4 py-4 text-left">
              <div className="burrito-kicker text-[var(--teal)]">{title}</div>
              <p className="mt-2 text-[14.5px] leading-snug text-[var(--choco)]">{body}</p>
            </div>
          ))}
        </section>

        <button
          type="button"
          data-testid="start-building"
          onClick={start}
          className="mt-8 w-full rounded-full bg-[var(--ruby)] px-6 py-4 text-[18px] font-extrabold text-[var(--cream)] shadow-[0_8px_0_#6d0000] active:translate-y-px"
        >
          {state.started ? "Keep building" : "Start Building"}
        </button>
        <p className="mt-3 text-center text-[13px] text-[var(--choco)]">
          Your taps and your prompt stay saved on this phone or laptop, even if you switch apps.
        </p>

        <Step
          id="step-1"
          n="1"
          kicker="Get Grok Bot ready together"
          title="Open Grok Bot and give it one job."
        >
          <p className="text-[15.5px] leading-relaxed text-[var(--choco)]">
            Grok Bot is the app where your helper lives. It is not the regular Grok chat. Download it,
            sign in, then we name the job.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href="https://grok.com/product/bot"
              target="_blank"
              rel="noreferrer"
              className="inline-flex rounded-full border-2 border-[var(--espresso)] bg-[var(--cream)] px-4 py-2 text-[14px] font-bold text-[var(--espresso)]"
            >
              Get Grok Bot
            </a>
            <a
              href="https://grok.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex rounded-full border-2 border-[var(--espresso)] bg-white px-4 py-2 text-[14px] font-bold text-[var(--espresso)]"
            >
              Open grok.com
            </a>
          </div>
          <Check
            id="check-grok-open"
            on={state.checks.grokOpen}
            onToggle={() => toggleCheck("grokOpen")}
            label="I opened Grok Bot on my computer or phone and signed in."
          />
          <Check
            id="check-grok-job"
            on={state.checks.grokJob}
            onToggle={() => toggleCheck("grokJob")}
            label='I started a Bot chat and gave it one clear job, like "Email Bot".'
          />
          <Note>
            Menus can look a little different on a phone vs a computer. If you get stuck, ask the Bot:
            &ldquo;Help me start a new Bot named Email Bot.&rdquo; We will not guess secret click-paths.
          </Note>
        </Step>

        <Step id="step-2" n="2" kicker="Connect ONE inbox" title="Start small. One inbox only.">
          <p className="text-[15.5px] leading-relaxed text-[var(--choco)]">
            Tap the email you actually use for work or creating. We leave bank mail and personal-everything
            accounts for later.
          </p>
          <div className="grid grid-cols-2 gap-3">
            {(["gmail", "outlook"] as Provider[]).map((id) => {
              const on = state.provider === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`provider-${id}`}
                  aria-pressed={on}
                  onClick={() => patch({ provider: id })}
                  className={`rounded-2xl border-2 px-4 py-4 text-[16px] font-extrabold ${
                    on
                      ? "border-[var(--ruby)] bg-[var(--ruby)] text-[var(--cream)]"
                      : "border-[var(--espresso)] bg-white text-[var(--espresso)]"
                  }`}
                >
                  {id === "gmail" ? "Gmail" : "Outlook"}
                </button>
              );
            })}
          </div>
          <div
            data-testid="provider-tip"
            className="rounded-2xl border-2 border-[var(--teal)] bg-[#e7f1ef] px-4 py-3 text-[14.5px] leading-relaxed text-[var(--espresso)]"
          >
            {state.provider
              ? `Ask your bot to connect ${providerName} and approve the sign-in card. Stay with one ${providerName} inbox for this first build.`
              : "Pick Gmail or Outlook first. Then ask your bot to connect that inbox and approve the sign-in card."}
          </div>
          <Check
            id="check-one-inbox"
            on={state.checks.oneInbox}
            onToggle={() => toggleCheck("oneInbox")}
            label="I'm connecting ONE inbox first (not my bank or personal-everything accounts on Day 1)."
          />
        </Step>

        <Step
          id="step-3"
          n="3"
          kicker="Build your prompt live"
          title="Tap what you want. Watch the prompt change."
        >
          <p className="text-[15.5px] leading-relaxed text-[var(--choco)]">
            This is the job you will paste into Email Bot. Change a chip and the box below updates right
            away.
          </p>

          <Field label="When should it check?">
            <div className="grid gap-2">
              {SCHEDULES.map((item) => (
                <Choice
                  key={item.id}
                  testId={`schedule-${item.id}`}
                  on={state.schedule === item.id}
                  onClick={() => patch({ schedule: item.id })}
                  label={item.label}
                />
              ))}
            </div>
          </Field>

          <Field label="What matters most to you">
            <div className="flex flex-wrap gap-2">
              {MATTERS.map((item) => {
                const on = state.matters.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`matter-${item.id}`}
                    aria-pressed={on}
                    onClick={() => toggleMatter(item.id)}
                    className={`rounded-full border-2 px-3.5 py-2 text-[13.5px] font-bold ${
                      on
                        ? "border-[var(--teal)] bg-[var(--teal)] text-[var(--cream)]"
                        : "border-[var(--espresso)] bg-white text-[var(--espresso)]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </Field>

          <Field label="Where should it log to-dos?">
            <div className="grid gap-2">
              {LOGS.map((item) => (
                <Choice
                  key={item.id}
                  testId={`log-${item.id}`}
                  on={state.logTo === item.id}
                  onClick={() => patch({ logTo: item.id })}
                  label={item.label}
                />
              ))}
            </div>
          </Field>

          <Field label="How should drafts sound?">
            <div className="grid gap-2 sm:grid-cols-3">
              {TONES.map((item) => (
                <Choice
                  key={item.id}
                  testId={`tone-${item.id}`}
                  on={state.tone === item.id}
                  onClick={() => patch({ tone: item.id })}
                  label={item.label}
                />
              ))}
            </div>
          </Field>

          <Field label="First name for signing drafts (optional)">
            <input
              data-testid="first-name"
              value={state.firstName}
              onChange={(e) => patch({ firstName: e.target.value })}
              placeholder="Sophie"
              className="w-full rounded-2xl border-2 border-[var(--espresso)] bg-white px-4 py-3 text-[16px] text-[var(--espresso)] outline-none"
            />
          </Field>

          <div className="rounded-2xl border-2 border-[var(--ruby)] bg-[#f8e4e4] px-4 py-3 text-[14px] font-semibold leading-relaxed text-[var(--espresso)]">
            Locked-in safety rule: DRAFT ≠ SENT. {GUARDRAIL}
          </div>

          <div>
            <div className="burrito-kicker mb-2 text-[var(--choco)]">Your ready-to-paste prompt</div>
            <pre data-testid="prompt-box" className="burrito-code p-4 text-[13px] leading-relaxed sm:text-[13.5px]">
              {prompt}
            </pre>
          </div>

          {promptDirty ? (
            <p data-testid="prompt-dirty" className="rounded-2xl bg-[#efe4cc] px-4 py-3 text-[13.5px] leading-relaxed text-[var(--choco)]">
              Your prompt changed. Copy it again, paste the new version into Grok Bot, and run one fresh test.
            </p>
          ) : null}
          <button
            type="button"
            data-testid="copy-prompt"
            onClick={copyPrompt}
            className="w-full rounded-full bg-[var(--ruby)] px-6 py-4 text-[18px] font-extrabold text-[var(--cream)] shadow-[0_8px_0_#6d0000] active:translate-y-px"
          >
            {copiedFlash ? "Copied!" : "Copy My Prompt"}
          </button>
          {copyFailed ? (
            <p data-testid="copy-failed" className="text-[13.5px] font-semibold text-[var(--ruby)]">
              Copy did not work. Select the prompt above and copy it yourself.
            </p>
          ) : null}
        </Step>

        <Step
          id="step-4"
          n="4"
          kicker="Paste it and try once"
          title="Turn on the routine. Run 1 live test."
        >
          <Check
            id="check-pasted"
            on={state.checks.pasted}
            onToggle={() => toggleCheck("pasted")}
            label="I pasted my custom prompt into my Email Bot chat in Grok Bot."
          />
          <Check
            id="check-routine"
            on={state.checks.routineOn}
            onToggle={() => toggleCheck("routineOn")}
            label="I confirmed the recurring routine when Grok Bot set it up."
          />
          <Check
            id="check-live-test"
            on={state.checks.liveTest}
            onToggle={() => toggleCheck("liveTest")}
            label="I asked it to run one test scan right now, and I read its first draft before touching Send."
          />
          <Note>
            A new routine often waits for its next clock time. Ask in chat: &ldquo;Run one test scan right
            now.&rdquo; Then read the draft. Do not press Send unless you mean to.
          </Note>
        </Step>

        <Step
          id="step-5"
          n="5"
          kicker="DRAFT ≠ SENT safety check"
          title="Three taps. Then you are done."
        >
          <Check
            id="check-draft-send"
            on={state.checks.draftSend}
            onToggle={() => toggleCheck("draftSend")}
            label="My bot drafts replies — I always press Send."
          />
          <Check
            id="check-week1"
            on={state.checks.week1}
            onToggle={() => toggleCheck("week1")}
            label="I'm starting with 1 inbox and checking drafts during Week 1."
          />
          <Check
            id="check-no-secrets"
            on={state.checks.noSecrets}
            onToggle={() => toggleCheck("noSecrets")}
            label="No passwords, bank logins, or auto-delete permissions."
          />
        </Step>

        {finished ? (
          <section
            data-testid="completion-banner"
            className="burrito-celebrate mt-10 px-5 py-7 text-center"
          >
            <p className="burrito-kicker">You did it</p>
            <h2 className="burrito-title mt-3 text-[32px] text-[var(--cream)] sm:text-[42px]">
              You just built your first AI agent! 🌯
            </h2>
            <p className="mx-auto mt-3 max-w-md text-[15.5px] leading-relaxed text-[var(--cream)]">
              Your Email Bot can scan, sort, and draft. You still press Send. That is the whole trick.
            </p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                data-testid="tweak-prompt"
                onClick={tweakPrompt}
                className="rounded-full bg-[var(--cream)] px-5 py-3 text-[15px] font-extrabold text-[var(--ruby)]"
              >
                Tweak my prompt
              </button>
              <button
                type="button"
                data-testid="reset-build"
                onClick={resetAll}
                className="rounded-full border-2 border-[var(--cream)] px-5 py-3 text-[15px] font-extrabold text-[var(--cream)]"
              >
                Start over
              </button>
            </div>
          </section>
        ) : (
          <p className="mt-10 text-center text-[14px] text-[var(--choco)]">
            Finish the taps above and your done banner will show up here.
          </p>
        )}

        <footer className="burrito-celebrate mt-12 px-5 py-8 text-center">
          <p className="text-[18px] font-extrabold leading-snug">
            I&apos;m Sophie, and this is AI Agents for Dummies.
          </p>
          <p className="mt-2 text-[15px] leading-relaxed">
            Learning should make you feel capable, not behind.
          </p>
          <p className="mt-4 text-[15px] font-bold">@nextbysophie</p>
        </footer>
      </main>
    </div>
  );
}

function Step({
  id,
  n,
  kicker,
  title,
  children,
}: {
  id: string;
  n: string;
  kicker: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="burrito-card mt-8 scroll-mt-20 px-4 py-5 sm:px-6 sm:py-6">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[var(--ruby)] text-[15px] font-extrabold text-[var(--cream)]">
          {n}
        </span>
        <div>
          <div className="burrito-kicker text-[var(--teal)]">{kicker}</div>
          <h2 className="burrito-title mt-1 text-[26px] text-[var(--ruby)] sm:text-[32px]">{title}</h2>
        </div>
      </div>
      <div className="mt-5 space-y-3">{children}</div>
    </section>
  );
}

function Check({
  id,
  on,
  onToggle,
  label,
}: {
  id: string;
  on: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      data-testid={id}
      aria-pressed={on}
      onClick={onToggle}
      className={`flex w-full items-start gap-3 rounded-2xl border-2 px-3.5 py-3 text-left ${
        on
          ? "border-[var(--teal)] bg-[#e7f1ef]"
          : "border-[var(--espresso)] bg-white"
      }`}
    >
      <span
        aria-hidden
        className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-md border-2 text-[13px] font-extrabold ${
          on
            ? "border-[var(--teal)] bg-[var(--teal)] text-[var(--cream)]"
            : "border-[var(--espresso)] text-transparent"
        }`}
      >
        ✓
      </span>
      <span className={`text-[15px] leading-snug ${on ? "text-[var(--choco)]" : "text-[var(--espresso)]"}`}>
        {label}
      </span>
    </button>
  );
}

function Choice({
  testId,
  on,
  onClick,
  label,
}: {
  testId: string;
  on: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-2xl border-2 px-4 py-3 text-left text-[14.5px] font-bold ${
        on
          ? "border-[var(--ruby)] bg-[#f8e4e4] text-[var(--espresso)]"
          : "border-[var(--espresso)] bg-white text-[var(--espresso)]"
      }`}
    >
      {label}
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="burrito-kicker mb-2 text-[var(--choco)]">{label}</div>
      {children}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl bg-[#efe4cc] px-4 py-3 text-[13.5px] leading-relaxed text-[var(--choco)]">
      {children}
    </p>
  );
}
