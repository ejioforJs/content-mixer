"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

type Tone = "Professional" | "Casual" | "Bold";
type Platform = "tweet" | "linkedin" | "instagram" | "youtube";
type ThemeMode = "light" | "dark";

type HistoryItem = {
  id: string;
  idea: string;
  tone: Tone;
  createdAt: string;
};

type OutputMap = Record<Platform, string>;
type VariantMap = Record<Platform, number>;

const HISTORY_KEY = "content-mixer:idea-history";
const THEME_KEY = "content-mixer:theme";
const HISTORY_EVENT = "content-mixer:history-change";
const EMPTY_HISTORY: HistoryItem[] = [];

let cachedHistoryRaw: string | null | undefined;
let cachedHistorySnapshot: HistoryItem[] = EMPTY_HISTORY;

const PLATFORMS: Array<{
  id: Platform;
  label: string;
  eyebrow: string;
  detail: string;
  target: string;
  checklist: [string, string, string];
}> = [
  {
    id: "tweet",
    label: "Tweet",
    eyebrow: "Scroll-stopping short form",
    detail: "Lead with the payoff, keep it tight, and land one clear idea.",
    target: "120-280 characters",
    checklist: [
      "Start with the strongest outcome or opinion.",
      "Keep the post focused on one idea.",
      "Use one clean CTA or punchline.",
    ],
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    eyebrow: "Narrative + insight",
    detail: "Open with context, add a lesson, and end with a clear takeaway.",
    target: "300-900 characters",
    checklist: [
      "Open with a situation people recognize.",
      "Add one useful lesson or point of view.",
      "Close with a takeaway or question.",
    ],
  },
  {
    id: "instagram",
    label: "Instagram",
    eyebrow: "Caption with personality",
    detail: "Hook quickly, stay human, and finish with a simple prompt.",
    target: "120-350 characters",
    checklist: [
      "Make the first line easy to stop for.",
      "Keep the emotion or angle consistent.",
      "End with a reply-worthy prompt.",
    ],
  },
  {
    id: "youtube",
    label: "YouTube",
    eyebrow: "Title + hook",
    detail: "Promise the value in the title and earn attention in the first beat.",
    target: "Title under 70 characters",
    checklist: [
      "Make the title specific, not vague.",
      "Use the hook to create curiosity immediately.",
      "Lead with what the viewer will get.",
    ],
  },
];

const TONES: Array<{
  id: Tone;
  label: string;
  description: string;
}> = [
  {
    id: "Professional",
    label: "Professional",
    description: "Clear, polished, and insight-led.",
  },
  {
    id: "Casual",
    label: "Casual",
    description: "Friendly, conversational, and easygoing.",
  },
  {
    id: "Bold",
    label: "Bold",
    description: "Direct, confident, and attention-grabbing.",
  },
];

const EMPTY_STATE_ITEMS = [
  {
    label: "Paste the brief",
    detail: "Describe the launch, lesson, offer, or idea you want to publish.",
  },
  {
    label: "Choose the tone",
    detail: "Set the voice you want the drafts to carry across every channel.",
  },
  {
    label: "Generate the mix",
    detail: "Create four platform-specific drafts without leaving the page.",
  },
  {
    label: "Review before posting",
    detail: "Check length, copy the draft, or regenerate a single platform.",
  },
];

const STOP_WORDS = new Set([
  "about",
  "after",
  "again",
  "along",
  "also",
  "because",
  "being",
  "before",
  "between",
  "could",
  "every",
  "first",
  "from",
  "have",
  "idea",
  "into",
  "just",
  "more",
  "only",
  "over",
  "platform",
  "really",
  "should",
  "that",
  "their",
  "there",
  "these",
  "they",
  "this",
  "turn",
  "using",
  "with",
  "your",
]);

function createEmptyVariants(): VariantMap {
  return {
    tweet: 0,
    linkedin: 0,
    instagram: 0,
    youtube: 0,
  };
}

function normalizeIdea(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

function compactIdea(input: string, words = 9): string {
  const trimmed = normalizeIdea(input);
  const parts = trimmed.split(" ");

  if (parts.length <= words) {
    return trimmed;
  }

  return `${parts.slice(0, words).join(" ")}...`;
}

function toTitleCase(input: string): string {
  return normalizeIdea(input)
    .toLowerCase()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function toSentenceCase(input: string): string {
  const trimmed = normalizeIdea(input);

  if (!trimmed) {
    return "";
  }

  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
}

function getKeywords(input: string): string[] {
  return Array.from(
    new Set(
      normalizeIdea(input)
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(Boolean)
        .filter((word) => word.length > 3 && !STOP_WORDS.has(word)),
    ),
  );
}

function toHashtag(word: string): string {
  return `#${word.charAt(0).toUpperCase()}${word.slice(1)}`;
}

function getHashtags(
  input: string,
  limit: number,
  fallback: string[],
): string {
  const words = getKeywords(input).slice(0, limit);

  if (!words.length) {
    return fallback.join(" ");
  }

  return words.map(toHashtag).join(" ");
}

function hashSeed(input: string): number {
  let hash = 0;

  for (const char of input) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }

  return hash;
}

function pick<T>(items: T[], seed: number, offset = 0): T {
  return items[(seed + offset) % items.length];
}

function trimSnippet(input: string): string {
  const compact = input.replace(/\s+/g, " ").trim();

  if (compact.length <= 78) {
    return compact;
  }

  return `${compact.slice(0, 75)}...`;
}

function countWords(input: string): number {
  const compact = normalizeIdea(input);

  return compact ? compact.split(" ").length : 0;
}

function countLines(input: string): number {
  return input
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean).length;
}

function getOutputStatus(platform: Platform, output: string): {
  label: string;
  detail: string;
  tone: "ready" | "trim" | "light";
} {
  const characters = output.length;

  if (platform === "tweet") {
    if (characters > 280) {
      return {
        label: "Needs trimming",
        detail: "This Tweet is over the 280 character limit.",
        tone: "trim",
      };
    }

    if (characters < 120) {
      return {
        label: "Could go further",
        detail: "There is room to sharpen the idea or add a CTA.",
        tone: "light",
      };
    }

    return {
      label: "Ready to post",
      detail: "The length is in a healthy range for X.",
      tone: "ready",
    };
  }

  if (platform === "linkedin") {
    if (characters < 300) {
      return {
        label: "Could add depth",
        detail: "Consider one more lesson, proof point, or closing thought.",
        tone: "light",
      };
    }

    if (characters > 900) {
      return {
        label: "Consider tightening",
        detail:
          "The post may land better with a shorter opening and a clearer takeaway.",
        tone: "trim",
      };
    }

    return {
      label: "Ready to review",
      detail: "The draft has enough space for context and a useful takeaway.",
      tone: "ready",
    };
  }

  if (platform === "instagram") {
    if (characters < 120) {
      return {
        label: "Could feel richer",
        detail: "A stronger first line or closing prompt would help.",
        tone: "light",
      };
    }

    if (characters > 350) {
      return {
        label: "Could be tighter",
        detail: "The caption may feel cleaner with fewer lines or hashtags.",
        tone: "trim",
      };
    }

    return {
      label: "Ready to caption",
      detail: "The caption length is solid for a quick-read post.",
      tone: "ready",
    };
  }

  if (characters < 90) {
    return {
      label: "Could push harder",
      detail: "The title or hook can make a stronger promise.",
      tone: "light",
    };
  }

  if (characters > 220) {
    return {
      label: "Consider tightening",
      detail: "YouTube hooks usually land better when the opening is leaner.",
      tone: "trim",
    };
  }

  return {
    label: "Ready to test",
    detail: "The title and hook length are in a practical range.",
    tone: "ready",
  };
}

function getCombinedOutputText(outputs: OutputMap): string {
  return PLATFORMS.map(
    (platform) => `${platform.label}\n${outputs[platform.id]}`,
  ).join("\n\n");
}

function buildPlatformOutput(
  platform: Platform,
  idea: string,
  tone: Tone,
  variation: number,
): string {
  const cleanIdea = normalizeIdea(idea);
  const shortIdea = compactIdea(cleanIdea);
  const sentenceIdea = toSentenceCase(cleanIdea);
  const shortTitleIdea = toTitleCase(shortIdea.replace(/\.\.\.$/, ""));
  const seed = hashSeed(`${platform}:${tone}:${cleanIdea}:${variation}`);
  const keywords = getKeywords(cleanIdea);
  const primaryKeyword = keywords[0] ?? "the message";
  const secondaryKeyword = keywords[1] ?? "the outcome";
  const closingPrompt = {
    Professional: [
      "What would you emphasize first?",
      "What would you test in the opening line?",
      "What part of the story matters most here?",
    ],
    Casual: [
      "Would this angle make you stop and read?",
      "How would you open this post?",
      "Would you post this version?",
    ],
    Bold: [
      "Would this hook earn the click?",
      "Is the value obvious fast enough?",
      "What would you cut to make it hit harder?",
    ],
  }[tone];

  const hashtags = {
    tweet: getHashtags(cleanIdea, 2, ["#ContentOps", "#CreatorWorkflow"]),
    linkedin: getHashtags(cleanIdea, 3, [
      "#MarketingStrategy",
      "#ContentSystems",
      "#Growth",
    ]),
    instagram: getHashtags(cleanIdea, 3, [
      "#ContentIdeas",
      "#BrandStory",
      "#CreateMore",
    ]),
    youtube: getHashtags(cleanIdea, 2, ["#YouTubeStrategy", "#CreatorOps"]),
  };

  if (platform === "tweet") {
    const professional = [
      () =>
        `Working on ${shortIdea}? Lead with the clearest outcome first, keep the wording tight, and make the value obvious right away. ${hashtags.tweet}`,
      () =>
        `${sentenceIdea}. Put the payoff in line one, keep one clear point, and let the strongest benefit carry the post. ${hashtags.tweet}`,
      () =>
        `If ${shortIdea} is the story, make ${primaryKeyword} feel useful fast and end with a simple next step. ${hashtags.tweet}`,
    ];

    const casual = [
      () =>
        `If you're posting about ${shortIdea}, skip the long intro. Open with the best part and keep the rest easy to scan. ${hashtags.tweet}`,
      () =>
        `${sentenceIdea}. Put the most interesting angle up front, keep it crisp, and let the takeaway do the heavy lifting. ${hashtags.tweet}`,
      () =>
        `Trying to talk about ${shortIdea}? Start with the payoff, not the backstory. That is usually the whole game. ${hashtags.tweet}`,
    ];

    const bold = [
      () =>
        `${sentenceIdea}. Do not bury the hook. Lead with the payoff, cut the fluff, and make people care in the first sentence. ${hashtags.tweet}`,
      () =>
        `If ${shortIdea} matters, say why fast. Sharp promise. Clear value. Zero filler. ${hashtags.tweet}`,
      () =>
        `Stop warming up the audience. ${sentenceIdea}. Make the outcome obvious and let the message hit immediately. ${hashtags.tweet}`,
    ];

    const options = {
      Professional: professional,
      Casual: casual,
      Bold: bold,
    }[tone];

    return pick(options, seed)();
  }

  if (platform === "linkedin") {
    const professional = [
      () =>
        `We are shaping ${cleanIdea} right now.\n\nThe key is not saying everything at once. It is leading with the clearest outcome, then using the next few lines to prove why it matters.\n\nThat structure makes the story easier to understand and easier to trust, especially when ${primaryKeyword} is the part people need to remember first.\n\n${pick(closingPrompt, seed)}\n\n${hashtags.linkedin}`,
      () =>
        `When we talk about ${cleanIdea}, the best version is usually the clearest one.\n\nStart with the shift you want people to understand. Then add the context that proves it. Then close with the takeaway that sticks.\n\nThat simple arc keeps the post useful instead of overloaded.\n\n${pick(closingPrompt, seed, 1)}\n\n${hashtags.linkedin}`,
      () =>
        `There is a better way to frame ${cleanIdea} on LinkedIn.\n\nLead with the insight, not the setup. Make the outcome concrete. Then show why ${secondaryKeyword} matters right now.\n\nThat is usually what turns a decent post into one people finish and share.\n\n${pick(closingPrompt, seed, 2)}\n\n${hashtags.linkedin}`,
    ];

    const casual = [
      () =>
        `We have been working through ${cleanIdea}, and one thing keeps standing out.\n\nThe message gets much stronger when the opening says exactly why someone should care, instead of making them wait for the point.\n\nOnce the first two lines are clear, the rest of the post gets easier to write and easier to read.\n\n${pick(closingPrompt, seed)}\n\n${hashtags.linkedin}`,
      () =>
        `Here is the simpler way to talk about ${cleanIdea}.\n\nStart with the strongest point. Add just enough context to make it believable. End with one next step or question.\n\nThat rhythm makes the post feel human without making it ramble.\n\n${pick(closingPrompt, seed, 1)}\n\n${hashtags.linkedin}`,
      () =>
        `If ${cleanIdea} is the topic, the post does not need more complexity. It needs more clarity.\n\nSay what changes for the audience. Explain why that change matters. Then leave them with one thought worth responding to.\n\nThat is usually enough.\n\n${pick(closingPrompt, seed, 2)}\n\n${hashtags.linkedin}`,
    ];

    const bold = [
      () =>
        `Most posts about ${cleanIdea} lose people because they take too long to say something concrete.\n\nOpen with the sharpest promise. Strip away the throat-clearing. Make ${primaryKeyword} feel urgent before line three.\n\nThat is what gets attention and keeps it.\n\n${pick(closingPrompt, seed)}\n\n${hashtags.linkedin}`,
      () =>
        `If you are posting about ${cleanIdea}, stop hiding the value in the middle.\n\nPut the outcome first. Follow with the proof. End with the line people remember.\n\nThat order is the difference between a post that gets skimmed and a post that lands.\n\n${pick(closingPrompt, seed, 1)}\n\n${hashtags.linkedin}`,
      () =>
        `Here is the better standard for a LinkedIn post on ${cleanIdea}.\n\nBe specific fast. Make the point memorable. Give the audience a reason to care before they hit “see more.”\n\nThat is how the story earns attention.\n\n${pick(closingPrompt, seed, 2)}\n\n${hashtags.linkedin}`,
    ];

    const options = {
      Professional: professional,
      Casual: casual,
      Bold: bold,
    }[tone];

    return pick(options, seed)();
  }

  if (platform === "instagram") {
    const professional = [
      () =>
        `✨ ${sentenceIdea}.\n\nLead with the clearest benefit, keep the caption focused, and make the next step feel natural for the person reading.\n\n${pick(closingPrompt, seed)}\n\n${hashtags.instagram}`,
      () =>
        `💡 ${sentenceIdea}.\n\nThe strongest caption usually says one thing well: what changes, why it matters, and what the audience should do next.\n\n${pick(closingPrompt, seed, 1)}\n\n${hashtags.instagram}`,
      () =>
        `🌿 ${sentenceIdea}.\n\nKeep the first line strong, keep the middle clean, and make ${secondaryKeyword} easy to feel in one pass.\n\n${pick(closingPrompt, seed, 2)}\n\n${hashtags.instagram}`,
    ];

    const casual = [
      () =>
        `🤝 ${sentenceIdea}.\n\nStart with the angle people care about most, keep the caption easy to read, and finish with a question that invites a reply.\n\n${pick(closingPrompt, seed)}\n\n${hashtags.instagram}`,
      () =>
        `📌 ${sentenceIdea}.\n\nIf the first line lands, the rest can stay simple. Say the point clearly, add a little feeling, and leave people with something to respond to.\n\n${pick(closingPrompt, seed, 1)}\n\n${hashtags.instagram}`,
      () =>
        `🫶 ${sentenceIdea}.\n\nA strong caption does not need a lot of filler. One sharp hook, one useful point, one clean close.\n\n${pick(closingPrompt, seed, 2)}\n\n${hashtags.instagram}`,
    ];

    const bold = [
      () =>
        `🔥 ${sentenceIdea}.\n\nDo not ease into it. Open with the payoff, make the story feel immediate, and end with a prompt people can answer fast.\n\n${pick(closingPrompt, seed)}\n\n${hashtags.instagram}`,
      () =>
        `⚡ ${sentenceIdea}.\n\nThe caption should hit quickly, not circle the point. Make ${primaryKeyword} obvious and let the energy do the rest.\n\n${pick(closingPrompt, seed, 1)}\n\n${hashtags.instagram}`,
      () =>
        `🚀 ${sentenceIdea}.\n\nStop with the slow build. Lead with the value, keep the message clean, and let the close push for action.\n\n${pick(closingPrompt, seed, 2)}\n\n${hashtags.instagram}`,
    ];

    const options = {
      Professional: professional,
      Casual: casual,
      Bold: bold,
    }[tone];

    return pick(options, seed)();
  }

  const professional = [
    () =>
      `Title: How to Position ${shortTitleIdea} So People Care\n\nHook: If you are trying to explain ${cleanIdea}, start with the clearest outcome first and make the payoff impossible to miss.`,
    () =>
      `Title: ${shortTitleIdea}: What to Say First\n\nHook: Most strong videos on ${primaryKeyword} work because the promise is clear in the first line. This is how to get there faster.`,
    () =>
      `Title: The Smartest Way to Explain ${shortTitleIdea}\n\nHook: In this breakdown, we take ${cleanIdea} and tighten the message until the value lands immediately.`,
  ];

  const casual = [
    () =>
      `Title: How to Talk About ${shortTitleIdea} Without Losing People\n\nHook: If your idea is solid but the message feels fuzzy, here is how to make ${primaryKeyword} click faster.`,
    () =>
      `Title: ${shortTitleIdea}: The Clearer Version of the Story\n\nHook: We are taking ${cleanIdea} and turning it into a sharper opener, a clearer promise, and a better reason to watch.`,
    () =>
      `Title: What Makes ${shortTitleIdea} Worth Clicking\n\nHook: The difference is usually not the idea itself. It is how fast the viewer understands the payoff.`,
  ];

  const bold = [
    () =>
      `Title: Stop Explaining ${shortTitleIdea} the Slow Way\n\nHook: If the value of ${cleanIdea} is real, say it up front and make the viewer care in the first beat.`,
    () =>
      `Title: ${shortTitleIdea}: Lead With the Payoff\n\nHook: Weak hooks wander. Strong hooks tell people exactly why ${primaryKeyword} matters before they can click away.`,
    () =>
      `Title: The Stronger Hook for ${shortTitleIdea}\n\nHook: We are cutting the warm-up, tightening the promise, and making ${secondaryKeyword} land faster.`,
  ];

  const options = {
    Professional: professional,
    Casual: casual,
    Bold: bold,
  }[tone];

  return pick(options, seed)();
}

function buildOutputs(
  idea: string,
  tone: Tone,
  variants: VariantMap,
): OutputMap {
  return {
    tweet: buildPlatformOutput("tweet", idea, tone, variants.tweet),
    linkedin: buildPlatformOutput("linkedin", idea, tone, variants.linkedin),
    instagram: buildPlatformOutput("instagram", idea, tone, variants.instagram),
    youtube: buildPlatformOutput("youtube", idea, tone, variants.youtube),
  };
}

function isTone(value: unknown): value is Tone {
  return (
    value === "Professional" || value === "Casual" || value === "Bold"
  );
}

function parseHistorySnapshot(raw: string | null): HistoryItem[] {
  if (raw === cachedHistoryRaw) {
    return cachedHistorySnapshot;
  }

  cachedHistoryRaw = raw;

  if (!raw) {
    cachedHistorySnapshot = EMPTY_HISTORY;
    return cachedHistorySnapshot;
  }

  try {
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      cachedHistorySnapshot = EMPTY_HISTORY;
      return cachedHistorySnapshot;
    }

    cachedHistorySnapshot = parsed
      .map((item) => {
        if (!item || typeof item !== "object") {
          return null;
        }

        const record = item as Record<string, unknown>;

        if (
          typeof record.id !== "string" ||
          typeof record.idea !== "string" ||
          !isTone(record.tone) ||
          typeof record.createdAt !== "string"
        ) {
          return null;
        }

        return {
          id: record.id,
          idea: record.idea,
          tone: record.tone,
          createdAt: record.createdAt,
        };
      })
      .filter((item): item is HistoryItem => item !== null)
      .slice(0, 5);
    return cachedHistorySnapshot;
  } catch {
    cachedHistorySnapshot = EMPTY_HISTORY;
    return cachedHistorySnapshot;
  }
}

function getHistorySnapshot(): HistoryItem[] {
  if (typeof window === "undefined") {
    return EMPTY_HISTORY;
  }

  return parseHistorySnapshot(window.localStorage.getItem(HISTORY_KEY));
}

function getHistoryServerSnapshot(): HistoryItem[] {
  return EMPTY_HISTORY;
}

function readTheme(): ThemeMode {
  if (typeof document !== "undefined") {
    const datasetTheme = document.documentElement.dataset.theme;

    if (datasetTheme === "light" || datasetTheme === "dark") {
      return datasetTheme;
    }
  }

  if (typeof window === "undefined") {
    return "light";
  }

  try {
    const stored = window.localStorage.getItem(THEME_KEY);

    if (stored === "light" || stored === "dark") {
      return stored;
    }
  } catch {
    return "light";
  }

  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function subscribeToHistory(onStoreChange: () => void): () => void {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(HISTORY_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(HISTORY_EVENT, onStoreChange);
  };
}

function writeHistory(history: HistoryItem[]) {
  const serialized = JSON.stringify(history);

  cachedHistoryRaw = serialized;
  cachedHistorySnapshot = history;
  window.localStorage.setItem(HISTORY_KEY, serialized);
  window.dispatchEvent(new Event(HISTORY_EVENT));
}

function formatHistoryDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Saved recently";
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function LoadingCard() {
  return (
    <div className="space-y-4 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-5">
      <div className="h-4 w-28 animate-pulse rounded-full bg-[color:var(--accent-soft)]" />
      <div className="space-y-3">
        <div className="h-4 w-full animate-pulse rounded-full bg-[color:var(--surface)]" />
        <div className="h-4 w-[92%] animate-pulse rounded-full bg-[color:var(--surface)]" />
        <div className="h-4 w-[88%] animate-pulse rounded-full bg-[color:var(--surface)]" />
        <div className="h-4 w-[84%] animate-pulse rounded-full bg-[color:var(--surface)]" />
        <div className="h-4 w-[70%] animate-pulse rounded-full bg-[color:var(--surface)]" />
      </div>
    </div>
  );
}

function ContentMixerLogo() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 7h11" />
      <path d="M9 12h11" />
      <path d="M4 17h11" />
      <circle cx="18" cy="7" r="2" fill="currentColor" stroke="none" />
      <circle cx="6" cy="12" r="2" fill="currentColor" stroke="none" />
      <circle cx="18" cy="17" r="2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2.5" />
      <path d="M12 19.5V22" />
      <path d="m4.93 4.93 1.77 1.77" />
      <path d="m17.3 17.3 1.77 1.77" />
      <path d="M2 12h2.5" />
      <path d="M19.5 12H22" />
      <path d="m4.93 19.07 1.77-1.77" />
      <path d="m17.3 6.7 1.77-1.77" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

export default function ContentMixerApp() {
  const [idea, setIdea] = useState("");
  const [tone, setTone] = useState<Tone>("Professional");
  const [activePlatform, setActivePlatform] = useState<Platform>("tweet");
  const [outputs, setOutputs] = useState<OutputMap | null>(null);
  const [variants, setVariants] = useState<VariantMap>(createEmptyVariants);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [regeneratingPlatform, setRegeneratingPlatform] =
    useState<Platform | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<Platform | "all" | null>(
    null,
  );
  const [lastGenerated, setLastGenerated] = useState<{
    idea: string;
    tone: Tone;
  } | null>(null);

  const generationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const history = useSyncExternalStore(
    subscribeToHistory,
    getHistorySnapshot,
    getHistoryServerSnapshot,
  );

  useEffect(() => {
    return () => {
      if (generationTimerRef.current) {
        clearTimeout(generationTimerRef.current);
      }

      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const normalizedIdea = normalizeIdea(idea);
  const wordCount = countWords(normalizedIdea);
  const activePlatformConfig =
    PLATFORMS.find((platform) => platform.id === activePlatform) ?? PLATFORMS[0];
  const currentOutput = outputs?.[activePlatform] ?? "";
  const currentOutputStatus = currentOutput
    ? getOutputStatus(activePlatform, currentOutput)
    : null;
  const currentOutputStatusClass = currentOutputStatus
    ? {
        ready: "text-emerald-600 dark:text-emerald-400",
        trim: "text-amber-600 dark:text-amber-400",
        light: "text-[color:var(--foreground)]",
      }[currentOutputStatus.tone]
    : "";
  const currentOutputWords = currentOutput ? countWords(currentOutput) : 0;
  const currentOutputLines = currentOutput ? countLines(currentOutput) : 0;
  const isBusy = isGeneratingAll || regeneratingPlatform !== null;
  const isDirty =
    lastGenerated !== null &&
    (lastGenerated.idea !== normalizedIdea || lastGenerated.tone !== tone);

  const generateLabel = !outputs
    ? "Generate content mix"
    : isDirty
      ? "Refresh content mix"
      : "Generate fresh variations";

  function saveHistoryItem(nextIdea: string, nextTone: Tone) {
    const newEntry: HistoryItem = {
      id: `${Date.now()}`,
      idea: nextIdea,
      tone: nextTone,
      createdAt: new Date().toISOString(),
    };

    const deduped = history.filter(
      (item) =>
        !(
          item.idea.toLowerCase() === nextIdea.toLowerCase() &&
          item.tone === nextTone
        ),
    );

    writeHistory([newEntry, ...deduped].slice(0, 5));
  }

  function runFullGeneration(targetPlatform: Platform = "tweet") {
    if (!normalizedIdea) {
      return;
    }

    if (generationTimerRef.current) {
      clearTimeout(generationTimerRef.current);
    }

    setActivePlatform(targetPlatform);
    setIsGeneratingAll(true);
    setRegeneratingPlatform(null);

    const nextVariants: VariantMap = {
      tweet: variants.tweet + 1,
      linkedin: variants.linkedin + 1,
      instagram: variants.instagram + 1,
      youtube: variants.youtube + 1,
    };

    generationTimerRef.current = setTimeout(() => {
      setVariants(nextVariants);
      setOutputs(buildOutputs(normalizedIdea, tone, nextVariants));
      setLastGenerated({
        idea: normalizedIdea,
        tone,
      });
      saveHistoryItem(normalizedIdea, tone);
      setIsGeneratingAll(false);
    }, 900);
  }

  function handleRegenerate(platform: Platform) {
    if (!normalizedIdea) {
      return;
    }

    if (!outputs || isDirty) {
      runFullGeneration(platform);
      return;
    }

    if (generationTimerRef.current) {
      clearTimeout(generationTimerRef.current);
    }

    const nextCount = variants[platform] + 1;

    setActivePlatform(platform);
    setRegeneratingPlatform(platform);

    generationTimerRef.current = setTimeout(() => {
      const nextVariants = {
        ...variants,
        [platform]: nextCount,
      };

      setVariants(nextVariants);
      setOutputs((current) => ({
        ...(current ?? buildOutputs(normalizedIdea, tone, variants)),
        [platform]: buildPlatformOutput(platform, normalizedIdea, tone, nextCount),
      }));
      setLastGenerated({
        idea: normalizedIdea,
        tone,
      });
      setRegeneratingPlatform(null);
    }, 600);
  }

  async function handleCopy(target: Platform | "all") {
    const output =
      target === "all"
        ? outputs
          ? getCombinedOutputText(outputs)
          : ""
        : outputs?.[target] ?? "";

    if (!output || !navigator.clipboard) {
      return;
    }

    try {
      await navigator.clipboard.writeText(output);

      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
      }

      setCopiedTarget(target);
      copiedTimerRef.current = setTimeout(() => {
        setCopiedTarget(null);
      }, 1600);
    } catch {
      setCopiedTarget(null);
    }
  }

  function clearWorkspace() {
    if (generationTimerRef.current) {
      clearTimeout(generationTimerRef.current);
    }

    setIdea("");
    setTone("Professional");
    setActivePlatform("tweet");
    setOutputs(null);
    setVariants(createEmptyVariants());
    setLastGenerated(null);
    setIsGeneratingAll(false);
    setRegeneratingPlatform(null);
    setCopiedTarget(null);
  }

  return (
    <main className="relative isolate min-h-screen overflow-hidden px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <div
        className="pointer-events-none absolute inset-0 opacity-90"
        style={{
          background:
            "radial-gradient(circle at 12% 8%, rgba(15,124,255,0.16), transparent 28%), radial-gradient(circle at 82% 14%, rgba(16,196,139,0.16), transparent 22%)",
        }}
      />
      <div className="pointer-events-none absolute -left-20 top-36 h-72 w-72 rounded-full bg-[rgba(15,124,255,0.14)] blur-3xl" />
      <div className="pointer-events-none absolute right-0 top-10 h-72 w-72 rounded-full bg-[rgba(16,196,139,0.12)] blur-3xl" />

      <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-6">
        <header className="flex flex-col gap-4 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-5 py-4 shadow-[0_32px_120px_-64px_var(--shadow-strong)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#1b5cff_0%,#6172ff_48%,#11c48a_100%)] text-white shadow-[0_16px_40px_-18px_rgba(17,91,255,0.8)]">
              <ContentMixerLogo />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[color:var(--muted)]">
                ContentMixer
              </p>
              <p className="mt-1 text-sm text-[color:var(--muted)]">
                Local-first workspace for channel-ready drafts
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const nextTheme: ThemeMode =
                readTheme() === "dark" ? "light" : "dark";

              document.documentElement.dataset.theme = nextTheme;
              window.localStorage.setItem(THEME_KEY, nextTheme);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] px-4 py-2 text-sm font-medium text-[color:var(--foreground)] transition duration-200 hover:-translate-y-0.5 hover:border-[color:var(--accent)]"
            aria-label="Toggle theme"
          >
            <SunIcon />
            Toggle theme
          </button>
        </header>

        <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-[0_32px_120px_-64px_var(--shadow-strong)] backdrop-blur-xl sm:p-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-[color:var(--border)] bg-[color:var(--surface-strong)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-[color:var(--muted)]">
              Browser-only MVP
            </div>
            <h1 className="mt-5 max-w-3xl text-4xl font-semibold tracking-[-0.05em] text-[color:var(--foreground)] sm:text-5xl lg:text-6xl">
              Turn one idea into content for every platform
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-8 text-[color:var(--muted)] sm:text-lg">
              Paste a launch, feature update, campaign angle, lesson, or offer.
              ContentMixer turns it into platform-specific drafts for X,
              LinkedIn, Instagram, and YouTube without sending your brief
              anywhere.
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-4">
                <p className="text-sm text-[color:var(--muted)]">Output mix</p>
                <p className="mt-2 text-2xl font-semibold tracking-[-0.04em]">
                  4 platform drafts
                </p>
              </div>
              <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-4">
                <p className="text-sm text-[color:var(--muted)]">Editing</p>
                <p className="mt-2 text-2xl font-semibold tracking-[-0.04em]">
                  Regenerate one channel
                </p>
              </div>
              <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-4">
                <p className="text-sm text-[color:var(--muted)]">Privacy</p>
                <p className="mt-2 text-2xl font-semibold tracking-[-0.04em]">
                  On-device history
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-[0_32px_120px_-64px_var(--shadow-strong)] backdrop-blur-xl sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[color:var(--muted)]">
              What Ships Today
            </p>
            <div className="mt-5 space-y-4">
              <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-4">
                <p className="text-sm text-[color:var(--muted)]">Brief in</p>
                <p className="mt-2 text-base font-medium">
                  Write one clear brief and use it as the source for every draft.
                </p>
              </div>
              <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-4">
                <p className="text-sm text-[color:var(--muted)]">Per-platform copy</p>
                <p className="mt-2 text-base font-medium">
                  Each output is structured for the platform instead of duplicated.
                </p>
              </div>
              <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-4">
                <p className="text-sm text-[color:var(--muted)]">Review + publish</p>
                <p className="mt-2 text-base font-medium">
                  Check fit, copy one draft, or copy the entire bundle in a single click.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-[0.98fr_1.22fr]">
          <aside className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-[0_32px_120px_-64px_var(--shadow-strong)] backdrop-blur-xl sm:p-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[color:var(--muted)]">
                  Brief
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em]">
                  Shape the source idea
                </h2>
                <p className="mt-2 text-sm leading-7 text-[color:var(--muted)]">
                  Include the message, offer, audience, or result you want the
                  drafts to make obvious.
                </p>
              </div>

              <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] px-3 py-2 text-right">
                <p className="text-[11px] uppercase tracking-[0.2em] text-[color:var(--muted)]">
                  Word count
                </p>
                <p className="mt-1 text-lg font-semibold">{wordCount}</p>
              </div>
            </div>

            <label
              htmlFor="idea"
              className="mt-6 block text-sm font-medium text-[color:var(--foreground)]"
            >
              Source brief
            </label>
            <textarea
              id="idea"
              value={idea}
              onChange={(event) => setIdea(event.target.value)}
              placeholder="Describe the idea, launch, lesson, feature, or offer you want to turn into publishable drafts."
              className="mt-3 min-h-[220px] w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] px-4 py-4 text-base leading-7 text-[color:var(--foreground)] outline-none transition duration-200 placeholder:text-[color:var(--muted)] focus:border-[color:var(--accent)] focus:ring-4 focus:ring-[rgba(15,124,255,0.12)]"
            />

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--muted)]">
                  Include
                </p>
                <p className="mt-2 text-sm leading-6">
                  What you are sharing and why it matters.
                </p>
              </div>
              <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--muted)]">
                  Clarify
                </p>
                <p className="mt-2 text-sm leading-6">
                  Who it is for or what outcome it creates.
                </p>
              </div>
              <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--muted)]">
                  Finish
                </p>
                <p className="mt-2 text-sm leading-6">
                  Add the action you want the reader to take next.
                </p>
              </div>
            </div>

            <div className="mt-6">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Tone</p>
                <p className="text-xs text-[color:var(--muted)]">
                  Changes the framing, pacing, and energy
                </p>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {TONES.map((option) => {
                  const isActive = option.id === tone;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setTone(option.id)}
                      className={`rounded-2xl border px-4 py-4 text-left transition duration-200 ${
                        isActive
                          ? "border-[color:var(--accent)] bg-[rgba(15,124,255,0.1)] shadow-[0_18px_36px_-24px_rgba(15,124,255,0.45)]"
                          : "border-[color:var(--border)] bg-[color:var(--surface-strong)] hover:-translate-y-0.5 hover:border-[color:var(--accent)]"
                      }`}
                      aria-pressed={isActive}
                    >
                      <p className="text-sm font-semibold">{option.label}</p>
                      <p className="mt-1 text-sm leading-6 text-[color:var(--muted)]">
                        {option.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => runFullGeneration()}
              disabled={!normalizedIdea || isBusy}
              className="mt-6 inline-flex w-full items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#1b5cff_0%,#6172ff_48%,#11c48a_100%)] px-5 py-4 text-base font-semibold text-white shadow-[0_26px_60px_-28px_rgba(27,92,255,0.75)] transition duration-200 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isGeneratingAll ? "Generating 4 formats..." : generateLabel}
            </button>

            <button
              type="button"
              onClick={clearWorkspace}
              disabled={isBusy || (!outputs && !normalizedIdea)}
              className="mt-3 inline-flex w-full items-center justify-center rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] px-5 py-3 text-sm font-medium transition duration-200 hover:-translate-y-0.5 hover:border-[color:var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Clear workspace
            </button>

            <div className="mt-6 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold">Recent ideas</p>
                  <p className="mt-1 text-xs text-[color:var(--muted)]">
                    Stored on this device only
                  </p>
                </div>
                <span className="rounded-full bg-[rgba(15,124,255,0.1)] px-3 py-1 text-xs font-medium text-[color:var(--accent)]">
                  Last 5
                </span>
              </div>

              {history.length > 0 ? (
                <div className="mt-4 space-y-3">
                  {history.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setIdea(item.idea);
                        setTone(item.tone);
                        setActivePlatform("tweet");
                      }}
                      className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[color:var(--accent)]"
                    >
                      <p className="text-sm font-medium leading-6">
                        {item.idea}
                      </p>
                      <p className="mt-2 text-xs uppercase tracking-[0.18em] text-[color:var(--muted)]">
                        {item.tone} tone • {formatHistoryDate(item.createdAt)}
                      </p>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm leading-7 text-[color:var(--muted)]">
                  Generate one set of drafts and your recent briefs will stay
                  here for quick reuse.
                </p>
              )}
            </div>
          </aside>

          <section className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-[0_32px_120px_-64px_var(--shadow-strong)] backdrop-blur-xl sm:p-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[color:var(--muted)]">
                  Output
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em]">
                  Review the draft set
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-[color:var(--muted)]">
                  Move through each channel, check fit, copy the one you want,
                  or regenerate a single draft without changing the rest.
                </p>
              </div>

              <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] px-3 py-2 text-right">
                <p className="text-[11px] uppercase tracking-[0.2em] text-[color:var(--muted)]">
                  Status
                </p>
                <p className="mt-1 text-sm font-medium">
                  {outputs
                    ? isDirty
                      ? "Refresh needed"
                      : "Draft set ready"
                    : "Brief required"}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              {PLATFORMS.map((platform) => {
                const isActive = platform.id === activePlatform;
                const isRefreshing = regeneratingPlatform === platform.id;
                const hasContent = Boolean(outputs?.[platform.id]);

                return (
                  <button
                    key={platform.id}
                    type="button"
                    onClick={() => setActivePlatform(platform.id)}
                    className={`min-w-[168px] rounded-2xl border px-4 py-3 text-left transition duration-200 ${
                      isActive
                        ? "border-[color:var(--accent)] bg-[rgba(15,124,255,0.1)] shadow-[0_18px_36px_-24px_rgba(15,124,255,0.45)]"
                        : "border-[color:var(--border)] bg-[color:var(--surface-strong)] hover:-translate-y-0.5 hover:border-[color:var(--accent)]"
                    }`}
                    aria-pressed={isActive}
                    >
                      <p className="text-sm font-semibold">{platform.label}</p>
                      <p className="mt-1 text-sm leading-6 text-[color:var(--muted)]">
                        {isGeneratingAll
                          ? "Generating..."
                          : isRefreshing
                            ? "Refreshing..."
                            : hasContent
                              ? platform.target
                              : platform.detail}
                      </p>
                    </button>
                );
              })}
            </div>

            <div className="mt-5 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[color:var(--muted)]">
                    {activePlatformConfig.eyebrow}
                  </p>
                  <h3 className="mt-2 text-xl font-semibold tracking-[-0.03em]">
                    {activePlatformConfig.label}
                  </h3>
                  <p className="mt-2 text-sm leading-7 text-[color:var(--muted)]">
                    {activePlatformConfig.detail}
                  </p>
                  <div className="mt-3 inline-flex rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-1 text-xs font-medium text-[color:var(--muted)]">
                    Target: {activePlatformConfig.target}
                  </div>
                </div>

                {outputs ? (
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopy(activePlatform);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-2 text-sm font-medium transition duration-200 hover:-translate-y-0.5 hover:border-[color:var(--accent)]"
                    >
                      <CopyIcon />
                      {copiedTarget === activePlatform ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopy("all");
                      }}
                      className="inline-flex items-center gap-2 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-2 text-sm font-medium transition duration-200 hover:-translate-y-0.5 hover:border-[color:var(--accent)]"
                    >
                      <CopyIcon />
                      {copiedTarget === "all" ? "Bundle copied" : "Copy all drafts"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRegenerate(activePlatform)}
                      disabled={isBusy && regeneratingPlatform !== activePlatform}
                      className="inline-flex items-center gap-2 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-2 text-sm font-medium transition duration-200 hover:-translate-y-0.5 hover:border-[color:var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <RefreshIcon />
                      {regeneratingPlatform === activePlatform || isGeneratingAll
                        ? "Refreshing..."
                        : isDirty
                          ? "Refresh all"
                          : "Regenerate"}
                    </button>
                  </div>
                ) : null}
              </div>

              {outputs && isDirty ? (
                <div className="mt-5 rounded-2xl border border-[rgba(15,124,255,0.22)] bg-[rgba(15,124,255,0.08)] px-4 py-3 text-sm leading-7 text-[color:var(--foreground)]">
                  The brief or tone changed after the last run. Refresh the mix
                  before you publish so every channel stays aligned.
                </div>
              ) : null}

              <div className="mt-6">
                {isGeneratingAll || regeneratingPlatform === activePlatform ? (
                  <LoadingCard />
                ) : currentOutput ? (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-4">
                      <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4">
                        <p className="text-[11px] uppercase tracking-[0.2em] text-[color:var(--muted)]">
                          Characters
                        </p>
                        <p className="mt-2 text-xl font-semibold">{currentOutput.length}</p>
                      </div>
                      <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4">
                        <p className="text-[11px] uppercase tracking-[0.2em] text-[color:var(--muted)]">
                          Words
                        </p>
                        <p className="mt-2 text-xl font-semibold">{currentOutputWords}</p>
                      </div>
                      <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4">
                        <p className="text-[11px] uppercase tracking-[0.2em] text-[color:var(--muted)]">
                          Lines
                        </p>
                        <p className="mt-2 text-xl font-semibold">{currentOutputLines}</p>
                      </div>
                      <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4">
                        <p className="text-[11px] uppercase tracking-[0.2em] text-[color:var(--muted)]">
                          Fit
                        </p>
                        <p className={`mt-2 text-sm font-semibold ${currentOutputStatusClass}`}>
                          {currentOutputStatus?.label}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-[color:var(--muted)]">
                          {activePlatformConfig.target}
                        </p>
                      </div>
                    </div>

                    <article className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-5 text-[15px] leading-8 whitespace-pre-line text-[color:var(--foreground)] sm:p-6 sm:text-base">
                      {currentOutput}
                    </article>

                    <div className="grid gap-3 lg:grid-cols-[0.9fr_1.1fr]">
                      <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--muted)]">
                          Publishing check
                        </p>
                        <p className={`mt-3 text-sm font-semibold ${currentOutputStatusClass}`}>
                          {currentOutputStatus?.label}
                        </p>
                        <p className="mt-2 text-sm leading-6 text-[color:var(--muted)]">
                          {currentOutputStatus?.detail}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--muted)]">
                          Review before posting
                        </p>
                        <div className="mt-3 space-y-3">
                          {activePlatformConfig.checklist.map((item) => (
                            <div
                              key={item}
                              className="flex items-start gap-3 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] px-3 py-3"
                            >
                              <span className="mt-0.5 h-2.5 w-2.5 rounded-full bg-[color:var(--accent)]" />
                              <p className="text-sm leading-6">{item}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-[color:var(--border)] bg-[color:var(--surface)] p-5 sm:p-6">
                    <p className="text-lg font-semibold tracking-[-0.03em]">
                      No drafts yet
                    </p>
                    <p className="mt-3 max-w-2xl text-sm leading-7 text-[color:var(--muted)]">
                      Add a brief, choose the voice, and generate the first set
                      of drafts to start reviewing platform by platform.
                    </p>
                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                      {EMPTY_STATE_ITEMS.map((item) => (
                        <div
                          key={item.label}
                          className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-strong)] p-4"
                        >
                          <p className="text-sm font-semibold">{item.label}</p>
                          <p className="mt-2 text-sm leading-6 text-[color:var(--muted)]">
                            {item.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {outputs ? (
                <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {PLATFORMS.filter((platform) => platform.id !== activePlatform).map(
                    (platform) => (
                      <button
                        key={platform.id}
                        type="button"
                        onClick={() => setActivePlatform(platform.id)}
                        className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[color:var(--accent)]"
                      >
                        <p className="text-sm font-semibold">{platform.label}</p>
                        <p className="mt-2 text-sm leading-6 text-[color:var(--muted)]">
                          {trimSnippet(outputs[platform.id])}
                        </p>
                      </button>
                    ),
                  )}
                </div>
              ) : null}
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}
