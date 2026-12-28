import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Form,
  getSelectedText,
  Icon,
  LaunchProps,
  List,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { authenticate } from "./oauth";
import {
  buildDirectQuestionPrompt,
  buildPrompt,
  createSavedPrompt,
  favoriteIdForAction,
  favoriteIdForSavedPrompt,
  loadPromptLibrary,
  PROMPT_ACTIONS,
  savePromptLibrary,
  type PromptActionId,
  type PromptLibrary,
  type SavedPrompt,
} from "./prompts";
import { askWorkIQ } from "./workiq";

type Screen =
  | { type: "loading" }
  | { type: "free-question" }
  | { type: "picker" }
  | { type: "manage-prompts" }
  | { type: "prompt-form"; promptId?: string }
  | { type: "custom-prompt" }
  | { type: "running"; title: string; statusIndex: number; icon: string }
  | { type: "authenticating"; title: string; verificationUri: string; userCode: string }
  | { type: "result"; title: string; answer: string }
  | { type: "error"; title: string; message: string; returnToManage?: boolean };

type PromptEntry =
  | { type: "action"; key: string; action: (typeof PROMPT_ACTIONS)[number] }
  | { type: "saved"; key: string; prompt: SavedPrompt };

const ACTION_ICONS: Record<PromptActionId, Icon> = {
  analyze: Icon.MagnifyingGlass,
  summarize: Icon.Document,
  review: Icon.ExclamationMark,
  translate: Icon.Globe,
  email: Icon.Envelope,
  custom: Icon.Pencil,
};

const PROCESSING_ICONS: Record<PromptActionId, string> = {
  analyze: "Analyze.svg",
  summarize: "Summary.svg",
  review: "Review.svg",
  translate: "Translate.svg",
  email: "Email.svg",
  custom: "Custom-Prompt.svg",
};

const PROCESSING_STATUSES = [
  "Copilot verarbeitet deine Anfrage ...",
  "Die relevanten Informationen werden ausgewertet ...",
  "Copilot formuliert eine Antwort ...",
  "Die Antwort wird fertiggestellt ...",
];

type CommandProps = LaunchProps<{
  arguments?: { question?: string };
  launchContext?: { savedPromptId?: string };
}>;

export default function Command({ arguments: commandArguments, launchContext }: CommandProps) {
  const initialQuestion = commandArguments?.question?.trim() ?? "";
  const savedPromptId = launchContext?.savedPromptId?.trim() ?? "";
  const [screen, setScreen] = useState<Screen>({ type: "loading" });
  const [selectedText, setSelectedText] = useState("");
  const [questionError, setQuestionError] = useState(false);
  const [promptFormError, setPromptFormError] = useState("");
  const [promptLibrary, setPromptLibrary] = useState<PromptLibrary>({
    version: 1,
    savedPrompts: [],
    favoriteIds: [],
  });
  const [conversationId, setConversationId] = useState<string>();
  const isMounted = useRef(true);

  const runPrompt = useCallback(
    async (title: string, prompt: string, continueConversationId?: string, icon = "Copilot.png"): Promise<void> => {
      setScreen({ type: "running", title, statusIndex: 0, icon });

      try {
        const auth = await authenticate((response) => {
          if (!isMounted.current) return;

          setScreen({
            type: "authenticating",
            title,
            verificationUri: response.verificationUri,
            userCode: response.userCode,
          });
        });

        if (!isMounted.current) return;

        setScreen({ type: "running", title, statusIndex: 0, icon });
        const reply = await askWorkIQ(auth.accessToken, prompt, continueConversationId);

        if (isMounted.current) {
          setConversationId(reply.conversationId);
          setScreen({ type: "result", title, answer: reply.answer });
        }
      } catch (error) {
        if (isMounted.current) {
          setScreen({
            type: "error",
            title,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    isMounted.current = true;

    const selectionPromise = initialQuestion ? Promise.resolve("") : getSelectedText().catch(() => "");
    void Promise.all([selectionPromise, loadPromptLibrary()])
      .then(([text, library]) => {
        if (!active) return;

        setPromptLibrary(library);
        if (initialQuestion) {
          void runPrompt("Freie Frage", buildDirectQuestionPrompt(initialQuestion));
        } else if (savedPromptId) {
          const savedPrompt = library.savedPrompts.find((prompt) => prompt.id === savedPromptId);
          if (!savedPrompt) {
            setScreen({
              type: "error",
              title: "Gespeicherter Prompt nicht gefunden",
              message: "Dieser Prompt wurde möglicherweise gelöscht. Aktualisiere das Widget und versuche es erneut.",
            });
          } else if (!text.trim()) {
            setScreen({
              type: "error",
              title: "Kein Text markiert",
              message: `Markiere zuerst den gewünschten Text im Browser und starte dann „${savedPrompt.name}“ erneut über das Widget.`,
            });
          } else {
            setSelectedText(text);
            void runPrompt(
              savedPrompt.name,
              buildPrompt("custom", text, { instructions: savedPrompt.instructions }),
              undefined,
              PROCESSING_ICONS.custom,
            );
          }
        } else if (text.trim()) {
          setSelectedText(text);
          setScreen({ type: "picker" });
        } else {
          setScreen({ type: "free-question" });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setScreen({
            type: "error",
            title: "Prompt-Bibliothek",
            message: error instanceof Error ? error.message : String(error),
          });
        }
      });

    return () => {
      active = false;
      isMounted.current = false;
    };
  }, [initialQuestion, runPrompt, savedPromptId]);

  useEffect(() => {
    if (screen.type !== "running") return;

    const interval = setInterval(() => {
      setScreen((current) =>
        current.type === "running"
          ? { ...current, statusIndex: (current.statusIndex + 1) % PROCESSING_STATUSES.length }
          : current,
      );
    }, 2200);

    return () => clearInterval(interval);
  }, [screen.type]);

  function runBuiltPrompt(
    action: PromptActionId,
    title: string,
    options?: { language?: "Deutsch" | "Englisch"; instructions?: string },
  ) {
    void runPrompt(title, buildPrompt(action, selectedText, options), undefined, PROCESSING_ICONS[action]);
  }

  function returnToPromptHome() {
    if (selectedText) {
      setScreen({ type: "picker" });
    } else {
      setScreen({ type: "free-question" });
    }
  }

  function openPromptForm(promptId?: string) {
    setPromptFormError("");
    setScreen({ type: "prompt-form", promptId });
  }

  async function updatePromptLibrary(next: PromptLibrary): Promise<boolean> {
    try {
      await savePromptLibrary(next);
      if (isMounted.current) setPromptLibrary(next);
      return true;
    } catch (error) {
      if (isMounted.current) {
        setScreen({
          type: "error",
          title: "Prompt-Bibliothek",
          message: error instanceof Error ? error.message : String(error),
          returnToManage: true,
        });
      }

      return false;
    }
  }

  async function toggleFavorite(favoriteId: string): Promise<void> {
    const favorites = new Set(promptLibrary.favoriteIds);
    if (favorites.has(favoriteId)) {
      favorites.delete(favoriteId);
    } else {
      favorites.add(favoriteId);
    }

    await updatePromptLibrary({ ...promptLibrary, favoriteIds: [...favorites] });
  }

  async function persistSavedPrompt(promptId: string | undefined, name: string, instructions: string): Promise<void> {
    const trimmedName = name.trim();
    const trimmedInstructions = instructions.trim();
    if (!trimmedName || !trimmedInstructions) {
      setPromptFormError("Bitte gib sowohl einen Namen als auch Prompt-Anweisungen ein.");
      return;
    }

    const existingPrompt = promptId ? promptLibrary.savedPrompts.find((prompt) => prompt.id === promptId) : undefined;
    if (promptId && !existingPrompt) {
      setPromptFormError("Dieser gespeicherte Prompt wurde nicht gefunden.");
      return;
    }

    const savedPrompt = existingPrompt
      ? { ...existingPrompt, name: trimmedName, instructions: trimmedInstructions }
      : createSavedPrompt(trimmedName, trimmedInstructions);
    const savedPrompts = existingPrompt
      ? promptLibrary.savedPrompts.map((prompt) => (prompt.id === promptId ? savedPrompt : prompt))
      : [...promptLibrary.savedPrompts, savedPrompt];

    if (await updatePromptLibrary({ ...promptLibrary, savedPrompts })) {
      setPromptFormError("");
      setScreen({ type: "manage-prompts" });
    }
  }

  async function deleteSavedPrompt(prompt: SavedPrompt): Promise<void> {
    const confirmed = await confirmAlert({
      title: "Delete BELLS Prompt?",
      message: `Delete "${prompt.name}"? This cannot be undone.`,
      primaryAction: {
        title: "Delete Prompt",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const favoriteId = favoriteIdForSavedPrompt(prompt.id);
    const next: PromptLibrary = {
      ...promptLibrary,
      savedPrompts: promptLibrary.savedPrompts.filter((item) => item.id !== prompt.id),
      favoriteIds: promptLibrary.favoriteIds.filter((id) => id !== favoriteId),
    };
    await updatePromptLibrary(next);
  }

  function runSavedPrompt(prompt: SavedPrompt) {
    void runPrompt(
      prompt.name,
      buildPrompt("custom", selectedText, { instructions: prompt.instructions }),
      undefined,
      PROCESSING_ICONS.custom,
    );
  }

  function renderPromptEntry(entry: PromptEntry) {
    const title = entry.type === "action" ? entry.action.title : entry.prompt.name;
    const rawSubtitle =
      entry.type === "action" ? entry.action.subtitle : entry.prompt.instructions.replace(/\s+/g, " ");
    const subtitle = rawSubtitle.length > 140 ? `${rawSubtitle.slice(0, 137)}...` : rawSubtitle;
    const icon = entry.type === "action" ? ACTION_ICONS[entry.action.id] : Icon.Pencil;
    const isFavorite = promptLibrary.favoriteIds.includes(entry.key);

    return (
      <List.Item
        key={entry.key}
        title={title}
        subtitle={subtitle}
        icon={icon}
        actions={
          <ActionPanel>
            {entry.type === "saved" ? (
              <Action title="Run Saved Prompt" onAction={() => runSavedPrompt(entry.prompt)} />
            ) : entry.action.id === "translate" ? (
              <>
                <Action
                  title="Translate to German"
                  icon={Icon.Globe}
                  onAction={() => runBuiltPrompt("translate", "Übersetzen (Deutsch)", { language: "Deutsch" })}
                />
                <Action
                  title="Translate to English"
                  icon={Icon.Globe}
                  onAction={() => runBuiltPrompt("translate", "Übersetzen (Englisch)", { language: "Englisch" })}
                />
              </>
            ) : entry.action.id === "custom" ? (
              <Action
                title="Enter Custom Instructions"
                icon={Icon.Pencil}
                onAction={() => setScreen({ type: "custom-prompt" })}
              />
            ) : (
              <Action
                title={entry.action.title}
                icon={ACTION_ICONS[entry.action.id]}
                onAction={() => runBuiltPrompt(entry.action.id, entry.action.title)}
              />
            )}
            <Action
              title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
              icon={isFavorite ? Icon.StarFilled : Icon.Star}
              onAction={() => void toggleFavorite(entry.key)}
            />
            {entry.type === "saved" && (
              <Action title="Edit Saved Prompt" onAction={() => openPromptForm(entry.prompt.id)} />
            )}
            <Action title="Manage Saved Prompts" onAction={() => setScreen({ type: "manage-prompts" })} />
          </ActionPanel>
        }
      />
    );
  }

  function chooseAnotherInput() {
    if (selectedText) {
      setConversationId(undefined);
      setScreen({ type: "picker" });
      return;
    }

    setScreen({ type: "free-question" });
  }

  if (screen.type === "loading") {
    return (
      <List isLoading navigationTitle="Ask Copilot">
        <List.EmptyView title="Lese markierten Text ..." />
      </List>
    );
  }

  if (screen.type === "free-question") {
    return (
      <Form
        navigationTitle="Copilot fragen"
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title={conversationId ? "Continue Conversation" : "Ask Copilot"}
              onSubmit={(values) => {
                const question = values.question;
                if (typeof question !== "string" || !question.trim()) {
                  setQuestionError(true);
                  return;
                }

                setQuestionError(false);
                void runPrompt("Freie Frage", buildDirectQuestionPrompt(question), conversationId);
              }}
            />
            <Action title="Manage Saved Prompts" onAction={() => setScreen({ type: "manage-prompts" })} />
          </ActionPanel>
        }
      >
        <Form.Description
          title={questionError ? "Frage fehlt" : "Microsoft 365 Copilot"}
          text={
            questionError
              ? "Bitte gib eine Frage ein, bevor du Copilot startest."
              : conversationId
                ? "Deine nächste Frage wird in derselben Copilot-Unterhaltung beantwortet."
                : "Stelle direkt eine Frage. Eine Markierung im Browser ist nicht erforderlich."
          }
        />
        <Form.TextArea
          id="question"
          title={conversationId ? "Nächste Frage" : "Frage"}
          placeholder="Was möchtest du Copilot fragen?"
        />
      </Form>
    );
  }

  if (screen.type === "picker") {
    const actionEntries: PromptEntry[] = PROMPT_ACTIONS.map((action) => ({
      type: "action",
      key: favoriteIdForAction(action.id),
      action,
    }));
    const savedEntries: PromptEntry[] = promptLibrary.savedPrompts.map((prompt) => ({
      type: "saved",
      key: favoriteIdForSavedPrompt(prompt.id),
      prompt,
    }));
    const entries = [...actionEntries, ...savedEntries];
    const favoriteEntries = entries.filter((entry) => promptLibrary.favoriteIds.includes(entry.key));
    const regularActions = actionEntries.filter((entry) => !promptLibrary.favoriteIds.includes(entry.key));
    const regularSavedPrompts = savedEntries.filter((entry) => !promptLibrary.favoriteIds.includes(entry.key));

    return (
      <List navigationTitle="Ask Copilot" searchBarPlaceholder="Aktion auswählen">
        {favoriteEntries.length > 0 && (
          <List.Section title="Favoriten">{favoriteEntries.map(renderPromptEntry)}</List.Section>
        )}
        {regularActions.length > 0 && (
          <List.Section title="Aktionen">{regularActions.map(renderPromptEntry)}</List.Section>
        )}
        {regularSavedPrompts.length > 0 && (
          <List.Section title="Eigene BELLS-Prompts">{regularSavedPrompts.map(renderPromptEntry)}</List.Section>
        )}
        <List.Section title="Verwalten">
          <List.Item
            title="Eigene BELLS-Prompts verwalten"
            subtitle={`${promptLibrary.savedPrompts.length} gespeichert`}
            icon={Icon.Gear}
            actions={
              <ActionPanel>
                <Action title="Manage Saved Prompts" onAction={() => setScreen({ type: "manage-prompts" })} />
              </ActionPanel>
            }
          />
        </List.Section>
      </List>
    );
  }

  if (screen.type === "manage-prompts") {
    return (
      <List navigationTitle="Eigene BELLS-Prompts">
        <List.Section title="Verwalten">
          <List.Item
            title="Neuen BELLS-Prompt erstellen"
            subtitle="Name und Anweisungen speichern"
            icon={Icon.Plus}
            actions={
              <ActionPanel>
                <Action title="Create BELLS Prompt" onAction={() => openPromptForm()} />
              </ActionPanel>
            }
          />
          <List.Item
            title="Zurück zu Ask Copilot"
            icon={Icon.ArrowLeft}
            actions={
              <ActionPanel>
                <Action title="Back to Ask Copilot" onAction={returnToPromptHome} />
              </ActionPanel>
            }
          />
        </List.Section>
        <List.Section title="Gespeicherte Prompts">
          {promptLibrary.savedPrompts.length === 0 ? (
            <List.Item title="Noch keine Prompts gespeichert" subtitle="Erstelle oben deinen ersten BELLS-Prompt." />
          ) : (
            promptLibrary.savedPrompts.map((prompt) => {
              const favoriteId = favoriteIdForSavedPrompt(prompt.id);
              const isFavorite = promptLibrary.favoriteIds.includes(favoriteId);

              return (
                <List.Item
                  key={prompt.id}
                  title={prompt.name}
                  subtitle={
                    prompt.instructions.length > 140 ? `${prompt.instructions.slice(0, 137)}...` : prompt.instructions
                  }
                  icon={Icon.Pencil}
                  accessories={isFavorite ? [{ text: "Favorit" }] : []}
                  actions={
                    <ActionPanel>
                      <Action title="Edit Saved Prompt" onAction={() => openPromptForm(prompt.id)} />
                      <Action
                        title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                        icon={isFavorite ? Icon.StarFilled : Icon.Star}
                        onAction={() => void toggleFavorite(favoriteId)}
                      />
                      <Action
                        title="Delete Prompt"
                        style={Action.Style.Destructive}
                        onAction={() => void deleteSavedPrompt(prompt)}
                      />
                    </ActionPanel>
                  }
                />
              );
            })
          )}
        </List.Section>
      </List>
    );
  }

  if (screen.type === "prompt-form") {
    const existingPrompt = screen.promptId
      ? promptLibrary.savedPrompts.find((prompt) => prompt.id === screen.promptId)
      : undefined;

    if (screen.promptId && !existingPrompt) {
      return (
        <Detail
          markdown="# Prompt nicht gefunden\n\nDieser gespeicherte Prompt ist nicht mehr verfügbar."
          actions={
            <ActionPanel>
              <Action title="Back to Prompt Management" onAction={() => setScreen({ type: "manage-prompts" })} />
            </ActionPanel>
          }
        />
      );
    }

    return (
      <Form
        navigationTitle={existingPrompt ? "BELLS-Prompt bearbeiten" : "BELLS-Prompt erstellen"}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title={existingPrompt ? "Save BELLS Prompt" : "Create BELLS Prompt"}
              onSubmit={(values) => {
                const name = values.name;
                const instructions = values.instructions;
                if (typeof name !== "string" || typeof instructions !== "string") {
                  setPromptFormError("Bitte gib einen Namen und Prompt-Anweisungen ein.");
                  return;
                }

                void persistSavedPrompt(screen.promptId, name, instructions);
              }}
            />
            <Action title="Cancel" onAction={() => setScreen({ type: "manage-prompts" })} />
          </ActionPanel>
        }
      >
        <Form.Description
          title={promptFormError ? "Eingabe prüfen" : "Prompt-Bibliothek"}
          text={promptFormError || "Der Prompt wird lokal in Raycast gespeichert und kann später bearbeitet werden."}
        />
        <Form.TextField
          id="name"
          title="Name"
          placeholder="z. B. BELLS Projektstatus"
          defaultValue={existingPrompt?.name}
          autoFocus={!existingPrompt}
        />
        <Form.TextArea
          id="instructions"
          title="Anweisungen"
          placeholder="Was soll Copilot mit dem markierten Text tun?"
          defaultValue={existingPrompt?.instructions}
          enableMarkdown
        />
      </Form>
    );
  }

  if (screen.type === "custom-prompt") {
    return (
      <Form
        navigationTitle="Freier Prompt"
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Run Custom Prompt"
              onSubmit={(values) => {
                const instructions = values.instructions;
                if (typeof instructions !== "string" || !instructions.trim()) {
                  setScreen({
                    type: "error",
                    title: "Freier Prompt",
                    message: "Bitte gib deine Anweisungen ein.",
                  });
                  return;
                }

                runBuiltPrompt("custom", "Freier Prompt", { instructions });
              }}
            />
            <Action title="Back to Prompt Selection" onAction={() => setScreen({ type: "picker" })} />
          </ActionPanel>
        }
      >
        <Form.Description
          title="Markierter Text"
          text={`${selectedText.length.toLocaleString("de-AT")} Zeichen werden an Copilot übermittelt.`}
        />
        <Form.TextArea
          id="instructions"
          title="Anweisungen"
          placeholder="Was soll Copilot mit dem markierten Text tun?"
        />
      </Form>
    );
  }

  if (screen.type === "running") {
    return (
      <List isLoading navigationTitle={screen.title}>
        <List.EmptyView
          icon={screen.icon}
          title={PROCESSING_STATUSES[screen.statusIndex]}
          description={`${screen.title} · Das kann je nach Anfrage einen Moment dauern.`}
        />
      </List>
    );
  }

  if (screen.type === "authenticating") {
    return (
      <Detail
        markdown={`# Microsoft 365 anmelden\n\nÖffne die Microsoft-Anmeldeseite und gib diesen Code ein:\n\n## ${screen.userCode}\n\nNach der Anmeldung wird die Copilot-Anfrage automatisch ausgeführt.`}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Open Microsoft Sign-In" url={screen.verificationUri} />
          </ActionPanel>
        }
      />
    );
  }

  if (screen.type === "result") {
    return (
      <Detail
        markdown={`# ${screen.title}\n\n${screen.answer}`}
        actions={
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Result" content={screen.answer} />
            <Action
              title={
                selectedText
                  ? "Choose Another Prompt"
                  : conversationId
                    ? "Continue Conversation"
                    : "Ask Another Question"
              }
              onAction={chooseAnotherInput}
            />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Detail
      markdown={`# ${screen.title} fehlgeschlagen\n\n${screen.message}`}
      actions={
        <ActionPanel>
          {screen.returnToManage ? (
            <Action title="Back to Prompt Management" onAction={() => setScreen({ type: "manage-prompts" })} />
          ) : (
            <Action
              title={
                selectedText
                  ? "Choose Another Prompt"
                  : conversationId
                    ? "Continue Conversation"
                    : "Ask Another Question"
              }
              onAction={chooseAnotherInput}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
