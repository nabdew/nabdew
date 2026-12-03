'use client';
import { useEffect, useState } from 'react';

export type DeviceTier = 'high' | 'medium' | 'low';

export interface DeviceCapabilities {
  /** False until measured on the client. */
  ready: boolean;
  webgl: boolean;
  tier: DeviceTier;
  finePointer: boolean;
  /** Suggested renderer pixel-ratio ceiling. */
  maxDpr: number;
}

const SERVER: DeviceCapabilities = { ready: false, webgl: false, tier: 'low', finePointer: false, maxDpr: 1 };

function detectWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const ok = !!gl;
    (gl as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

export function measureCapabilities(): DeviceCapabilities {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 4;
  const saveData = !!nav.connection?.saveData;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const small = window.innerWidth < 768;
  const webgl = !saveData && detectWebGL();
  let tier: DeviceTier = 'medium';
  if (saveData || cores <= 2 || memory <= 2) tier = 'low';
  else if (cores >= 8 && memory >= 8 && finePointer && !small) tier = 'high';
  const dpr = window.devicePixelRatio || 1;
  const maxDpr = Math.min(dpr, tier === 'high' ? 1.75 : tier === 'medium' ? 1.35 : 1);
  return { ready: true, webgl, tier, finePointer, maxDpr };
}

/** Coarse device profiling used to scale WebGL quality and decide on fallbacks. */
export function useDeviceCapabilities(): DeviceCapabilities {
  const [caps, setCaps] = useState<DeviceCapabilities>(SERVER);
  useEffect(() => {
    setCaps(measureCapabilities());
  }, []);
  return caps;
}
