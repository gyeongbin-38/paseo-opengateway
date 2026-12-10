import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pressable, Text, TextInput, View } from "react-native";
import { usePaseo, useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { deleteRpc, saveRpc, statusRpc } from "../shared/rpc";

export function Settings({ theme }: PluginSurfaceProps) {
  const status = useRpc(statusRpc);
  const save = useRpc(saveRpc);
  const remove = useRpc(deleteRpc);
  const paseo = usePaseo();
  const queryClient = useQueryClient();
  const [key, setKey] = useState("");
  const current = useQuery({ queryKey: ["opengateway", "status"], queryFn: () => status({}), retry: false });
  const mutation = useMutation({
    mutationFn: (action: "save" | "delete") => action === "save" ? save({ key }) : remove({}),
    onSuccess: async () => {
      setKey("");
      await queryClient.invalidateQueries({ queryKey: ["opengateway", "status"] });
      await paseo.providers.refresh({ providers: ["opengateway"] });
    },
  });
  const busy = mutation.isPending || current.isFetching;
  const message = mutation.error?.message || current.error?.message ||
    (current.data ? `${current.data.message}${current.data.count !== undefined ? ` · 모델 ${current.data.count}개` : ""}` : "연결 상태 확인 중…");
  const button = { padding: 12, borderRadius: 8, backgroundColor: theme.colors.surface1 };
  return <View style={{ padding: 20, gap: 12, backgroundColor: theme.colors.surface0 }}>
    <Text style={{ color: theme.colors.foreground }}>OpenGateway API 키</Text>
    <Text style={{ color: theme.colors.foregroundMuted }}>{message}</Text>
    <TextInput accessibilityLabel="OpenGateway API 키" value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="API 키 입력" placeholderTextColor={theme.colors.foregroundMuted} style={{ color: theme.colors.foreground, backgroundColor: theme.colors.surface1, padding: 12, borderRadius: 8 }} />
    <Pressable accessibilityRole="button" disabled={busy || !key.trim()} onPress={() => mutation.mutate("save")} style={button}><Text style={{ color: theme.colors.foreground }}>키 저장 및 연결 확인</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => { mutation.reset(); void current.refetch(); void paseo.providers.refresh({ providers: ["opengateway"] }); }} style={button}><Text style={{ color: theme.colors.foreground }}>모델 목록 새로고침</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => mutation.mutate("delete")} style={button}><Text style={{ color: theme.colors.foreground }}>저장된 키 삭제</Text></Pressable>
  </View>;
}
