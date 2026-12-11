// Refresh credential-backed session configuration at session creation. A
// long-lived ACP connection must not keep using a deleted/replaced key for new
// sessions, and caller-supplied environment must not be able to override the
// broker-controlled values.
const CONTROLLED_ENV = new Set([
  "OPENGATEWAY_API_KEY",
  "OPENGATEWAY_PROXY_KEY",
  "OPENCODE_CONFIG_CONTENT",
]);

export function isControlledEnv(name) {
  return CONTROLLED_ENV.has(name.toUpperCase());
}

export function withoutControlledEnv(env) {
  return Object.fromEntries(Object.entries(env ?? {})
    .filter(([name, value]) => typeof value === "string" && !isControlledEnv(name)));
}

/**
 * @template {{send(input: any): Promise<void>}} T
 * @param {T} connection
 * @param {() => Promise<{models: {id: string}[], env: Record<string, string>}>} credentials
 * @returns {T}
 */
export function withSessionCredentials(connection, credentials) {
  return {
    ...connection,
    async send(input) {
      if (input.type !== 'session.open') return connection.send(input);
      const { models, env } = await credentials();
      if (!models.some(model => `opengateway/${model.id}` === input.config.model)) {
        throw new Error('Select an OpenGateway model from the catalog.');
      }
      return connection.send({ ...input, config: { ...input.config, env: {
        ...withoutControlledEnv(input.config.env),
        ...env,
      } } });
    },
  };
}
