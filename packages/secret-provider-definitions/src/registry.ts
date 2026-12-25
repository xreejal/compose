import { makeSecretProviderDefinitionRegistry } from "@compose/secret-provider-core/shared/definition";
import * as OnePassword from "@compose/secret-provider-onepassword/shared/definition";

export const builtInSecretProviderDefinitions = makeSecretProviderDefinitionRegistry([
  OnePassword.definition,
]);
