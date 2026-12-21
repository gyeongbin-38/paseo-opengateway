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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const current = useQuery({ queryKey: ["opengateway", "status"], queryFn: () => status({}), retry: false });
  const mutation = useMutation({
    mutationFn: (action: "save" | "delete") => action === "save" ? save({ key }) : remove({}),
    onSuccess: async () => {
      setConfirmDelete(false);
      setKey("");
      inputRef.current?.replaceText("");
      await queryClient.invalidateQueries({ queryKey: ["opengateway", "status"] });
      await paseo.providers.refresh({ providers: ["opengateway"] });
    },
  });
  const busy = mutation.isPending || current.isFetching;
  const enabled = current.data?.windows && !busy && !current.isError;
  const ready = current.data?.openCode && current.data?.count;
  const error = mutation.error?.message || current.error?.message || null;
  const message = current.data
    ? `${current.data.message}${current.data.count !== undefined ? ` · ${current.data.count} models` : ""}`
    : "Checking connection…";
  return (
    <SettingsSection title="OpenGateway">
      <SettingsCard>
        <SettingsRow label="OpenCode" hint={!current.data ? "Waiting for host" : !current.data.windows
          ? "Windows host required" : current.data.openCode ? "Found on the host PATH"
          : "Install OpenCode on the host, then restart Paseo. In PowerShell run winget install --id SST.opencode -e"} />
        <SettingsRow label="OpenGateway" hint={message} error={error} />
        <SettingsRow label="Next step" hint={!current.data || current.isError ? "Wait for the host check or refresh the catalog."
          : !current.data.windows ? "Connect to a Windows host."
          : !current.data.openCode ? "Install OpenCode and reopen Paseo on the host."
          : ready
          ? "Start a new agent, choose OpenGateway, then select a model."
          : current.data?.configured ? "Check the status above, then refresh or replace the key."
          : "Paste your OpenGateway key below. It is encrypted for your Windows account. No environment variable is required."} />
      </SettingsCard>
      <SettingsCard>
        <SettingsInput
          ref={inputRef}
          label="API key"
          placeholder={current.data?.configured ? "Enter replacement key" : "Paste API key"}
          secureTextEntry
          disabled={!enabled}
          onChangeText={text => { setKey(text); setConfirmDelete(false); mutation.reset(); }}
        />
        <SettingsAction
          label="API key"
          actionLabel={current.data?.configured ? "Verify and replace" : "Verify and save"}
          disabled={!enabled || !key.trim()}
          onPress={() => mutation.mutate("save")}
        />
        <SettingsAction
          label="Model catalog"
          actionLabel="Refresh"
          disabled={busy}
          onPress={() => {
            setConfirmDelete(false);
            mutation.reset();
            void current.refetch();
            void paseo.providers.refresh({ providers: ["opengateway"] });
          }}
        />
        {current.data?.configured && <SettingsAction
          label={confirmDelete ? "Remove the key for new sessions?" : "Saved key"}
          actionLabel={confirmDelete ? "Confirm deletion" : "Delete"}
          disabled={busy}
          onPress={() => confirmDelete ? mutation.mutate("delete") : setConfirmDelete(true)}
        />}
        {confirmDelete && <SettingsAction label="Keep saved key" actionLabel="Cancel"
          disabled={busy} onPress={() => setConfirmDelete(false)} />}
      </SettingsCard>
    </SettingsSection>
  );
}
