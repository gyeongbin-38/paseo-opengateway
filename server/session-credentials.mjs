// Refresh credentials at session creation. A long-lived ACP connection must not
// keep using a deleted/replaced key for new sessions.
/**
 * @template {{send(input: any): Promise<void>}} T
 * @param {T} connection
 * @param {() => Promise<{key: string, models: {id: string}[], config: string}>} credentials
 * @returns {T}
 */
export function withSessionCredentials(connection, credentials) {
  return {
    ...connection,
    async send(input) {
      if (input.type !== 'session.open') return connection.send(input);
      const { key, models, config } = await credentials();
      if (!models.some(model => `opengateway/${model.id}` === input.config.model)) {
        throw new Error('Select an OpenGateway model from the catalog.');
      }
      return connection.send({ ...input, config: { ...input.config, env: {
        ...input.config.env,
        OPENGATEWAY_API_KEY: key,
        OPENCODE_CONFIG_CONTENT: config,
      } } });
    },
  };
}
