export interface AppNetConfig {
  peerHost: string;
  peerPort: number;
  peerPath: string;
  peerSecure: boolean;
  iceServers: RTCIceServer[];
}

function parseEnvIceServers(): RTCIceServer[] | null {
  try {
    const raw = import.meta.env.VITE_ICE_SERVERS_JSON;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as RTCIceServer[]) : null;
  } catch {
    return null;
  }
}

export const APP_CONFIG = {
  storageKeys: {
    settings: 'chess2_settings_v1',
    savedGame: 'chess2_saved_sp_v1',
    replays: 'chess2_replays_v1',
    customMaps: 'chess2_custom_maps_v1',
    netSession: 'chess2_net_session_v1',
  },
  net: {
    // Uses PeerJS HTTPS cloud signaling by default, or optional VITE_PEER_* overrides on Vercel.
    peerHost: import.meta.env.VITE_PEER_HOST || '',
    peerPort: Number(import.meta.env.VITE_PEER_PORT || 443),
    peerPath: import.meta.env.VITE_PEER_PATH || '/',
    peerSecure: typeof window !== 'undefined' ? window.location.protocol === 'https:' : true,
    iceServers: parseEnvIceServers() ?? [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun3.l.google.com:19302' },
      { urls: 'stun:stun4.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
    ],
  } satisfies AppNetConfig,
};
