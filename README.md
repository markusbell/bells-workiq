# BELLS WorkIQ for Raycast

Raycast-Extension für **Microsoft 365 Copilot über die Work IQ API**. Sie verarbeitet markierten Text aus Anwendungen, in denen Raycast die Auswahl lesen kann, kombiniert ihn mit einer ausgewählten Anweisung und zeigt die Copilot-Antwort in Raycast an. Alternativ sind Fragen ohne Textmarkierung möglich.

## Funktionen

- **Ask Copilot:** Markierten Text mit einer eingebauten Aktion oder einem gespeicherten Prompt verarbeiten; ohne Markierung direkt eine Frage stellen.
- **Ask Copilot Chat:** Freie Frage über ein Textargument aus der Raycast-Suche starten.
- **Eingebaute Aktionen:** Analysieren nach Minto, Zusammenfassen, Prüfen, Übersetzen (Deutsch/Englisch), E-Mail erstellen und eigene Anweisungen auf markierten Text anwenden.
- **Gespeicherte Prompts:** Eigene Vorlagen erstellen, bearbeiten, löschen und favorisieren; die Bibliothek liegt lokal in Raycast.
- **BELLS Saved Prompts Widget:** Gespeicherte Prompts anzeigen und den normalen Ask-Copilot-Befehl starten. **Für diesen Widget-Ablauf muss Browsertext markiert sein.**
- **Unterhaltungen:** Freie Folgefragen nutzen dieselbe Work-IQ-Konversation.
- **Ladeanzeige:** Wechselnde Statusmeldungen und ein zur Aktion passendes Icon.
- **Anmeldung und Cache:** Anmeldung per Microsoft Device Code; unter macOS persistenter, mit AES-256-GCM verschlüsselter MSAL-Cache im Raycast-Support-Verzeichnis, mit Schlüssel im macOS-Schlüsselbund. **Auf anderen Plattformen ist dieser persistente Cache nicht eingerichtet.**

**Abgrenzung:** Die Extension verwendet die Work-IQ-Chat-API. Sie startet **keine Microsoft-365-Cowork-Skills** und führt selbst **keine Planner-, Outlook- oder SharePoint-Aktionen** aus. Antworten können von den Microsoft-365-Berechtigungen des angemeldeten Benutzers abhängen.

## Voraussetzungen

1. **Raycast**, Node.js und npm.
2. Ein **Microsoft-Entra-Arbeitskonto** mit Zugriff auf Work IQ und den für die Anfrage relevanten Microsoft-365-Daten.
3. **Work IQ im Tenant aktiviert** und eine Entra-App-Registration als **Public Client** mit delegierter Berechtigung `WorkIQAgent.Ask`. Je nach Tenant-Richtlinie ist Administratorzustimmung erforderlich.
4. Für die Gerätecode-Anmeldung muss in der App Registration **Allow public client flows** aktiviert sein. Die Berechtigung wird im Namen des angemeldeten Benutzers verwendet; **kein Client Secret** in der Extension hinterlegen.
5. Bei nutzungsbasierter Abrechnung müssen Copilot Credits, eine passende Spending Policy und ausreichendes Kontingent verfügbar sein. Ohne Kontingent kann die API mit `403 QuotaExhausted` antworten.

Die bestehende BELLS-Konfiguration verwendet eine Entra-App-Registration und den Scope `api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask`. Tenant- und Client-ID sind Konfigurationswerte, keine Client-Secrets; prüfe sie vor einer öffentlichen Veröffentlichung trotzdem auf Organisationsbezug.

## Verwendung

### Markierten Text verarbeiten

1. Text in einer Anwendung markieren, aus der Raycast die aktuelle Auswahl lesen kann.
2. In Raycast **Ask Copilot** starten.
3. Eingebaute Aktion oder gespeicherten Prompt auswählen.
4. Bei Bedarf den angezeigten Microsoft-Gerätecode im Browser bestätigen.
5. Ergebnis in Raycast lesen und über die angebotene Aktion kopieren.

### Ohne Textmarkierung fragen

- **Ask Copilot** öffnen und die freie Frage eingeben, oder
- **Ask Copilot Chat** mit einem Textargument aus der Raycast-Suche starten.

### Gespeicherte Prompts und Widget

- Prompts in der vorgesehenen Raycast-Oberfläche verwalten und favorisieren.
- Das **BELLS Saved Prompts Widget** in Raycast über **Manage Widgets** hinzufügen.
- Beim Start über das Widget vorher Browsertext markieren; dies unterscheidet sich von der freien Frage ohne Markierung.

### Folgefragen

Freie Folgefragen können über **Continue Conversation** innerhalb derselben Work-IQ-Konversation fortgesetzt werden. Eine neue Eingabe oder ausgewählte Aktion beginnt eine neue Anfrage bzw. Konversation.

## Entwicklung und Prüfung

Im Projektverzeichnis ausführen:

```bash
npm ci
npm run dev
```

Prüfungen vor einem Commit:

```bash
npm run build
npm run lint
npx tsc --noEmit
```

**Manueller Funktionstest:**

1. Text markieren und jede eingebaute Aktion einmal ausführen.
2. Übersetzungen in beide Richtungen und einen freien Prompt testen.
3. Eine Frage ohne Markierung und eine Folgefrage testen.
4. Einen gespeicherten Prompt anlegen, favorisieren, verwenden, ändern und löschen; Widget-Verhalten separat testen.
5. Raycast vollständig beenden und neu starten: Die Anmeldung sollte auf macOS ohne erneuten Gerätecode funktionieren, solange MSAL eine stille Anmeldung durchführen kann.
6. Antwort kopieren und Fehleranzeige bei fehlender Auswahl, fehlender Berechtigung oder erschöpften Credits kontrollieren.

Ein erfolgreicher Build allein bestätigt weder die Work-IQ-Erreichbarkeit noch die Token-Persistenz.

## Datenschutz und Sicherheit

- Work-IQ-Anfragen übertragen den ausgewählten Text bzw. die Frage an Microsofts Dienst. **Keine vertraulichen Kundeninhalte ohne entsprechende Freigabe und Datenklassifizierung übermitteln.**
- Die App verwendet **delegierte** Zugriffe; Berechtigungen und Datenzugriff richten sich nach dem angemeldeten Konto und den Tenant-Richtlinien.
- Der MSAL-Cache wird unter macOS im Raycast-Support-Verzeichnis gehalten, nicht als Projektdatei. Cache und Schlüssel nicht in Git aufnehmen oder in Logs ausgeben.
- Gerätecodes, Access-/Refresh-Tokens, Client-Secrets und vollständige Authentifizierungsantworten niemals in Issues, Screenshots oder Commits veröffentlichen.
- Copilot-Credit-Verbrauch und Spending Policies im Microsoft 365 Admin Center unter **Copilot → Cost Management** überwachen.
- Die Plattformangabe im Extension-Manifest ist **kein Nachweis**, dass der persistente Cache auf Windows oder anderen Plattformen implementiert ist.

## Häufige Fehler

| Symptom                                  | Prüfung / Maßnahme                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `AADSTS500011`                         | Work-IQ-Ressourcenkennung und Tenant prüfen. Der OAuth-Scope beginnt mit `api://workiq.svc.cloud.microsoft/`.    |
| `AADSTS65002` bei Azure CLI            | Nicht die Azure-CLI-App-ID als Work-IQ-Client verwenden; die eigene registrierte Public-Client-App mit MSAL nutzen. |
| `invalid_client` beim Device Code Flow | In Entra **Allow public client flows** bzw. `isFallbackPublicClient` prüfen.                               |
| `403 QuotaExhausted`                   | Copilot Credits, offene Credit-Anfragen und Spending Policy prüfen.                                                |
| Erneuter Gerätecode nach Neustart       | MSAL-Cache-Persistenz, macOS Keychain und Zugriff auf das Raycast-Support-Verzeichnis prüfen.                      |
| Keine Textmarkierung erkannt             | Text erneut markieren oder die freie Frage ohne Auswahl verwenden.                                                  |
| Raycast-Build schlägt fehl              | `npm ci`, `npm run build` und `npx tsc --noEmit` ausführen; konkrete Fehlermeldung auswerten.                |

## Projektstruktur (relevante Komponenten)

- `src/ask-copilot.tsx`: Raycast-Oberfläche, Prompt-Auswahl, Verarbeitung und Ergebnisansicht.
- `src/ask-copilot-chat.tsx`: Raycast-Einstiegspunkt für freie Fragen mit Textargument.
- `src/widgets/saved-prompts.tsx`: Widget für gespeicherte Prompts.
- `src/prompts.ts`: Eingebaute Aktionen, Prompt-Erstellung und lokale Prompt-Bibliothek.
- `src/oauth.ts`: MSAL-Gerätecode-Anmeldung und Token-Cache.
- `src/workiq.ts`: Work-IQ-Konversationen und Chat-Aufrufe.
- `assets/`: Extension-, Copilot- und Aktions-Icons.
- `package.json`: Raycast-Commands, Widget, Abhängigkeiten und Skripte.

## In ein GitHub-Repository übertragen

**Zuerst den tatsächlichen Git-Zustand prüfen**, da Branch, Remote und Commit-Stand sich seit Erstellung der ursprünglichen README geändert haben können:

```bash
git status --short --branch
git remote -v
git log -1 --oneline
```

**Nur falls noch kein Remote und kein erster Commit existieren:** Ein leeres GitHub-Repository ohne automatisch erzeugte README, Lizenz oder `.gitignore` erstellen und im Projektordner ausführen (Platzhalter ersetzen):

```bash
git remote add origin https://github.com/<OWNER>/<REPOSITORY>.git
git add -A
git status --short
git diff --cached --check
git commit -m "Initial commit: BELLS WorkIQ Raycast extension"
git push -u origin main
```

Falls der Branch nicht `main` heißt, den tatsächlichen Branchnamen verwenden. Wenn bereits ein Remote oder Commit vorhanden ist, **nicht** blind die Initialisierungsbefehle wiederholen.

Vor dem Commit `.gitignore` und `git status` prüfen. `.env`, `node_modules`, Cache-Dateien, Tokens und andere Zugangsdaten dürfen nicht eingecheckt werden. Die Tenant- und Client-IDs sind keine Client-Secrets, können aber Organisationsinformationen offenlegen.

---

## English

**BELLS WorkIQ for Raycast** connects Raycast to Microsoft 365 Copilot through the Work IQ API. It processes selected text from applications Raycast can read, using built-in actions or locally saved prompts, and supports free-form questions without a selection.

### Features

- **Ask Copilot:** Process selected text or ask directly without a selection.
- **Ask Copilot Chat:** Start a free-form query from Raycast Root Search with a text argument.
- **Built-in actions:** Analyze using Minto, summarize, review, translate into German or English, draft an email, and apply custom instructions to selected text.
- **Saved prompts:** Create, edit, delete, and favorite prompts stored locally in Raycast.
- **BELLS Saved Prompts widget:** Launches Ask Copilot from a saved prompt; **browser text must be selected** for this widget flow.
- **Conversations:** Free-form follow-ups can continue the same Work IQ conversation. Starting a new input or built-in action begins a new request/conversation.
- **Loading:** Rotating status messages and action-specific icons.
- **Authentication and cache:** Microsoft Device Code. On macOS, the persistent MSAL cache is encrypted with AES-256-GCM in Raycast's support directory, with its key stored in macOS Keychain; **persistent caching is not configured on other platforms**.

The extension calls the Work IQ Chat API; it **does not** launch Microsoft 365 Cowork skills or directly perform Planner, Outlook, or SharePoint actions.

### Prerequisites

- Raycast, Node.js and npm.
- A Microsoft Entra work account with access to Work IQ and relevant Microsoft 365 data.
- Work IQ enabled in the tenant and an Entra **public-client** app registration with delegated `WorkIQAgent.Ask` permission. Administrator consent may be required by tenant policy.
- **Allow public client flows** enabled in Entra. Do not embed a client secret in the extension.
- If usage-based billing applies, sufficient **Copilot Credits** and an appropriate spending policy. The API may return `403 QuotaExhausted` when no quota is available.

The current BELLS configuration uses the delegated scope `api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask`. Tenant and client IDs are configuration values, not client secrets, but may reveal organizational information; review them before publishing publicly.

### Usage

1. Select text in an application Raycast can read, open **Ask Copilot**, and choose an action or saved prompt.
2. Complete Microsoft Device Code sign-in when prompted.
3. Read or copy the answer in Raycast.
4. Without selected text, use the free-form Ask Copilot flow or **Ask Copilot Chat** with a text argument.
5. Add the widget through **Manage Widgets**; select browser text before using a widget prompt.

### Project structure

- `src/ask-copilot.tsx`: Raycast UI, prompt selection, processing, and results.
- `src/ask-copilot-chat.tsx`: Root Search entry point for free-form text arguments.
- `src/widgets/saved-prompts.tsx`: Saved prompts widget.
- `src/prompts.ts`: Built-in actions, prompt creation, and local prompt library.
- `src/oauth.ts`: MSAL device-code sign-in and token cache.
- `src/workiq.ts`: Work IQ conversations and chat requests.
- `assets/`: Extension, Copilot, and action icons.
- `package.json`: Raycast commands, widget, dependencies, and scripts.

### Development and checks

```bash
npm ci
npm run dev
```

```bash
npm run build
npm run lint
npx tsc --noEmit
```

Manually test each built-in action, both translation directions, saved prompt CRUD and favorites, widget behavior, no-selection questions, follow-ups, and token persistence after a full Raycast restart.

### Security and troubleshooting

- Selected text and questions are sent to Microsoft Work IQ; follow customer-data handling and tenant policies. Do not submit confidential customer data without the required approval and data classification.
- Do not log or commit device codes, tokens, secrets or MSAL cache files. The macOS cache is stored in Raycast's support directory, not as a project file.
- `403 QuotaExhausted`: check Copilot Credits and spending policies in **Copilot → Cost Management**.
- `AADSTS500011`: check the Work IQ resource identifier and tenant; the OAuth scope starts with `api://workiq.svc.cloud.microsoft/`.
- `AADSTS65002` when using Azure CLI: use the registered public-client app with MSAL, not the Azure CLI application ID.
- `invalid_client` during device-code login: check **Allow public client flows**.
- Repeated sign-in: check MSAL persistence and macOS Keychain.
- No selected text: select text in an application Raycast can read or use the free-question flow.
- Build failure: run `npm ci`, `npm run build`, and `npx tsc --noEmit`, then inspect the specific error.
- A successful build alone does not verify API connectivity or secure cache persistence.

The extension uses delegated access. The signed-in account and tenant policies determine which Microsoft 365 data Work IQ can access. The platform list in the manifest does not mean that persistent MSAL caching is implemented on Windows.

### Push to GitHub

Check the actual state first:

```bash
git status --short --branch
git remote -v
git log -1 --oneline
```

If the repository truly has no remote or initial commit, create an empty GitHub repository and then run:

```bash
git remote add origin https://github.com/<OWNER>/<REPOSITORY>.git
git add -A
git status --short
git diff --cached --check
git commit -m "Initial commit: BELLS WorkIQ Raycast extension"
git push -u origin main
```

Use the actual branch name if it is not `main`. Check `.gitignore` and `git status` before committing. Never commit `.env` files, `node_modules`, token caches or secrets. Review organizational identifiers before publishing publicly.
