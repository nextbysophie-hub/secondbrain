"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "nbs-burrito-email-manager";

type Provider = "gmail" | "outlook";
type MorningTime = "7:30 AM" | "8:00 AM" | "9:00 AM";
type Tone = "warm" | "short" | "friendly";
type FollowWhen = "mon" | "monthu";

type Checks = {
  grokOpen: boolean;
  namedBot: boolean;
  connected: boolean;
  oneInbox: boolean;
  copiedSetup: boolean;
  pasted: boolean;
  tested: boolean;
  draftSend: boolean;
  week1: boolean;
  noSecrets: boolean;
};

type Saved = {
  started: boolean;
  provider: Provider | null;
  morningOn: boolean;
  morningTime: MorningTime;
  draftsOn: boolean;
  tone: Tone;
  voiceSample: string;
  followupOn: boolean;
  followupWhen: FollowWhen;
  vip: string;
  cleanupOn: boolean;
  firstName: string;
  checks: Checks;
};

const EMPTY_CHECKS: Checks = {
  grokOpen: false,
  namedBot: false,
  connected: false,
  oneInbox: false,
  copiedSetup: false,
  pasted: false,
  tested: false,
  draftSend: false,
  week1: false,
  noSecrets: false,
};

const DEFAULTS: Saved = {
  started: false,
  provider: null,
  morningOn: true,
  morningTime: "8:00 AM",
  draftsOn: true,
  tone: "warm",
  voiceSample: "",
  followupOn: true,
  followupWhen: "mon",
  vip: "",
  cleanupOn: false,
  firstName: "",
  checks: EMPTY_CHECKS,
};

const TONES: { id: Tone; label: string; sample: string }[] = [
  {
    id: "warm",
    label: "Warm & casual",
    sample: "Hey Maya — yes, I can send the signed copy by Thursday. Want the invoice in the same email?",
  },
  {
    id: "short",
    label: "Short & direct",
    sample: "Yes. Signed copy Thursday. Invoice too?",
  },
  {
    id: "friendly",
    label: "Friendly & professional",
    sample: "Hi Maya, I can send the signed copy by Thursday. Happy to include the invoice as well.",
  },
];

const TEST_PROMPT =
  "Run my inbox triage right now on the last 24 hours. Draft only — do not send or delete anything.";

const FIXES = [
  {
    id: "noisy",
    title: "Too noisy?",
    text: "Stop including newsletters, receipts, and automated notifications. Only show real humans, bills, and deadlines.",
  },
  {
    id: "robot",
    title: "Sounds like a robot?",
    text: "Match my exact tone from these 2 emails I wrote: [paste 2 real sent emails]. Keep replies under 4 sentences.",
  },
  {
    id: "pause",
    title: "Pause the routine?",
    text: "Pause my morning email routine",
  },
  {
    id: "reschedule",
    title: "Change the time?",
    text: "Change my morning email routine to weekdays at 8:30 AM.",
  },
] as const;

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
      checks: { ...EMPTY_CHECKS, ...(parsed.checks ?? {}) },
    };
  } catch {
    return DEFAULTS;
  }
}

function vipList(vip: string): string[] {
  return vip
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 3);
}

function toneLabel(tone: Tone): string {
  return TONES.find((t) => t.id === tone)?.label.toLowerCase() ?? "warm and casual";
}

function buildSetupPrompt(state: Saved): string {
  const inbox = state.provider === "outlook" ? "Outlook" : "Gmail";
  const vips = vipList(state.vip);
  const name = state.firstName.trim();
  const sample = state.voiceSample.trim();
  const lines = [
    `You are my Email Manager for my connected ${inbox} inbox.`,
    "Create these recurring routines inside Grok Bot. Keep every result in this chat.",
    "",
  ];

  if (state.morningOn) {
    lines.push(
      `1. Morning Inbox Triage — every day at ${state.morningTime}:`,
      "- Scan the last 24 hours of email.",
      "- Ignore newsletters, promos, receipts, and automated notifications.",
      "- Send me: Top 3 must-reply emails, bills/invoices due, and calendar deadlines.",
    );
  } else {
    lines.push("1. Morning Inbox Triage is off.");
  }

  lines.push("");
  if (state.draftsOn) {
    lines.push(
      "2. Voice-Matched Draft Replies:",
      `- Write ready-to-send draft replies for important emails. Tone: ${toneLabel(state.tone)}.`,
      "- Keep each draft under 6 sentences.",
    );
    if (sample) lines.push(`- Match this sample of how I write: "${sample}"`);
    if (name) lines.push(`- Sign drafts as ${name}.`);
  } else {
    lines.push("2. Voice-Matched Draft Replies are off. Still never send anything.");
  }

  lines.push("");
  if (state.followupOn) {
    const when = state.followupWhen === "monthu" ? "every Monday and Thursday at 9 AM" : "every Monday at 9 AM";
    lines.push(
      `3. 3-Day Follow-Up Nudges — ${when}:`,
      "- Find sent emails waiting 3+ days with no reply, and unpaid invoices.",
      "- Draft polite follow-ups for me to review.",
    );
  } else {
    lines.push("3. 3-Day Follow-Up Nudges are off.");
  }

  lines.push("");
  if (vips.length) {
    lines.push(
      "4. VIP Sender Alerts:",
      `- Flag emails from these people or domains first: ${vips.join(", ")}.`,
      "- Put VIP mail at the top. Mute the noise under it.",
    );
  } else {
    lines.push("4. VIP Sender Alerts are off until I name someone.");
  }

  lines.push("");
  if (state.cleanupOn) {
    lines.push(
      "5. Weekly Unsubscribe & Junk Cleanup — every Sunday evening:",
      "- List the top noisy senders clogging my inbox so I can clean them out fast.",
      "- Do not unsubscribe or delete anything unless I say so.",
    );
  } else {
    lines.push("5. Weekly Unsubscribe & Junk Cleanup is off.");
  }

  lines.push("", "CRITICAL RULE: DRAFT ≠ SENT.", GUARDRAIL, "If a routine needs a schedule, set it and show me the saved time.");
  return lines.join("\n");
}

function promptFingerprint(state: Saved): string {
  return JSON.stringify({
    provider: state.provider,
    morningOn: state.morningOn,
    morningTime: state.morningTime,
    draftsOn: state.draftsOn,
    tone: state.tone,
    voiceSample: state.voiceSample,
    followupOn: state.followupOn,
    followupWhen: state.followupWhen,
    vip: state.vip,
    cleanupOn: state.cleanupOn,
    firstName: state.firstName,
  });
}

function anyJobOn(state: Saved): boolean {
  return state.morningOn || state.draftsOn || state.followupOn || state.cleanupOn || vipList(state.vip).length > 0;
}

function requiredDone(state: Saved): { done: number; total: number } {
  const flags = [
    state.started,
    state.checks.grokOpen,
    state.checks.namedBot,
    Boolean(state.provider),
    state.checks.connected,
    state.checks.oneInbox,
    state.started && anyJobOn(state),
    state.checks.copiedSetup,
    state.checks.pasted,
    state.checks.tested,
    state.checks.draftSend,
    state.checks.week1,
    state.checks.noSecrets,
  ];
  return { done: flags.filter(Boolean).length, total: flags.length };
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    try {
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      return document.execCommand("copy");
    } finally {
      area.remove();
    }
  }
}

export function BurritoGuide() {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<Saved>(DEFAULTS);
  const [setupCopied, setSetupCopied] = useState(false);
  const [setupCopyFailed, setSetupCopyFailed] = useState(false);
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
    if (!setupCopied) return;
    const t = window.setTimeout(() => setSetupCopied(false), 1800);
    return () => window.clearTimeout(t);
  }, [setupCopied]);

  const prompt = useMemo(() => buildSetupPrompt(state), [state]);
  const progress = requiredDone(state);
  const pct = Math.round((progress.done / progress.total) * 100);
  const finished =
    state.started &&
    state.checks.grokOpen &&
    state.checks.namedBot &&
    Boolean(state.provider) &&
    state.checks.connected &&
    state.checks.oneInbox &&
    anyJobOn(state) &&
    state.checks.copiedSetup &&
    state.checks.pasted &&
    state.checks.tested &&
    state.checks.draftSend &&
    state.checks.week1 &&
    state.checks.noSecrets;

  function patch(partial: Partial<Saved>) {
    const next = { ...state, ...partial };
    if (promptFingerprint(state) === promptFingerprint(next)) {
      setState(next);
      return;
    }
    setPromptDirty(true);
    setState({
      ...next,
      checks: { ...next.checks, copiedSetup: false, pasted: false, tested: false },
    });
  }

  function toggleCheck(key: keyof Checks) {
    setState((prev) => ({
      ...prev,
      checks: { ...prev.checks, [key]: !prev.checks[key] },
    }));
  }

  async function copySetup() {
    const ok = await copyText(prompt);
    if (!ok) {
      setSetupCopied(false);
      setSetupCopyFailed(true);
      return;
    }
    setSetupCopyFailed(false);
    setSetupCopied(true);
    setPromptDirty(false);
    setState((prev) => ({ ...prev, checks: { ...prev.checks, copiedSetup: true } }));
  }

  function start() {
    patch({ started: true });
    window.setTimeout(() => {
      document.getElementById("step-1")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 40);
  }

  function tweakPrompt() {
    document.getElementById("step-2")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetAll() {
    setState(DEFAULTS);
    setPromptDirty(false);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* private mode */
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (!ready) return <div className="burrito-root min-h-dvh" />;

  const providerName = state.provider === "outlook" ? "Outlook" : "Gmail";
  const connectLine = state.provider ? `Connect my ${providerName} account` : "";
  const vips = vipList(state.vip);
  const draftSample = TONES.find((t) => t.id === state.tone)?.sample ?? TONES[0].sample;
  const signOff = state.firstName.trim() ? state.firstName.trim() : "you";

  return (
    <div className="burrito-root">
      <div className="sticky top-0 z-30 border-b-2 border-[var(--espresso)] bg-[var(--cream)]/95 px-4 py-3 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3">
          <div className="burrito-kicker text-[var(--ruby)]">Build along</div>
          <div className="burrito-progress min-w-0 flex-1" aria-hidden>
            <span style={{ width: `${Math.max(pct, 4)}%` }} />
          </div>
          <div className="text-[12px] font-semibold text-[var(--choco)]" data-testid="progress-label">
            {progress.done}/{progress.total}
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-5xl px-4 pb-20 pt-8 sm:px-6">
        <section className="mx-auto max-w-3xl text-center">
          <p className="burrito-kicker inline-block rounded-full border-2 border-dashed border-[var(--ruby)] px-3 py-1 text-[var(--ruby)]">
            You commented BURRITO. Here you go.
          </p>
          <h1 className="burrito-title mt-5 text-[40px] text-[var(--ruby)] sm:text-[58px]">
            Set up your
            <br />
            Email Manager
          </h1>
          <p className="mt-3">
            <span className="burrito-tape text-[22px] sm:text-[26px]">for dummies</span>
          </p>
          <p className="mx-auto mt-5 max-w-xl text-[17px] font-medium leading-relaxed text-[var(--choco)]">
            15 minutes. Grok Bot + one inbox. You get a morning brief and draft replies. You always press Send.
          </p>
        </section>

        <section className="mx-auto mt-8 grid max-w-3xl gap-3 sm:grid-cols-3">
          {[
            ["Open one app", "Grok Bot on your computer or phone. That is the only tool."],
            ["Connect one inbox", "Gmail or Outlook. Not your bank. Not every account."],
            ["Paste, test, done", "Copy the setup prompt, run one live scan, read the draft."],
          ].map(([title, body]) => (
            <div key={title} className="burrito-card px-4 py-4 text-left">
              <div className="burrito-kicker text-[var(--teal)]">{title}</div>
              <p className="mt-2 text-[14.5px] leading-snug text-[var(--choco)]">{body}</p>
            </div>
          ))}
        </section>

        <div className="mx-auto max-w-3xl">
          <button
            type="button"
            data-testid="start-building"
            onClick={start}
            className="mt-8 w-full rounded-full bg-[var(--ruby)] px-6 py-4 text-[18px] font-extrabold text-[var(--cream)] shadow-[0_8px_0_#6d0000] active:translate-y-px"
          >
            {state.started ? "Keep building" : "Start Building"}
          </button>
          <p className="mt-3 text-center text-[13px] text-[var(--choco)]">
            Your taps and your prompt stay saved if you switch apps to download Grok Bot.
          </p>
        </div>

        <Step id="step-1" n="1" kicker="Open Grok Bot and connect your inbox" title="Name it Email Manager. Connect one inbox.">
          <p className="text-[15.5px] leading-relaxed text-[var(--choco)]">
            Open Grok Bot at grok.com or in the app. Sign in. Start a dedicated bot chat and name it{" "}
            <strong>Email Manager</strong>.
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
            label="I opened Grok Bot and signed in."
          />
          <Check
            id="check-named-bot"
            on={state.checks.namedBot}
            onToggle={() => toggleCheck("namedBot")}
            label='I started a bot chat named "Email Manager".'
          />

          <Field label="Which inbox are we connecting?">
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
          </Field>

          {state.provider ? (
            <CopyLine
              testId="copy-connect"
              label={`Paste this into Email Manager`}
              text={connectLine}
            />
          ) : (
            <Note>Pick Gmail or Outlook first. Then copy the one-line connect message.</Note>
          )}
          <Note>Approve the sign-in card when Grok Bot shows it. Stay with this one inbox today.</Note>
          <Check
            id="check-connected"
            on={state.checks.connected}
            onToggle={() => toggleCheck("connected")}
            label="I pasted the connect line and approved the sign-in card."
          />
          <Check
            id="check-one-inbox"
            on={state.checks.oneInbox}
            onToggle={() => toggleCheck("oneInbox")}
            label="I'm connecting ONE inbox first (not my bank or personal-everything accounts on Day 1)."
          />
        </Step>

        <Step id="step-2" n="2" kicker="Pick your real email jobs" title="Turn on the jobs you actually want.">
          <p className="text-[15.5px] leading-relaxed text-[var(--choco)]">
            These jobs run inside Grok Bot chat. Toggle one and the preview below updates right away.
          </p>

          <JobToggle
            id="job-morning"
            on={state.morningOn}
            onToggle={() => patch({ morningOn: !state.morningOn })}
            title="Morning Inbox Triage"
            body="Every morning, scan the last 24 hours. Skip newsletters and promos. Send Top 3 must-reply emails, bills due, and calendar deadlines."
          />
          {state.morningOn ? (
            <Field label="Morning brief time">
              <div className="grid grid-cols-3 gap-2">
                {(["7:30 AM", "8:00 AM", "9:00 AM"] as MorningTime[]).map((time) => (
                  <Choice
                    key={time}
                    testId={`time-${time.replace(":", "").replace(" ", "-")}`}
                    on={state.morningTime === time}
                    onClick={() => patch({ morningTime: time })}
                    label={time}
                  />
                ))}
              </div>
            </Field>
          ) : null}

          <JobToggle
            id="job-drafts"
            on={state.draftsOn}
            onToggle={() => patch({ draftsOn: !state.draftsOn })}
            title="Voice-Matched Draft Replies"
            body="Grok Bot writes a ready-to-send draft. It never auto-sends. You read it, then you press Send."
          />
          {state.draftsOn ? (
            <>
              <Field label="Draft tone">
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
              <Field label="Paste 1 short sample of how you actually write (optional)">
                <textarea
                  data-testid="voice-sample"
                  value={state.voiceSample}
                  onChange={(e) => patch({ voiceSample: e.target.value })}
                  placeholder="Hey — yes I can do Thursday. Send the brief when you can."
                  rows={3}
                  className="w-full rounded-2xl border-2 border-[var(--espresso)] bg-white px-4 py-3 text-[15px] text-[var(--espresso)] outline-none"
                />
              </Field>
            </>
          ) : null}

          <JobToggle
            id="job-followup"
            on={state.followupOn}
            onToggle={() => patch({ followupOn: !state.followupOn })}
            title="3-Day Follow-Up Nudges"
            body="Find sent emails waiting 3+ days with no reply, or unpaid invoices. Draft a polite follow-up for you to review."
          />
          {state.followupOn ? (
            <Field label="When should follow-ups run?">
              <div className="grid gap-2 sm:grid-cols-2">
                <Choice
                  testId="follow-mon"
                  on={state.followupWhen === "mon"}
                  onClick={() => patch({ followupWhen: "mon" })}
                  label="Monday 9 AM"
                />
                <Choice
                  testId="follow-monthu"
                  on={state.followupWhen === "monthu"}
                  onClick={() => patch({ followupWhen: "monthu" })}
                  label="Mon & Thu 9 AM"
                />
              </div>
            </Field>
          ) : null}

          <Field label="VIP sender alerts (optional, 1–3 names or domains)">
            <input
              data-testid="vip-input"
              value={state.vip}
              onChange={(e) => patch({ vip: e.target.value })}
              placeholder="Maya Chen, acme.com, Mom"
              className="w-full rounded-2xl border-2 border-[var(--espresso)] bg-white px-4 py-3 text-[16px] text-[var(--espresso)] outline-none"
            />
          </Field>

          <JobToggle
            id="job-cleanup"
            on={state.cleanupOn}
            onToggle={() => patch({ cleanupOn: !state.cleanupOn })}
            title="Weekly Unsubscribe & Junk Cleanup"
            body="Every Sunday evening, list the top noisy senders so you can clean them out fast. It lists. It does not delete."
          />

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

          <div className="burrito-split">
            <div>
              <div className="burrito-kicker mb-2 text-[var(--choco)]">A. Your ready-to-paste setup prompt</div>
              <pre data-testid="prompt-box" className="burrito-code max-h-[420px] overflow-auto p-4 text-[12.5px] leading-relaxed sm:text-[13px]">
                {prompt}
              </pre>
              {promptDirty ? (
                <p data-testid="prompt-dirty" className="mt-3 rounded-2xl bg-[#efe4cc] px-4 py-3 text-[13.5px] leading-relaxed text-[var(--choco)]">
                  Your setup changed. Copy the new prompt, paste it into Email Manager, and run one fresh test.
                </p>
              ) : null}
              <button
                type="button"
                data-testid="copy-prompt"
                onClick={copySetup}
                className="mt-3 w-full rounded-full bg-[var(--ruby)] px-6 py-4 text-[17px] font-extrabold text-[var(--cream)] shadow-[0_8px_0_#6d0000] active:translate-y-px"
              >
                {setupCopied ? "Copied!" : "Copy Setup Prompt"}
              </button>
              {setupCopyFailed ? (
                <p data-testid="copy-failed" className="mt-2 text-[13.5px] font-semibold text-[var(--ruby)]">
                  Copy did not work. Select the prompt above and copy it yourself.
                </p>
              ) : null}
            </div>

            <div data-testid="live-preview" className="rounded-[24px] border-2 border-[var(--espresso)] bg-white p-4 shadow-[4px_5px_0_var(--espresso)]">
              <div className="burrito-kicker text-[var(--teal)]">B. Live preview: what Grok Bot will send you</div>
              <p className="mt-2 text-[13px] text-[var(--choco)]">Sample only. Your real inbox will fill in the names.</p>

              {vips.length ? (
                <div data-testid="preview-vip" className="mt-3 rounded-2xl border-2 border-[var(--ruby)] bg-[#f8e4e4] px-3 py-3">
                  <div className="burrito-kicker text-[var(--ruby)]">VIP first</div>
                  <p className="mt-1 text-[14.5px] font-bold text-[var(--espresso)]">
                    {vips[0]} — needs a reply today
                  </p>
                </div>
              ) : null}

              {state.morningOn ? (
                <div data-testid="preview-morning" className="mt-3 rounded-2xl bg-[var(--cream)] px-3 py-3">
                  <div className="burrito-kicker text-[var(--choco)]">Morning brief · {state.morningTime}</div>
                  <ul className="mt-2 space-y-1.5 text-[14px] leading-snug text-[var(--espresso)]">
                    <li>1. Maya Chen — “Can you send the signed copy?”</li>
                    <li>2. Studio invoice #184 — due Friday</li>
                    <li>3. Calendar — brand call moved to 3:30 PM</li>
                  </ul>
                </div>
              ) : (
                <p className="mt-3 text-[14px] text-[var(--choco)]">Turn on Morning Inbox Triage to see your daily brief.</p>
              )}

              {state.draftsOn ? (
                <div data-testid="preview-draft" className="mt-3 rounded-2xl border-2 border-[var(--teal)] px-3 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="burrito-kicker text-[var(--teal)]">Draft reply</div>
                    <span className="rounded-full bg-[var(--teal)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[var(--cream)]">
                      Review & Press Send
                    </span>
                  </div>
                  <p className="mt-2 text-[14px] leading-relaxed text-[var(--espresso)]">{draftSample}</p>
                  <p className="mt-2 text-[13px] font-semibold text-[var(--choco)]">— {signOff}</p>
                </div>
              ) : null}

              {state.followupOn ? (
                <div data-testid="preview-followup" className="mt-3 rounded-2xl bg-[#efe4cc] px-3 py-3">
                  <div className="burrito-kicker text-[var(--choco)]">
                    Follow-up nudge · {state.followupWhen === "monthu" ? "Mon & Thu 9 AM" : "Monday 9 AM"}
                  </div>
                  <p className="mt-2 text-[14px] leading-snug text-[var(--espresso)]">
                    Jordan still has not replied about the March invoice. Draft ready for you to review.
                  </p>
                </div>
              ) : null}

              {state.cleanupOn ? (
                <p data-testid="preview-cleanup" className="mt-3 text-[13.5px] text-[var(--choco)]">
                  Sunday evening: a short list of noisy senders. You choose what to clean.
                </p>
              ) : null}
            </div>
          </div>
        </Step>

        <Step id="step-3" n="3" kicker="Paste, test live, and fine-tune" title="Run one real scan. Then fix Day 1 snags.">
          <Check
            id="check-pasted"
            on={state.checks.pasted}
            onToggle={() => toggleCheck("pasted")}
            label="I pasted my setup prompt into Email Manager."
          />
          <CopyLine testId="copy-test" label="Then copy this test prompt" text={TEST_PROMPT} />
          <Check
            id="check-tested"
            on={state.checks.tested}
            onToggle={() => toggleCheck("tested")}
            label="I ran the test and read the first draft before touching Send."
          />

          <Field label="Fix it fast">
            <div className="grid gap-3">
              {FIXES.map((fix) => (
                <CopyLine key={fix.id} testId={`copy-fix-${fix.id}`} label={fix.title} text={fix.text} />
              ))}
            </div>
          </Field>
        </Step>

        <Step id="step-4" n="4" kicker="DRAFT ≠ SENT safety check" title="Three taps. Then you are done.">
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
          <section data-testid="completion-banner" className="burrito-celebrate mt-10 px-5 py-7 text-center">
            <p className="burrito-kicker">You did it</p>
            <h2 className="burrito-title mt-3 text-[32px] text-[var(--cream)] sm:text-[42px]">
              You just built your first AI agent! 🌯
            </h2>
            <p className="mx-auto mt-3 max-w-md text-[15.5px] leading-relaxed text-[var(--cream)]">
              Email Manager can scan, brief, and draft. You still press Send.
            </p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                data-testid="tweak-prompt"
                onClick={tweakPrompt}
                className="rounded-full bg-[var(--cream)] px-5 py-3 text-[15px] font-extrabold text-[var(--ruby)]"
              >
                Tweak my setup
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
          <p className="mt-2 text-[15px] leading-relaxed">Learning should make you feel capable, not behind.</p>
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
        on ? "border-[var(--teal)] bg-[#e7f1ef]" : "border-[var(--espresso)] bg-white"
      }`}
    >
      <span
        aria-hidden
        className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-md border-2 text-[13px] font-extrabold ${
          on ? "border-[var(--teal)] bg-[var(--teal)] text-[var(--cream)]" : "border-[var(--espresso)] text-transparent"
        }`}
      >
        ✓
      </span>
      <span className={`text-[15px] leading-snug ${on ? "text-[var(--choco)]" : "text-[var(--espresso)]"}`}>{label}</span>
    </button>
  );
}

function JobToggle({
  id,
  on,
  onToggle,
  title,
  body,
}: {
  id: string;
  on: boolean;
  onToggle: () => void;
  title: string;
  body: string;
}) {
  return (
    <button
      type="button"
      data-testid={id}
      aria-pressed={on}
      onClick={onToggle}
      className={`w-full rounded-2xl border-2 px-4 py-4 text-left ${
        on ? "border-[var(--teal)] bg-[#e7f1ef]" : "border-[var(--espresso)] bg-white"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="text-[16px] font-extrabold text-[var(--espresso)]">{title}</div>
        <span className={`burrito-kicker ${on ? "text-[var(--teal)]" : "text-[var(--choco)]"}`}>{on ? "On" : "Off"}</span>
      </div>
      <p className="mt-2 text-[14px] leading-snug text-[var(--choco)]">{body}</p>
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
        on ? "border-[var(--ruby)] bg-[#f8e4e4] text-[var(--espresso)]" : "border-[var(--espresso)] bg-white text-[var(--espresso)]"
      }`}
    >
      {label}
    </button>
  );
}

function CopyLine({ testId, label, text }: { testId: string; label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(t);
  }, [copied]);

  return (
    <div className="rounded-2xl border-2 border-[var(--espresso)] bg-[var(--cream)] p-3">
      <div className="burrito-kicker text-[var(--choco)]">{label}</div>
      <p className="mt-2 text-[14.5px] font-semibold leading-snug text-[var(--espresso)]">{text}</p>
      <button
        type="button"
        data-testid={testId}
        onClick={async () => {
          const ok = await copyText(text);
          setFailed(!ok);
          setCopied(ok);
        }}
        className="mt-3 w-full rounded-full bg-[var(--ruby)] px-4 py-2.5 text-[14px] font-extrabold text-[var(--cream)]"
      >
        {copied ? "Copied!" : "Copy"}
      </button>
      {failed ? (
        <p className="mt-2 text-[13px] font-semibold text-[var(--ruby)]">Copy did not work. Select the line and copy it yourself.</p>
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="burrito-kicker mb-2 text-[var(--choco)]">{label}</div>
      {children}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl bg-[#efe4cc] px-4 py-3 text-[13.5px] leading-relaxed text-[var(--choco)]">{children}</p>
  );
}
