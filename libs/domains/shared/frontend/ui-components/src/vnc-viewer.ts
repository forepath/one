// VNC viewer (noVNC loaded on demand): its own entry point, like the other heavy components.
export { FpcVncViewerComponent, FPC_VNC_RFB_LOADER } from './lib/vnc-viewer/vnc-viewer.component';
export type { FpcRfbConstructor, FpcRfbInstance, FpcVncState } from './lib/vnc-viewer/vnc-viewer.component';
export { FpcVncChannelAdapter } from './lib/vnc-viewer/vnc-channel';
export type { FpcVncChannel, FpcVncReadyState, FpcVncTransport } from './lib/vnc-viewer/vnc-channel';
