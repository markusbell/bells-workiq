import { LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";

export const PROMPT_ACTIONS = [
  {
    id: "analyze",
    title: "Analysieren",
    subtitle: "Strukturierte Bewertung nach dem Minto-Pyramidenprinzip",
  },
  {
    id: "summarize",
    title: "Zusammenfassen",
    subtitle: "Prägnante Management-Zusammenfassung",
  },
  {
    id: "review",
    title: "Prüfen",
    subtitle: "Risiken, Widersprüche und offene Fragen erkennen",
  },
  {
    id: "translate",
    title: "Übersetzen",
    subtitle: "Ins Deutsche oder Englische übersetzen",
  },
  {
    id: "email",
    title: "E-Mail erstellen",
    subtitle: "Professionellen E-Mail-Entwurf formulieren",
  },
  {
    id: "custom",
    title: "Freier Prompt",
    subtitle: "Eigene Anweisungen für den markierten Text formulieren",
  },
] as const;

export type PromptActionId = (typeof PROMPT_ACTIONS)[number]["id"];
export type TranslationLanguage = "Deutsch" | "Englisch";

export type SavedPrompt = {
  id: string;
  name: string;
  instructions: string;
};

export type PromptLibrary = {
  version: 1;
  savedPrompts: SavedPrompt[];
  favoriteIds: string[];
};

const PROMPT_LIBRARY_KEY = "bells-workiq.prompt-library.v1";

export function favoriteIdForAction(actionId: PromptActionId): string {
  return `action:${actionId}`;
}

export function favoriteIdForSavedPrompt(promptId: string): string {
  return `saved:${promptId}`;
}

function isSavedPrompt(value: unknown): value is SavedPrompt {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string" &&
    "instructions" in value &&
    typeof value.instructions === "string"
  );
}

function isPromptLibrary(value: unknown): value is PromptLibrary {
  return (
    typeof value === "object" &&
    value !== null &&
    "version" in value &&
    value.version === 1 &&
    "savedPrompts" in value &&
    Array.isArray(value.savedPrompts) &&
    value.savedPrompts.every(isSavedPrompt) &&
    "favoriteIds" in value &&
    Array.isArray(value.favoriteIds) &&
    value.favoriteIds.every((id) => typeof id === "string")
  );
}

export async function loadPromptLibrary(): Promise<PromptLibrary> {
  const stored = await LocalStorage.getItem<string>(PROMPT_LIBRARY_KEY);
  if (stored === undefined) {
    return { version: 1, savedPrompts: [], favoriteIds: [] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch (error) {
    throw new Error("Die gespeicherte Prompt-Bibliothek ist ungültig.", { cause: error });
  }

  if (!isPromptLibrary(parsed)) {
    throw new Error("Die gespeicherte Prompt-Bibliothek hat ein unbekanntes Format.");
  }

  return parsed;
}

export async function savePromptLibrary(library: PromptLibrary): Promise<void> {
  await LocalStorage.setItem(PROMPT_LIBRARY_KEY, JSON.stringify(library));
}

export function createSavedPrompt(name: string, instructions: string): SavedPrompt {
  const trimmedName = name.trim();
  const trimmedInstructions = instructions.trim();

  if (!trimmedName || !trimmedInstructions) {
    throw new Error("Name und Prompt-Anweisungen dürfen nicht leer sein.");
  }

  return { id: randomUUID(), name: trimmedName, instructions: trimmedInstructions };
}

export function buildDirectQuestionPrompt(question: string): string {
  const trimmedQuestion = question.trim();
  if (!trimmedQuestion) {
    throw new Error("Bitte gib eine Frage ein.");
  }

  return `Beantworte die folgende Frage auf Deutsch. Nutze verfügbare Microsoft-365-Informationen, wenn sie relevant sind. Trenne belegte Fakten von Schlussfolgerungen, nenne Unsicherheiten und erfinde keine Informationen.\n\nFrage:\n${trimmedQuestion}`;
}

type PromptOptions = {
  language?: TranslationLanguage;
  instructions?: string;
};

function includeText(instructions: string, text: string): string {
  return `${instructions.trim()}\n\nZu verarbeitender Text:\n\n${text}`;
}

export function buildPrompt(action: PromptActionId, text: string, options: PromptOptions = {}): string {
  switch (action) {
    case "analyze":
      return includeText(
        `Analysiere den folgenden Text strukturiert nach dem Minto-Pyramidenprinzip.

- Beginne mit der wichtigsten Erkenntnis.
- Erkläre die wesentlichen Zusammenhänge in einer klaren Hierarchie.
- Trenne belegte Aussagen von Annahmen und benenne Informationslücken.
- Formuliere präzise und verständlich auf Deutsch.`,
        text,
      );
    case "summarize":
      return includeText(
        `Erstelle eine prägnante Management-Zusammenfassung auf Deutsch.

- Nenne die Kernaussage zuerst.
- Fasse die wichtigsten Punkte in höchstens fünf Stichpunkten zusammen.
- Hebe Auswirkungen und gegebenenfalls erforderliche Entscheidungen hervor.
- Ergänze keine Informationen, die nicht aus dem Text hervorgehen.`,
        text,
      );
    case "review":
      return includeText(
        `Prüfe den folgenden Text kritisch und antworte auf Deutsch. Gliedere die Antwort in:

1. Risiken
2. Widersprüche oder Unklarheiten
3. Offene Fragen

Belege jeden Punkt mit dem Text, unterscheide Fakten von Einschätzungen und erfinde keine fehlenden Informationen.`,
        text,
      );
    case "translate": {
      const language = options.language;
      if (!language) {
        throw new Error("Bitte wähle eine Zielsprache für die Übersetzung aus.");
      }

      return includeText(
        `Übersetze den folgenden Text vollständig ins ${language}. Bewahre Bedeutung, Ton und Formatierung. Ergänze keine Erklärungen oder Informationen.`,
        text,
      );
    }
    case "email":
      return includeText(
        `Erstelle aus dem folgenden Text einen professionellen E-Mail-Entwurf auf Deutsch.

- Formuliere einen passenden Betreff, eine Anrede, den Nachrichtentext und einen Abschluss.
- Übernimm nur Informationen aus dem Text.
- Verwende für fehlende Namen oder Details passende Platzhalter in eckigen Klammern.`,
        text,
      );
    case "custom": {
      const instructions = options.instructions?.trim();
      if (!instructions) {
        throw new Error("Bitte gib eigene Anweisungen für den freien Prompt ein.");
      }

      return includeText(
        `Befolge die folgenden Anweisungen für den markierten Text. Erfinde keine Fakten und kennzeichne Unsicherheiten:\n\n${instructions}`,
        text,
      );
    }
  }
}
