import { useSyncExternalStore } from "react";

/** The browser side of WebAuthn: the server sends and expects base64url JSON. */

type Descriptor = { id: string; type: "public-key"; transports?: string[] };

function toBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

function toText(value: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(value)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const descriptors = (list: unknown) =>
  ((list as Descriptor[] | undefined) ?? []).map((item) => ({
    ...item,
    id: toBytes(item.id),
  })) as PublicKeyCredentialDescriptor[];

const detect = () =>
  Boolean(window.PublicKeyCredential && navigator.credentials);
const subscribe = () => () => {};

/** `null` until the page runs in the browser. */
export function usePasskeySupport(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, detect, () => null);
}

export async function createPasskey(options: Record<string, unknown>) {
  const user = options.user as { id: string; name: string; displayName: string };
  const credential = (await navigator.credentials.create({
    publicKey: {
      ...(options as unknown as PublicKeyCredentialCreationOptions),
      challenge: toBytes(options.challenge as string),
      user: { ...user, id: toBytes(user.id) },
      excludeCredentials: descriptors(options.excludeCredentials),
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new DOMException("", "NotAllowedError");
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: toText(credential.rawId),
    type: credential.type,
    response: {
      clientDataJSON: toText(response.clientDataJSON),
      attestationObject: toText(response.attestationObject),
      transports: response.getTransports?.() ?? [],
    },
  };
}

export async function getPasskey(options: Record<string, unknown>) {
  const credential = (await navigator.credentials.get({
    publicKey: {
      ...(options as unknown as PublicKeyCredentialRequestOptions),
      challenge: toBytes(options.challenge as string),
      allowCredentials: descriptors(options.allowCredentials),
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new DOMException("", "NotAllowedError");
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: toText(credential.rawId),
    type: credential.type,
    response: {
      clientDataJSON: toText(response.clientDataJSON),
      authenticatorData: toText(response.authenticatorData),
      signature: toText(response.signature),
      userHandle: response.userHandle ? toText(response.userHandle) : null,
    },
  };
}

/** A readable Romanian message for whatever went wrong during a ceremony. */
export function passkeyErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "AbortError") {
      return "Operația cu passkey a fost anulată sau a expirat. Poți încerca din nou.";
    }
    if (error.name === "InvalidStateError") {
      return "Acest dispozitiv are deja un passkey pentru contul tău.";
    }
    return "Dispozitivul de autentificare nu este disponibil pentru passkey.";
  }
  // fetch() rejects with a TypeError when the server cannot be reached.
  if (error instanceof TypeError) {
    return "Serverul nu a putut fi contactat. Verifică conexiunea și încearcă din nou.";
  }
  return error instanceof Error ? error.message : "Operația nu a reușit.";
}
