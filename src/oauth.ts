import {
  PublicClientApplication,
  type AuthenticationResult,
  type DeviceCodeRequest,
  type ICachePlugin,
  type TokenCacheContext,
} from "@azure/msal-node";
import { environment } from "@raycast/api";
import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// --------------------------------------------------
// Microsoft Entra Configuration
// --------------------------------------------------

const TENANT_ID = "a47d920f-fc4c-49bf-a640-c6dc43ca7494";
const CLIENT_ID = "12b7e709-c4b0-4c3c-94f6-d70f9259a3d5";
const KEYCHAIN_SERVICE = "BELLS-WorkIQ";
const KEYCHAIN_ACCOUNT = "MSAL Cache Encryption Key";
const CACHE_DIRECTORY = path.join(environment.supportPath, "msal");
const CACHE_FILE = path.join(CACHE_DIRECTORY, "cache.enc");

const SCOPES = ["api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask"];
const ENCRYPTION_KEY_LENGTH = 32;
const ENCRYPTION_IV_LENGTH = 12;

type EncryptedCache = {
  version: 1;
  iv: string;
  authTag: string;
  ciphertext: string;
};

type SecurityResult = {
  code: number | null;
  stdout: string;
  stderr: string;
};

function runSecurity(args: string[], input?: string): Promise<SecurityResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("/usr/bin/security", args, {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));

    child.stdin.end(input);
  });
}

let encryptionKeyPromise: Promise<Buffer> | undefined;

// The Keychain CLI truncates prompted values, so only the short encryption key is stored there.
function getEncryptionKey(): Promise<Buffer> {
  if (!encryptionKeyPromise) {
    encryptionKeyPromise = loadOrCreateEncryptionKey().catch((error) => {
      encryptionKeyPromise = undefined;
      throw error;
    });
  }

  return encryptionKeyPromise;
}

async function loadOrCreateEncryptionKey(): Promise<Buffer> {
  const result = await runSecurity(["find-generic-password", "-s", KEYCHAIN_SERVICE, "-a", KEYCHAIN_ACCOUNT, "-w"]);

  if (result.code === 0) {
    const encodedKey = result.stdout.replace(/\r?\n$/, "");
    const key = Buffer.from(encodedKey, "base64");
    if (key.length !== ENCRYPTION_KEY_LENGTH || key.toString("base64") !== encodedKey) {
      throw new Error("The MSAL cache encryption key in Keychain is invalid.");
    }
    return key;
  }

  if (result.code !== 44 || !result.stderr.includes("specified item could not be found")) {
    throw new Error(`Unable to read the MSAL cache encryption key from Keychain: ${result.stderr.trim()}`);
  }

  const key = randomBytes(ENCRYPTION_KEY_LENGTH);
  const encodedKey = key.toString("base64");
  const createResult = await runSecurity(
    ["add-generic-password", "-U", "-s", KEYCHAIN_SERVICE, "-a", KEYCHAIN_ACCOUNT, "-w"],
    `${encodedKey}\n${encodedKey}\n`,
  );

  if (createResult.code !== 0) {
    throw new Error(`Unable to save the MSAL cache encryption key to Keychain: ${createResult.stderr.trim()}`);
  }

  return key;
}

function encryptCache(serializedCache: string, key: Buffer): string {
  const iv = randomBytes(ENCRYPTION_IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(serializedCache, "utf8"), cipher.final()]);
  const cache: EncryptedCache = {
    version: 1,
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };

  return JSON.stringify(cache);
}

function isEncryptedCache(value: unknown): value is EncryptedCache {
  return (
    typeof value === "object" &&
    value !== null &&
    "version" in value &&
    value.version === 1 &&
    "iv" in value &&
    typeof value.iv === "string" &&
    "authTag" in value &&
    typeof value.authTag === "string" &&
    "ciphertext" in value &&
    typeof value.ciphertext === "string"
  );
}

function decryptCache(serializedCache: string, key: Buffer): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serializedCache);
  } catch (error) {
    throw new Error("The encrypted MSAL cache file is invalid.", { cause: error });
  }

  if (!isEncryptedCache(parsed)) {
    throw new Error("The encrypted MSAL cache file has an unsupported format.");
  }

  try {
    const iv = Buffer.from(parsed.iv, "base64");
    const authTag = Buffer.from(parsed.authTag, "base64");
    if (iv.length !== ENCRYPTION_IV_LENGTH || authTag.length !== 16) {
      throw new Error("Invalid encrypted cache metadata.");
    }

    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(Buffer.from(parsed.ciphertext, "base64")), decipher.final()]).toString(
      "utf8",
    );
  } catch (error) {
    throw new Error("The saved MSAL cache could not be decrypted.", { cause: error });
  }
}

async function readEncryptedCache(): Promise<string | undefined> {
  try {
    return await readFile(CACHE_FILE, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function writeEncryptedCache(serializedCache: string, key: Buffer): Promise<void> {
  await mkdir(CACHE_DIRECTORY, { recursive: true, mode: 0o700 });
  const temporaryFile = path.join(CACHE_DIRECTORY, `cache-${randomBytes(8).toString("hex")}.tmp`);

  try {
    await writeFile(temporaryFile, encryptCache(serializedCache, key), {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
    await rename(temporaryFile, CACHE_FILE);
  } finally {
    await rm(temporaryFile, { force: true });
  }
}

class MacOSKeychainCachePlugin implements ICachePlugin {
  async beforeCacheAccess(context: TokenCacheContext): Promise<void> {
    const serializedCache = await readEncryptedCache();
    if (serializedCache === undefined) {
      return;
    }

    const key = await getEncryptionKey();
    context.tokenCache.deserialize(decryptCache(serializedCache, key));
  }

  async afterCacheAccess(context: TokenCacheContext): Promise<void> {
    if (!context.cacheHasChanged) {
      return;
    }

    const key = await getEncryptionKey();
    await writeEncryptedCache(context.tokenCache.serialize(), key);
  }
}

// --------------------------------------------------
// Types
// --------------------------------------------------

type DeviceCodeCallbackResponse = Parameters<NonNullable<DeviceCodeRequest["deviceCodeCallback"]>>[0];

// --------------------------------------------------
// MSAL Initialization
// --------------------------------------------------

let msalPromise: Promise<PublicClientApplication> | undefined;

async function getMsal(): Promise<PublicClientApplication> {
  if (!msalPromise) {
    msalPromise = initializeMsal().catch((error) => {
      msalPromise = undefined;
      throw error;
    });
  }

  return msalPromise;
}

async function initializeMsal(): Promise<PublicClientApplication> {
  const cache = process.platform === "darwin" ? { cachePlugin: new MacOSKeychainCachePlugin() } : undefined;
  if (!cache) {
    console.warn("Work IQ: persistent MSAL cache is only enabled on macOS.");
  }

  const msal = new PublicClientApplication({
    auth: {
      clientId: CLIENT_ID,
      authority: `https://login.microsoftonline.com/${TENANT_ID}`,
    },
    cache,
  });

  console.log("Work IQ: MSAL initialized.");

  return msal;
}

// --------------------------------------------------
// Authentication
// --------------------------------------------------

export async function authenticate(
  onDeviceCode: (response: DeviceCodeCallbackResponse) => void,
): Promise<AuthenticationResult> {
  const msal = await getMsal();

  // 1. Check existing cached accounts

  const accounts = await msal.getTokenCache().getAllAccounts();

  const account = accounts.find((item) => item.tenantId?.toLowerCase() === TENANT_ID.toLowerCase());

  // 2. Attempt silent authentication

  if (account) {
    try {
      const result = await msal.acquireTokenSilent({
        account,
        scopes: SCOPES,
      });

      if (result?.accessToken) {
        console.log("Work IQ: Token aus MSAL-Cache verfügbar.");

        return result;
      }
    } catch (error) {
      console.log(
        "Work IQ: Stille Anmeldung nicht möglich.",
        error instanceof Error ? error.name : "Unbekannter Fehler",
      );
    }
  }

  // 3. Interactive authentication using Device Code Flow

  console.log("Work IQ: Interaktive Anmeldung erforderlich.");

  const result = await msal.acquireTokenByDeviceCode({
    scopes: SCOPES,
    deviceCodeCallback: onDeviceCode,
  });

  if (!result?.accessToken) {
    throw new Error("Microsoft hat kein Zugriffstoken zurückgegeben.");
  }

  console.log("Work IQ: Anmeldung erfolgreich.");

  return result;
}
