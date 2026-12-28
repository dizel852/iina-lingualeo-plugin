import type { RememberedSessionStore } from "@/lingualeo/client";

// IINA 1.5.2 exports lowercase “chain”; the published definitions differ.
declare global {
  namespace IINA.API {
    interface Utils {
      keychainRead(service: string, name: string): string | false;
      keychainWrite(service: string, name: string, value: string): boolean;
    }
  }
}

const service = "Remembered LinguaLeo session";
const account = "session";
const consentPath = "@data/remembered-session-consent";
const allowed = "allowed-v1";
const disabled = "signed-out";

export function createRememberedSessionStore(
  utils: IINA.API.Utils | undefined,
  file: IINA.API.File | undefined,
  reportWriteFailure: () => void
): RememberedSessionStore | undefined {
  if (
    !file ||
    typeof utils?.keychainRead !== "function" ||
    typeof utils.keychainWrite !== "function"
  )
    return;

  function hasConsent() {
    return file?.exists(consentPath) && file.read(consentPath, {}) === allowed;
  }

  function setConsent(value: string) {
    try {
      file?.write(consentPath, value);
      return file?.read(consentPath, {}) === value;
    } catch {
      return false;
    }
  }

  function writeKeychain(value: string) {
    try {
      return (
        utils?.keychainWrite(service, account, value) === true &&
        utils.keychainRead(service, account) === value
      );
    } catch {
      return false;
    }
  }

  function read() {
    try {
      if (!hasConsent()) return;
      const record = utils?.keychainRead(service, account);
      return typeof record === "string" && record !== disabled
        ? record
        : undefined;
    } catch {
      return undefined;
    }
  }

  return {
    read,
    write(record, previous) {
      // Verify consent after writing; a stale login must not overwrite a newer choice.
      if (
        read() === previous &&
        setConsent(disabled) &&
        writeKeychain(record) &&
        setConsent(allowed)
      )
        return true;
      reportWriteFailure();
      return false;
    },
    clear(expected) {
      const current = read();

      if (current && current !== expected) return true;
      // Disable restoration independently of Keychain in case the credential can't be overwritten.
      const consentRemoved = setConsent(disabled);
      const tokenRemoved = writeKeychain(disabled);
      return consentRemoved || tokenRemoved;
    }
  };
}
