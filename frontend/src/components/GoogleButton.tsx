"use client";

import { useEffect, useRef, useState } from "react";

// Kiểu tối thiểu cho Google Identity Services (script https://accounts.google.com/gsi/client).
interface GoogleId {
  initialize(config: { client_id: string; callback: (r: { credential: string }) => void }): void;
  renderButton(el: HTMLElement, options: Record<string, unknown>): void;
  disableAutoSelect(): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let scriptPromise: Promise<void> | null = null;
let initializedFor: string | null = null;
let currentHandler: ((credential: string) => void) | null = null;

function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        scriptPromise = null; // cho phép thử lại lần sau
        reject(new Error("Không tải được script Google"));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

export function signOutGoogle(): void {
  try {
    window.google?.accounts.id.disableAutoSelect();
  } catch {
    /* bỏ qua */
  }
}

/** Nút "Đăng nhập bằng Google". Không tải được script (mất mạng, bị chặn) thì tự ẩn, vẫn dùng mật khẩu được. */
export function GoogleButton({
  clientId,
  text = "signin_with",
  showDivider = true,
  onCredential,
}: {
  clientId: string;
  text?: "signin_with" | "signup_with" | "continue_with";
  showDivider?: boolean;
  onCredential: (credential: string) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const handler = (credential: string) => onCredential(credential);
    currentHandler = handler;

    loadGoogleScript()
      .then(() => {
        if (cancelled || !boxRef.current || !window.google) return;
        const gid = window.google.accounts.id;
        if (initializedFor !== clientId) {
          // initialize chỉ gọi một lần; callback luôn chuyển tới handler của nút đang hiển thị.
          gid.initialize({ client_id: clientId, callback: (r) => currentHandler?.(r.credential) });
          initializedFor = clientId;
        }
        boxRef.current.innerHTML = "";
        gid.renderButton(boxRef.current, { theme: "outline", size: "large", shape: "pill", width: 340, text });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (currentHandler === handler) currentHandler = null;
    };
  }, [clientId, text, onCredential]);

  if (failed) return null;
  return (
    <>
      {showDivider && (
        <div className="my-5 flex items-center gap-3 text-xs font-medium text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
          hoặc tiếp tục với
        </div>
      )}
      <div ref={boxRef} className="flex min-h-11 justify-center overflow-hidden" data-testid="google-box" />
    </>
  );
}
