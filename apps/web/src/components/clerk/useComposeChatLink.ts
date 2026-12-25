import { findErrorTraceId, thrownErrorMessage } from "@compose/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@compose/client-runtime/state/runtime";
import { type M, msg, useMessages } from "gt-react";
import { useState } from "react";

import {
  createManagedRelayComposeChatLinkRequestCommand,
  unlinkManagedRelayComposeChatCommand,
  useManagedRelayComposeChatLink,
} from "../../cloud/managedRelayState";
import { readLocalApi } from "../../localApi";
import { useAtomCommand } from "../../state/use-atom-command";
import { toastManager } from "../ui/toast";

function reportFailure(title: string, cause: unknown, m: M) {
  const traceId = findErrorTraceId(cause);
  toastManager.add({
    type: "error",
    title,
    description: thrownErrorMessage(cause, m) ?? m(msg("Try again.")),
    data: traceId
      ? {
          secondaryActionProps: {
            children: m(msg("Copy trace ID")),
            onClick: () => void navigator.clipboard?.writeText(traceId),
          },
        }
      : undefined,
  });
}

/** Starts and removes the linked account link that raises the Compose Connect tunnel cap. */
export function useComposeChatLink() {
  const m = useMessages();
  const linkState = useManagedRelayComposeChatLink();
  const createLinkRequest = useAtomCommand(createManagedRelayComposeChatLinkRequestCommand, {
    reportFailure: false,
  });
  const unlinkCommand = useAtomCommand(unlinkManagedRelayComposeChatCommand, {
    reportFailure: false,
  });
  const [pending, setPending] = useState<"link" | "unlink" | null>(null);
  // Kept so a blocked popup still leaves the user a link to open.
  const [linkUrl, setLinkUrl] = useState<string | null>(null);

  const link = async () => {
    const accountId = linkState.accountId;
    if (!accountId || pending) return;
    setPending("link");
    const result = await createLinkRequest({ accountId });
    if (result._tag === "Success") {
      setLinkUrl(result.value);
      await readLocalApi()
        ?.shell.openExternal(result.value)
        .catch(() => undefined);
    } else if (!isAtomCommandInterrupted(result)) {
      reportFailure(m(msg("Could not start linking")), squashAtomCommandFailure(result), m);
    }
    setPending(null);
  };

  const unlink = async () => {
    const accountId = linkState.accountId;
    if (!accountId || pending) return;
    setPending("unlink");
    const result = await unlinkCommand({ accountId });
    if (result._tag === "Success") {
      setLinkUrl(null);
      linkState.refresh();
    } else if (!isAtomCommandInterrupted(result)) {
      reportFailure(m(msg("Could not unlink linked account")), squashAtomCommandFailure(result), m);
    }
    setPending(null);
  };

  return { linkState, pending, linkUrl, link, unlink };
}
