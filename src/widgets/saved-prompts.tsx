import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useEffect, useState } from "react";
import { loadPromptLibrary, type PromptLibrary } from "../prompts";

export default function SavedPromptsWidget() {
  const [library, setLibrary] = useState<PromptLibrary>({
    version: 1,
    savedPrompts: [],
    favoriteIds: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setIsLoading(true);

    void loadPromptLibrary()
      .then((loadedLibrary) => {
        if (active) {
          setLibrary(loadedLibrary);
          setError(undefined);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : String(loadError));
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const openAskCopilot = () => launchCommand({ name: "ask-copilot", type: LaunchType.UserInitiated });

  return (
    <Widget.List
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Open Ask Copilot" icon={Icon.SpeechBubble} onAction={openAskCopilot} />
          <Action
            title="Refresh Saved Prompts"
            icon={Icon.ArrowClockwise}
            onAction={() => setRefreshKey((key) => key + 1)}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Prompts konnten nicht geladen werden" : "Noch keine Prompts gespeichert"}
        subtitle={error ?? "Erstelle oder speichere Prompts in Ask Copilot."}
      />
      {library.savedPrompts.map((prompt) => (
        <Widget.List.Item
          key={prompt.id}
          id={prompt.id}
          title={prompt.name}
          subtitle={prompt.instructions.replace(/\s+/g, " ")}
          icon={Icon.Pencil}
          actions={
            <ActionPanel>
              <Action
                title="Run Saved Prompt"
                icon={Icon.Play}
                onAction={() =>
                  launchCommand({
                    name: "ask-copilot",
                    type: LaunchType.UserInitiated,
                    context: { savedPromptId: prompt.id },
                  })
                }
              />
              <Action title="Open Ask Copilot" icon={Icon.SpeechBubble} onAction={openAskCopilot} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
