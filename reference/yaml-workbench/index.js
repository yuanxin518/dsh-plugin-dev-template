import { mountHost } from './src/host.mjs';

export function apply(ctx, config) {
  ctx.inject(
    [
      'connection',
      'storageDomain',
      'sessionController',
      'agentPresets',
      'workspaceRegistry',
      'agents',
      'sessionQuery',
      'llm',
      'agentDefaultModel',
    ],    innerCtx => {
      const unmount = mountHost(innerCtx, config);
      innerCtx.effect(() => unmount);
    },
  );
}
