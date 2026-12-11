import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  type SettingsInputHandle,
  SettingsRow,
  SettingsSection,
} from "@getpaseo/plugin/client/ui";
import { deleteRpc, saveRpc, statusRpc } from "../shared/rpc";

export function Settings() {
  const status = useRpc(statusRpc);
  const save = useRpc(saveRpc);
  const remove = useRpc(deleteRpc);
  const paseo = usePaseo();
  const queryClient = useQueryClient();
  const inputRef = useRef<SettingsInputHandle>(null);
  const [key, setKey] = useState("");
  const current = useQuery({ queryKey: ["opengateway", "status"], queryFn: () => status({}), retry: false });
  const mutation = useMutation({
    mutationFn: (action: "save" | "delete") => action === "save" ? save({ key }) : remove({}),
    onSuccess: async () => {
      setKey("");
      inputRef.current?.replaceText("");
      await queryClient.invalidateQueries({ queryKey: ["opengateway", "status"] });
      await paseo.providers.refresh({ providers: ["opengateway"] });
    },
  });
  const busy = mutation.isPending || current.isFetching;
  const error = mutation.error?.message || current.error?.message || null;
  const message = current.data
    ? `${current.data.message}${current.data.count !== undefined ? ` · ${current.data.count} models` : ""}`
    : "Checking connection…";
  return (
    <SettingsSection title="OpenGateway">
      <SettingsCard>
        <SettingsRow label="Status" hint={message} error={error} />
        <SettingsInput
          ref={inputRef}
          label="API key"
          placeholder="Enter API key"
          secureTextEntry
          disabled={busy}
          onChangeText={setKey}
        />
        <SettingsAction
          label="API key"
          actionLabel="Save and verify"
          disabled={busy || !key.trim()}
          onPress={() => mutation.mutate("save")}
        />
        <SettingsAction
          label="Model catalog"
          actionLabel="Refresh"
          disabled={busy}
          onPress={() => {
            mutation.reset();
            void current.refetch();
            void paseo.providers.refresh({ providers: ["opengateway"] });
          }}
        />
        <SettingsAction
          label="Saved key"
          actionLabel="Delete"
          disabled={busy}
          onPress={() => mutation.mutate("delete")}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
