import type { ModelSelection, ScopedThreadRef, ThreadGroup } from "@compose/contracts";

export interface TeamChatIntegration {
  /** Hides ChatView's own header bar so CompanyChat owns the single Team header. */
  readonly hideHeader?: boolean;
  /** Group marker assigned when a new Team thread is created on first send. */
  readonly group?: ThreadGroup;
  /** Title assigned when a new Team thread is created on first send. */
  readonly title?: string;
  /** Transforms the outgoing user prompt before sending (keeps the composer and bubble clean). */
  readonly transformMessageText?: (input: {
    readonly text: string;
    readonly modelSelection: ModelSelection;
    readonly isFirstMessage: boolean;
  }) => string;
  /** Called once a fresh Team draft creates its server thread so Team state stores its key. */
  readonly onThreadCreated?: (ref: ScopedThreadRef) => void;
  /** Replaces the generic greeting headline when viewing a fresh Team draft. */
  readonly emptyState?: {
    readonly title: string;
    readonly subtitle: string;
  };
}
