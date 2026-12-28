const BASE_URL = "https://workiq.svc.cloud.microsoft/rest/conversations";

type Conversation = {
  id: string;
  messages?: Array<{
    text?: string;
  }>;
};

export type WorkIQReply = {
  conversationId: string;
  answer: string;
};

async function postWorkIQ(url: string, token: string, body: object): Promise<Conversation> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.text();

    throw new Error(`Work IQ API Fehler ${response.status}: ${error}`);
  }

  return (await response.json()) as Conversation;
}

export async function askWorkIQ(token: string, prompt: string, conversationId?: string): Promise<WorkIQReply> {
  const activeConversationId = conversationId ?? (await postWorkIQ(BASE_URL, token, {})).id;

  const response = await postWorkIQ(`${BASE_URL}/${activeConversationId}/chat`, token, {
    message: {
      text: prompt,
    },
    locationHint: {
      timeZone: "Europe/Vienna",
    },
  });

  // Letzte Nachricht enthält die Copilot-Antwort
  const answer = response.messages?.at(-1)?.text;

  if (!answer) {
    throw new Error("Microsoft 365 Copilot hat keine Antwort zurückgegeben.");
  }

  return { conversationId: activeConversationId, answer };
}
