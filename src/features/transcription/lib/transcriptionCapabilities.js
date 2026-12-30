/** @param {{result:boolean,hasAudio:boolean,live:boolean,reprocessed:boolean}} state */
export function reprocessCapabilities(state) {
  const firstLivePass = state.live && !state.reprocessed;
  return {
    firstLivePass,
    canReprocess: state.result && state.hasAudio && firstLivePass,
  };
}
