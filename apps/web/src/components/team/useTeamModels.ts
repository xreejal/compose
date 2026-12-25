import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentProject } from "@compose/client-runtime/state/shell";
import { DEFAULT_SERVER_SETTINGS, ProviderInstanceId } from "@compose/contracts";
import { resolveProjectSettings } from "@compose/shared/projectSettings";
import {
  useEnvironmentProvidersIgnoringCheckedAt,
  usePrimaryEnvironment,
} from "../../state/environments";
import { environmentServerConfigsAtom } from "../../state/server";
import {
  isProviderInstancePickerReady,
  providerInstanceEntriesFor,
  resolveProjectDefaultProviderModelSelection,
} from "../../providerInstances";
import type { ModelEsque } from "../chat/providerIconUtils";
import { roleKeys, type PickModel, type TeamState } from "./teamStore";

const DEV_REPLAY_INSTANCE_ID = ProviderInstanceId.make("devReplay");

export function useTeamModels(team: TeamState, source: EnvironmentProject | undefined) {
  const primary = usePrimaryEnvironment();
  const env = source?.environmentId ?? primary?.environmentId;
  const providers = useEnvironmentProvidersIgnoringCheckedAt();
  const configs = useAtomValue(environmentServerConfigsAtom);
  const settings = (env && configs.get(env)?.settings) || DEFAULT_SERVER_SETTINGS;
  const available = (env && providers.get(env)) || [];
  const projectId = source?.id ?? null;
  const instanceEntries = providerInstanceEntriesFor(available, settings, projectId).filter(
    (entry) => entry.instanceId !== DEV_REPLAY_INSTANCE_ID && isProviderInstancePickerReady(entry),
  );
  const modelOptionsByInstance = new Map<ProviderInstanceId, ReadonlyArray<ModelEsque>>(
    instanceEntries.map((entry) => [entry.instanceId, entry.models]),
  );
  const catalog = instanceEntries.flatMap((provider) =>
    provider.models.map((m) => ({
      name: m.name + " · " + provider.instanceId,
      selection: { instanceId: provider.instanceId, model: m.slug },
    })),
  );
  const match = (pick?: PickModel | null) =>
    catalog.find(
      (item) =>
        item.selection.instanceId === pick?.instanceId && item.selection.model === pick.model,
    );
  const chosen = (key: (typeof roleKeys)[number]) => match(team.models?.[key]);
  const defaults = resolveProjectSettings(settings, projectId, source).settings;
  const defaultModel = match(
    defaults.defaultModelSelection ??
      resolveProjectDefaultProviderModelSelection(available, settings, projectId),
  );
  const chief = team.models?.chief ? chosen("chief") : defaultModel;
  const unavailable = roleKeys.filter((key) => team.models?.[key] && !chosen(key));
  return {
    environmentId: env ?? null,
    instanceEntries,
    modelOptionsByInstance,
    catalog,
    chosen,
    chief,
    unavailable,
    defaults,
  };
}
